"""Optional real-provider integration. Set FFA_HUB_SOURCE to an installed FFA Hub checkout."""
import io
import json
import os
from datetime import datetime, timezone
import socket
import subprocess
import tempfile
import time
import unittest
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch
from urllib.parse import parse_qs, urljoin, urlsplit

import httpx
import jwt
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi import FastAPI
from fastapi.testclient import TestClient
from PIL import Image

from server import auth, db
from server.app import app


def complete_at_hub(hub, start, csrf):
    url = start
    origin = str(hub.base_url).rstrip("/")
    for _ in range(6):
        location = urljoin(origin, hub.get(url).headers["location"])
        if location.startswith("https://workshop.example/"):
            return location
        uid = parse_qs(urlsplit(location).query)["interaction"][0]
        consent = hub.post("/api/interaction", json={"uid":uid,"accept":True},
                           headers={"Origin":origin,"X-FFA-CSRF":csrf})
        consent.raise_for_status()
        url = urljoin(origin, consent.json()["result"]["redirectTo"])
    raise AssertionError("Fixture authorization failed to reach workshop callback")


@unittest.skipUnless(os.getenv("FFA_HUB_SOURCE"), "requires FFA_HUB_SOURCE")
class HubProtocolTest(unittest.TestCase):
    def check_callback_boundaries(self, workshop, hub, prefix, csrf, hub_action):
        # Every failure goes through the production HTTP callback, holding a real Hub authorization code.
        def start():
            return workshop.get(prefix+"login").headers["location"]
        def fresh_callback():
            return complete_at_hub(hub, start(), csrf)
        bad_redirect = httpx.URL(start()).copy_set_param("redirect_uri","https://other.example/callback")
        self.assertEqual(hub.get(bad_redirect).status_code,400)
        missing_challenge = httpx.URL(start()).copy_remove_param("code_challenge").copy_remove_param("code_challenge_method")
        self.assertIn("error=",hub.get(missing_challenge).headers["location"])
        callback = httpx.URL(fresh_callback())
        self.assertEqual(workshop.get(callback.copy_remove_param("state")).status_code,400)
        self.assertEqual(workshop.get(callback.copy_set_param("state","test-other-state")).status_code,400)
        with db.connect() as conn:
            conn.execute("UPDATE ffa_flows SET verifier=? WHERE state_hash=?",("a"*43,auth._hash(callback.params["state"])))
        self.assertEqual(workshop.get(callback).status_code,401)
        expiring = fresh_callback()
        hub_action("expire-codes")
        self.assertEqual(workshop.get(expiring).status_code,401)
        consumed = httpx.URL(fresh_callback())
        with db.connect() as conn:
            verifier = conn.execute("SELECT verifier FROM ffa_flows WHERE state_hash=?",
                                    (auth._hash(consumed.params["state"]),)).fetchone()[0]
        self.assertEqual(workshop.get(consumed).status_code,303)
        retry = hub.post("/token", auth=auth._credentials(),data={
            "grant_type":"authorization_code","redirect_uri":prefix+"callback",
            "code":consumed.params["code"],"code_verifier":verifier})
        self.assertEqual(retry.status_code,400)
        self.assertEqual(retry.json()["error"],"invalid_grant")
        self.assertNotIn("access_token",consumed.params)
        self.assertNotIn("id_token",consumed.params)

        # Alter only the individual response under examination. All access tokens and online checks are genuine.
        real_json = auth._json
        trusted_fixture_key = rsa.generate_private_key(public_exponent=65537,key_size=2048)
        unrelated_key = rsa.generate_private_key(public_exponent=65537,key_size=2048)
        signing_jwk = jwt.algorithms.RSAAlgorithm.to_jwk(trusted_fixture_key.public_key(),as_dict=True)
        signing_jwk.update(kid="fixture",alg="RS256",use="sig")
        for case in ("signature","issuer","audience","expired","nonce","principal_type","inactive"):
            with self.subTest(oidc_validation=case):
                callback = fresh_callback()
                def altered(method,url,**kwargs):
                    response = real_json(method,url,**kwargs)
                    if url.endswith("/jwks"):
                        return {"keys":[signing_jwk]}
                    if url.endswith("/token"):
                        claims = jwt.decode(response["id_token"],options={"verify_signature":False})
                        updates = {"issuer":{"iss":"https://other.example"},"audience":{"aud":"other"},
                                   "expired":{"exp":int(time.time())-1},"nonce":{"nonce":"other"}}
                        claims.update(updates.get(case,{}))
                        key = unrelated_key if case=="signature" else trusted_fixture_key
                        response["id_token"] = jwt.encode(claims,key,algorithm="RS256",headers={"kid":"fixture"})
                    if case=="principal_type" and url.endswith("/me"):
                        response["principal_type"]="bot"
                    if case=="inactive" and url.endswith("/introspection"):
                        return {"active":False}
                    return response
                with db.connect() as conn:
                    before = conn.execute("SELECT group_concat(id) FROM ffa_sessions").fetchone()[0]
                with patch.object(auth,"_json",side_effect=altered):
                    self.assertEqual(workshop.get(callback).status_code,401)
                with db.connect() as conn:
                    self.assertEqual(conn.execute("SELECT group_concat(id) FROM ffa_sessions").fetchone()[0],before)
    def check_private_submissions(self, workshop, public_url, artists):
        archive, image = io.BytesIO(), io.BytesIO()
        with zipfile.ZipFile(archive, "w") as zipped:
            zipped.writestr("figure.json", "{}")
        Image.new("RGB",(8,8)).save(image,"PNG")
        submitted = {}
        for artist, other in (artists, list(reversed(artists))):
            headers = {"Authorization":"Bearer "+artist["token"]}
            response = workshop.post(public_url+"/api/packs", headers=headers,
                                     params={"subject":other["id"],"businessId":"untrusted","bot":"wrong"},
                                     data={"metadata":json.dumps(dict(title="Draft", description="Fixture", originalAuthor="Fixture artist", redistributionConfirmed=True, source="Test",
                                         terms="Test", worlds=["figure"], tags=["draft"], coverIndex=0))},
                                     files=[("archive",("pack.zip",archive.getvalue(),"application/zip")),
                                            ("previews",("cover.png",image.getvalue(),"image/png"))])
            self.assertEqual(response.status_code, 201, response.text)
            submitted[artist["id"]] = response.json()["id"]
            actual = workshop.get(public_url+"/api/me", params={"subject":other["id"]},headers=headers)
            self.assertEqual(actual.json()["user"]["id"],artist["id"])
        for artist, other in (artists, list(reversed(artists))):
            headers = {"Authorization":"Bearer "+artist["token"]}
            packs = public_url+"/api/packs"
            own_id, their_id = submitted[artist["id"]], submitted[other["id"]]
            self.assertEqual(workshop.get(packs+"/"+own_id,headers=headers).json()["author"]["id"], artist["id"])
            items = workshop.get(public_url+"/api/mine",headers=headers).json()["items"]
            self.assertEqual([v["id"] for v in items],[own_id])
            for suffix in ("","/download","/previews/0","/comments"):
                self.assertEqual(workshop.get(packs+"/"+their_id+suffix,headers=headers).status_code,404)
            result = workshop.get(packs,params={"q":"Draft","author":other["id"],"offset":0,"limit":1},headers=headers)
            self.assertEqual(result.json()["total"],0)
            self.assertEqual(workshop.put(packs+"/"+their_id+"/like",headers=headers,json={"liked":True}).status_code,404)
            self.assertEqual(workshop.post(packs+"/"+their_id+"/comments",headers=headers,json={"body":"Test"}).status_code,404)
        with db.connect() as conn:
            owners = {r[0]:r[1] for r in conn.execute("SELECT author_id,id FROM packs")}
            self.assertEqual(owners,submitted)
            for table in ("comments","pack_likes","downloads"):
                self.assertEqual(conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0],0)

    def test_browser_grants_and_immediate_revocation(self):
        with socket.socket() as listener:
            listener.bind(("127.0.0.1", 0))
            port = listener.getsockname()[1]
        process = subprocess.Popen(
            ["node", str(Path(__file__).with_name("ffa_fixture.mjs").resolve())],
            cwd=os.environ["FFA_HUB_SOURCE"], env={**os.environ, "FFA_TEST_PORT":str(port)},
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, encoding="utf-8",
        )
        self.addCleanup(process.wait)
        self.addCleanup(process.kill)
        self.addCleanup(process.stdout.close)
        self.addCleanup(process.stdin.close)
        fixture = json.loads(process.stdout.readline())
        hub_url = fixture["issuer"]
        def hub_action(action):
            process.stdin.write(action + "\n")
            process.stdin.flush()
            self.assertEqual(process.stdout.readline().strip(), "ok")
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        root = FastAPI()
        root.mount("/avatar-workshop", app)
        public_url = "https://workshop.example/avatar-workshop"
        with (patch.dict(os.environ, {"WORKSHOP_PUBLIC_URL":public_url, "FFA_SERVICE_ID":"avatar-workshop",
                                      "FFA_SERVICE_SECRET":"test-service", "FFA_CLIENT_ID":"test-client",
                                      "FFA_CLIENT_SECRET":"test-client-secret","WORKSHOP_DATA_DIR":temp.name,
                                      "WORKSHOP_BOOTSTRAP_SUBJECT":fixture["human"]}),
              patch.object(auth, "ISSUER", hub_url), patch.object(auth, "_transport", return_value=hub_url),
              TestClient(root, base_url=public_url, follow_redirects=False) as workshop,
              httpx.Client(base_url=hub_url, follow_redirects=False) as hub):
            db.initialize()
            self.check_private_submissions(workshop, public_url, fixture["artists"])
            def identity(token):
                return workshop.get(public_url+"/api/me", headers={"Authorization": "Bearer "+token})
            self.assertEqual(identity(fixture["token"]).json()["user"]["id"], fixture["human"])
            self.assertEqual(identity(fixture["other"]).status_code, 401)
            self.assertEqual(identity(fixture["botToken"]).status_code, 403)
            for action in ("claim", "invite", "freeze", "recovery"):
                refused = hub.post("/api/bot/"+action, headers={"Authorization":"Bearer "+fixture["botToken"],
                    "Origin":hub_url},json={"bot":fixture["bot"],"target":fixture["artists"][0]["id"]})
                self.assertIn(refused.status_code,(401,403))
            hub_action("primary")
            self.assertEqual(identity(fixture["botToken"]).json()["user"]["kind"], "bot")
            self.assertEqual(identity(fixture["botToken"]).json()["user"]["name"], "Fixture bot")
            admin_queue = public_url + "/api/admin/queue"
            bot_headers = {"Authorization":"Bearer "+fixture["botToken"]}
            self.assertEqual(workshop.get(admin_queue, headers=bot_headers).status_code, 403)
            hub.cookies.set("ffa_session", fixture["cookie"])
            csrf = hub.get("/api/bootstrap").json()["result"]["csrf"]
            prefix = public_url+"/api/auth/"
            origin = {"Origin":"https://workshop.example"}
            self.assertIn("login?connect=true", workshop.get(prefix+"connect").text)
            anonymous = workshop.get(public_url+"/api/admin/queue",
                                     headers={"X-Subject":fixture["human"]},params={"subject":fixture["human"]})
            self.assertEqual(anonymous.status_code,401)
            self.check_callback_boundaries(workshop,hub,prefix,csrf,hub_action)
            start = workshop.get(prefix+"register?connect=true")
            location = start.headers["location"]
            self.assertEqual(parse_qs(urlsplit(location).query)["screen_hint"], ["signup"])
            for _ in range(6):
                response = hub.get(location)
                location = urljoin(hub_url, response.headers["location"])
                if location.startswith(public_url):
                    break
                uid = parse_qs(urlsplit(location).query)["interaction"][0]
                self.assertEqual(hub.post("/api/interaction",json={"uid":uid,"accept":True},
                                          headers={"Origin":"https://other.example","X-FFA-CSRF":csrf}).status_code,403)
                consent = hub.post("/api/interaction", json={"uid":uid,"accept":True},
                                   headers={"Origin":hub_url,"X-FFA-CSRF":csrf})
                self.assertEqual(consent.status_code, 200)
                location = urljoin(hub_url, consent.json()["result"]["redirectTo"])
            completed = workshop.get(location)
            self.assertEqual(completed.status_code, 303, completed.text)
            self.assertEqual(completed.headers["location"], "/avatar-workshop/api/auth/connect")
            self.assertEqual(workshop.get(public_url+"/api/me").json()["user"],
                             {"id":fixture["human"],"name":"Fixture user","kind":"human","role":"admin"})
            self.assertIn("生成一次性连接码",workshop.get(prefix+"connect").text)
            self.assertEqual(workshop.post(prefix+"world-code").status_code,403)
            self.assertEqual(workshop.post(prefix+"world-code",headers={**origin,**bot_headers}).status_code,401)
            first = workshop.post(prefix+"world-code",headers=origin).json()["code"]
            current = workshop.post(prefix+"world-code",headers=origin).json()
            def exchange(code):
                return workshop.post(prefix+"world-exchange",json={"code":code},headers=origin)
            self.assertEqual(exchange(first).status_code,401)
            with ThreadPoolExecutor(max_workers=2) as pool:
                redeemed = list(pool.map(exchange,[current["code"]]*2))
            self.assertEqual(sorted(r.status_code for r in redeemed),[200,401])
            result = next(r.json() for r in redeemed if r.status_code==200)
            self.assertGreaterEqual(result["expiresAt"],current["expiresAt"])
            self.assertEqual(identity(result["token"]).json()["user"]["kind"], "human")
            with db.connect() as conn:
                self.assertEqual(conn.execute("SELECT COUNT(*) FROM ffa_world_codes").fetchone()[0],0)
                self.assertNotEqual(conn.execute("SELECT id FROM ffa_world_tokens").fetchone()[0], result["token"])
            expiring = workshop.post(prefix+"world-code",headers=origin).json()["code"]
            with db.connect() as conn:
                conn.execute("UPDATE ffa_world_codes SET expires=0")
            self.assertEqual(exchange(expiring).status_code,401)
            self.assertEqual(workshop.get(location).status_code, 400)
            protected = public_url+"/api/admin/queue"
            role_route = public_url + "/api/admin/users/" + fixture["bot"] + "/role"
            for error in (httpx.ConnectError("fixture"),httpx.ReadTimeout("fixture")):
                with patch.object(auth.httpx, "request", side_effect=error):
                    self.assertEqual(workshop.get(protected).status_code,503)
                    self.assertEqual(workshop.put(role_route,json={"role":"admin"},headers=origin).status_code,503)
            with patch.object(auth.httpx, "request", return_value=httpx.Response(200,json={})):
                self.assertEqual(workshop.get(protected).status_code,503)
                self.assertEqual(identity(fixture["token"]).status_code,503)
            self.assertEqual(workshop.get(protected).status_code,200)
            self.assertEqual(workshop.get(protected,headers=bot_headers).status_code,403)
            self.assertEqual(workshop.put(role_route, json={"role":"admin"}, headers={"Origin":"https://elsewhere.example"}).status_code, 403)
            for role, queue_status in [("admin",200), ("member",403)]:
                updated = workshop.put(role_route, json={"role":role}, headers={"Origin":"https://workshop.example"})
                self.assertEqual(updated.status_code, 200, updated.text)
                self.assertEqual(workshop.get(admin_queue, headers=bot_headers).status_code, queue_status)
            self.assertEqual(workshop.post(prefix+"logout",headers=origin).status_code,200)
            self.assertEqual(identity(result["token"]).status_code,401)
            hub_action("switch-primary")
            self.assertEqual(identity(fixture["botToken"]).status_code,403)
            self.assertEqual(identity(fixture["secondBotToken"]).json()["user"]["id"],fixture["bot"])
            # A fresh OIDC browser session can be revoked at the issuer as well as at local logout.
            start = workshop.get(prefix+"login")
            redirect = hub.get(start.headers["location"])
            next_url = urljoin(hub_url,redirect.headers["location"])
            for _ in range(4):
                if next_url.startswith(public_url):
                    break
                uid = parse_qs(urlsplit(next_url).query)["interaction"][0]
                consent = hub.post("/api/interaction",json={"uid":uid,"accept":True},headers={"Origin":hub_url,"X-FFA-CSRF":csrf})
                next_url = urljoin(hub_url,hub.get(consent.json()["result"]["redirectTo"]).headers["location"])
            self.assertEqual(workshop.get(next_url).status_code,303)
            scoped = exchange(workshop.post(prefix+"world-code",headers=origin).json()["code"]).json()["token"]
            hub_action("revoke")
            self.assertIsNone(workshop.get(public_url+"/api/me").json()["user"])
            self.assertEqual(identity(fixture["token"]).status_code, 401)
            self.assertEqual(identity(scoped).status_code,401)
            # Switching the hub account in the same workshop browser must discard earlier identities.
            for artist in fixture["artists"]:
                hub.cookies.clear()
                hub.cookies.set("ffa_session",artist["cookie"])
                csrf = hub.get("/api/bootstrap").json()["result"]["csrf"]
                callback = complete_at_hub(hub,workshop.get(prefix+"login").headers["location"],csrf)
                self.assertEqual(workshop.get(callback).status_code,303)
                self.assertEqual(workshop.get(public_url+"/api/me").json()["user"]["id"],artist["id"])
                if artist == fixture["artists"][0]:
                    previous = exchange(workshop.post(prefix+"world-code",headers=origin).json()["code"]).json()["token"]
            self.assertEqual(identity(previous).status_code,401)
            first, second = fixture["artists"]
            hub_action("ban")
            def denied_after(event,token):
                started = datetime.now(timezone.utc).isoformat(timespec="milliseconds")
                self.assertEqual(identity(token).status_code,401)
                denied = datetime.now(timezone.utc).isoformat(timespec="milliseconds")
                response = workshop.post(public_url+"/api/packs",headers={**origin,"Authorization":"Bearer "+token})
                self.assertEqual(response.status_code,401)
                print(f"Fixture {event}: revoked by {started}; first denied at {denied}")
            denied_after("ban",first["token"])
            hub_action("unban")
            self.assertEqual(identity(first["token"]).status_code,401)
            revoke = hub.post("/api/service/revoke",json={"service":"avatar-workshop"},
                              headers={"Origin":hub_url,"X-FFA-CSRF":csrf})
            self.assertEqual(revoke.status_code,200,revoke.text)
            denied_after("service-revoke",second["token"])
            self.assertIsNone(workshop.get(public_url+"/api/me").json()["user"])
