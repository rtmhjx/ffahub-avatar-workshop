"""Optional real-provider integration. Set FFA_HUB_SOURCE to an installed FFA Hub checkout."""
import json
import os
import socket
import subprocess
import tempfile
import time
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch
from urllib.parse import parse_qs, urljoin, urlsplit

import httpx
import jwt
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi import FastAPI
from fastapi.testclient import TestClient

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
    def test_browser_grants_and_immediate_revocation(self):
        with socket.socket() as listener:
            listener.bind(("127.0.0.1", 0))
            port = listener.getsockname()[1]
        server = socket.socket()
        self.addCleanup(server.close)
        server.bind(("127.0.0.1",0))
        server.listen()
        browser_url = f"http://localhost:{server.getsockname()[1]}/avatar-workshop"
        process = subprocess.Popen(
            ["node", str(Path(__file__).with_name("ffa_fixture.mjs").resolve())],
            cwd=os.environ["FFA_HUB_SOURCE"], env={**os.environ, "FFA_TEST_PORT":str(port),"FFA_TEST_BROWSER_URL":browser_url},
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
                                      "FFA_SERVICE_SECRET":"test-service", "FFA_CLIENT_ID":"avatar-workshop-web",
                                      "FFA_CLIENT_SECRET":"test-client-secret","WORKSHOP_DATA_DIR":temp.name,
                                      "WORKSHOP_BOOTSTRAP_SUBJECT":fixture["human"]}),
              patch.object(auth, "ISSUER", hub_url), patch.object(auth, "_transport", return_value=hub_url),
              TestClient(root, base_url=public_url, follow_redirects=False) as workshop,
              httpx.Client(base_url=hub_url, follow_redirects=False) as hub):
            db.initialize()

            def identity(token):
                return workshop.get(public_url+"/api/me", headers={"Authorization": "Bearer "+token})
            hub_action("primary")
            for token in ("token","other","botToken","secondBotToken"):
                self.assertEqual(identity(fixture[token]).status_code,401)
            bot_headers = {"Authorization":"Bearer "+fixture["botToken"]}
            self.assertEqual(workshop.get(public_url+"/api/admin/queue", headers=bot_headers).status_code, 401)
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
            self.assertEqual(workshop.post(prefix+"world-code",headers={**origin,"X-Workshop-Subject":"other"}).status_code,409)
            first = workshop.post(prefix+"world-code",headers=origin).json()["code"]
            current = workshop.post(prefix+"world-code",headers=origin).json()
            def exchange(code):
                self.assertEqual(workshop.post(prefix+"world-exchange",json={"code":code},headers=origin).status_code,426)
                return workshop.post(prefix+"world-exchange",json={"code":code,"marketProtocol":3},headers=origin)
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

            for token in ("token","botToken"):
                self.assertEqual(identity(fixture[token]).status_code,401)
            revoked = workshop.post(prefix+"world-revoke",headers={**origin,"Authorization":"Bearer "+result["token"]})
            self.assertEqual(revoked.status_code,200)
            self.assertEqual(identity(result["token"]).status_code,401)
            self.assertEqual(workshop.get(protected).status_code,200)
            long_session = os.getenv("FFA_WORKSHOP_LOGIN_SESSION") == "1"
            if not long_session:
                import re
                old_cookie = workshop.cookies[auth.SESSION]
                for _ in range(2):
                    page = workshop.get(prefix+"keepalive")
                    guard = re.search(r'name="guard" type="hidden" value="(\w+)"',page.text)[1]
                    begin = workshop.post(prefix+"renew",data={"guard":guard},headers=origin)
                    self.assertEqual(begin.status_code,303)
                    self.assertIn("prompt=none",begin.headers["location"])
                    target = hub.get(begin.headers["location"]).headers["location"]
                    self.assertTrue(target.startswith(prefix+"callback"))
                    self.assertIn("code",parse_qs(urlsplit(target).query))
                    renewed = workshop.get(target)
                    self.assertEqual(renewed.status_code,303)
                    self.assertEqual(renewed.headers["location"],"/avatar-workshop/api/auth/keepalive?continuing=true")
                    self.assertEqual(workshop.cookies[auth.SESSION],old_cookie)
                    self.assertEqual(workshop.get(target).status_code,400)
                    self.assertEqual(workshop.post(prefix+"renew",data={"guard":guard},headers=origin).status_code,401)
            result = exchange(workshop.post(prefix+"world-code",headers=origin).json()["code"]).json()
            self.assertGreater(result["expiresAt"],time.time()+3600)
            self.assertEqual(identity(result["token"]).json()["user"]["id"],fixture["human"])
            with patch.object(httpx,"request",side_effect=httpx.ReadTimeout("fixture")):
                self.assertEqual(workshop.get(protected).status_code,503)
                self.assertEqual(identity(result["token"]).status_code,503)
            if os.getenv("WORKSHOP_TEST_BROWSER") and not long_session:
                self.check_renewal_browser(root,server,browser_url,hub,workshop.cookies[auth.SESSION])
            outstanding = workshop.post(prefix+"world-code",headers=origin).json()["code"]
            if not long_session:
                page = workshop.get(prefix+"keepalive")
                guard = re.search(r'name="guard" type="hidden" value="(\w+)"',page.text)[1]
                begin = workshop.post(prefix+"renew",data={"guard":guard},headers=origin)
                pending = hub.get(begin.headers["location"]).headers["location"]
            logout = workshop.post(prefix+"logout",headers=origin).json()
            self.assertTrue(logout["ok"])
            if long_session:
                self.assertTrue(logout["hubSignedOut"])
            self.assertEqual(exchange(outstanding).status_code,401)
            self.assertEqual(identity(result["token"]).status_code,401)
            target = complete_at_hub(hub,workshop.get(prefix+"login").headers["location"],csrf)
            self.assertEqual(workshop.get(target).status_code,303)
            if not long_session:
                self.assertEqual(workshop.get(pending).status_code,401)
            result = exchange(workshop.post(prefix+"world-code",headers=origin).json()["code"]).json()
            hub_action("revoke")
            self.assertEqual(workshop.get(protected).status_code,401)
            self.assertEqual(identity(result["token"]).status_code,401)

    def check_renewal_browser(self,root,listener,url,hub,session):
        # Unmodified callback, form, cross-origin redirects and same browser storage.
        # Accelerate just the two-minute timer so CI can watch two consecutive renewals.
        import uvicorn
        import threading
        from playwright.sync_api import sync_playwright
        with patch.dict(os.environ, {"WORKSHOP_PUBLIC_URL":url}), sync_playwright() as pw:
            srv = uvicorn.Server(uvicorn.Config(root,log_level="error",access_log=False))
            th = threading.Thread(target=srv.run,kwargs={"sockets":[listener]},daemon=True)
            th.start()
            try:
                browser = pw.chromium.launch(executable_path=os.environ["WORKSHOP_TEST_BROWSER"],headless=True)
                context = browser.new_context()
                context.add_cookies([dict(name=c.name,value=c.value,domain="127.0.0.1",path=c.path)
                                     for c in hub.cookies.jar])
                context.add_cookies([dict(name=auth.SESSION,value=session,domain="localhost",path="/avatar-workshop/")])
                page = context.new_page()
                page.add_init_script("""const native=window.setTimeout;
                    window.setTimeout=(fn,delay,...args)=>native(fn,delay===120000?900:delay,...args)""")
                seen = []
                page.on("response",lambda resp: seen.append(resp.status) if "/api/auth/callback?" in resp.url else None)
                page.goto(url+"/api/auth/keepalive")
                page.locator("button").click(timeout=3000)
                for _ in range(100):
                    if len(seen)>=2:
                        break
                    page.wait_for_timeout(100)
                self.assertEqual(seen[:2],[303,303])
                page.locator("#message").wait_for()
                self.assertIn("已开启续期",page.locator("#message").inner_text())
                browser.close()
            finally:
                srv.should_exit = True
                th.join(5)
