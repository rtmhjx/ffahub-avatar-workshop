"""Bot access, persistence and optional end-to-end tests against a real upstream FFA checkout.

FFA_HUB_SOURCE selects a checkout with Node dependencies. Unmodified upstream must deny uploads.
Use FFA_HUB_UPLOAD_ACTION=1 only when testing a checkout implementing the named authority action.
"""
import io
import json
import os
import secrets
import socket
import subprocess
import time
import uuid
import zipfile
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient
from PIL import Image

from server import auth, db, media
from server.app import app


def identity():
    return "ffa_" + str(uuid.uuid4())


def headers(token):
    return {"Authorization":"Bearer "+token}


def upload(http, token, extra=None, key=None):
    zipdata, pic = io.BytesIO(), io.BytesIO()
    with zipfile.ZipFile(zipdata,"w") as arc:
        arc.writestr("figure.json",'{"name":"test"}')
    Image.new("RGB",(2,2)).save(pic,format="PNG")
    payload = dict(title="Pack", description="Test",originalAuthor="Artist",source="Original",terms="CC0",
                   redistributionConfirmed=True, termsAccepted=True, termsVersion="2026-12-05.1",worlds=["figure"], tags=[], coverIndex=0)
    return http.post("/api/packs",headers={**headers(token),**({"Idempotency-Key":key} if key else {})},
                     data={"metadata":json.dumps({**payload,**(extra or {})})},
                     files=[("archive",("item.zip",zipdata.getvalue(),"application/zip")),
                            ("previews",("cover.png",pic.getvalue(),"image/png"))])


@pytest.fixture
def market(tmp_path,monkeypatch):
    monkeypatch.setenv("WORKSHOP_DATA_DIR",str(tmp_path))
    monkeypatch.setenv("WORKSHOP_PUBLIC_URL","https://workshop.example")
    monkeypatch.setenv("FFA_SERVICE_ID","avatar-workshop")
    monkeypatch.setenv("FFA_SERVICE_SECRET",secrets.token_urlsafe(32))
    monkeypatch.delenv("WORKSHOP_BOOTSTRAP_BOT_SUBJECT",raising=False)
    with TestClient(app,follow_redirects=False) as http:
        yield http


@pytest.fixture
def hub(monkeypatch):
    subject = identity()
    claims = dict(active=True, issuer=auth.ISSUER, audience="avatar-workshop",subject=subject, botId=subject,
                  principalType="bot",role="connector", scope=["bot:connect","bot:execute"],routeEpoch=1,isPrimary=True,
                  authorizationId="avatar-workshop:installation",installationId="installation",deviceId="device",
                  expiresAt=int(time.time()*1000)+3600000)
    state = dict(token=secrets.token_urlsafe(32),claims=claims,decision={},mode="bound",actions=[])
    def endpoint(method,url,**kwargs):
        assert method == "POST" and kwargs["auth"][0] == "avatar-workshop"
        data = kwargs["json"]
        if url.endswith("/links"):
            assert data == {"subject":claims["subject"]}
            return {"ok":True,"result":{"subject":claims["subject"],"kind":"bot","profile":{"nickname":"Same name"}}}
        assert data["token"] == state["token"]
        if url.endswith("/introspect"):
            return {"ok":True,"result":dict(claims)}
        assert url.endswith("/authorize-operation") and data["routeEpoch"] == claims["routeEpoch"]
        action=data["action"]
        state["actions"].append(action)
        if action == auth.UPLOAD_ACTION:
            if state["mode"] == "offline":
                from fastapi import HTTPException
                raise HTTPException(503,"Hub unavailable")
            if state["mode"] in ("unbound","unsupported"):
                reason={"unbound":"human_binding_required","unsupported":"unknown_action"}[state["mode"]]
                return {"ok":True,"result":{"allowed":False,"reason":reason}}
            return {"ok":True,"result":{**claims,"allowed":True,"action":action,**state["decision"]}}
        return {"ok":True,"result":{**claims,"allowed":True}}
    monkeypatch.setattr(auth,"_json",endpoint)
    return state


@pytest.mark.parametrize("field,value",[
    ("action", None), ("action","bot.execute"),("active",False), ("routeEpoch",True), ("isPrimary",False),
    ("subject","another-bot"),("audience","another-service"), ("installationId","another-installation"), ("allowed",1)
])
def test_malformed_or_substituted_authority_cannot_stage_files(market,hub,field,value):
    hub["decision"][field]=value
    result=upload(market,hub["token"])
    assert result.status_code==503, result.text
    with db.connect() as c:
        assert not c.execute("SELECT 1 FROM media_uploads").fetchone()
        assert not c.execute("SELECT 1 FROM packs").fetchone()


@pytest.mark.parametrize("status,expected",[("unbound",403),("unsupported",503),("offline",503)])
def test_bound_check_and_fail_closed_before_receiving_body(market,hub,monkeypatch,status,expected):
    hub["mode"]=status
    # Local role, request claims or headers do not exempt a Bot, even an administrator.
    monkeypatch.setenv("WORKSHOP_BOOTSTRAP_BOT_SUBJECT",hub["claims"]["subject"])
    token=hub["token"]
    assert market.get("/api/me",headers=headers(token)).json()["user"]["role"]=="admin"
    reply=market.post("/api/packs",headers={**headers(token),"X-Workshop-Human-Bound":"true"},
                      json={"humanBound":True,"ownerId":identity()})
    assert reply.status_code==expected
    assert market.get("/api/me/upload-permission",headers=headers(token)).status_code==expected
    assert market.get("/api/packs",headers=headers(token)).status_code==200
    with db.connect() as c:
        assert not c.execute("SELECT 1 FROM media_uploads").fetchone()


@pytest.mark.parametrize("change,expected",[("unbound",403),("offline",503),("reseated-runtime",403)])
def test_slow_upload_rechecks_binding_and_cleans_staging(market,hub,monkeypatch,change,expected):
    save=media._save_preview
    def change_after_preview(*args,**kwargs):
        size=save(*args,**kwargs)
        if change=="reseated-runtime":
            hub["claims"]["routeEpoch"]+=2
        else:
            hub["mode"]=change
        return size
    monkeypatch.setattr(media,"_save_preview",change_after_preview)
    response=upload(market,hub["token"],key="live-auth")
    assert response.status_code==expected, response.text
    assert hub["actions"]==[auth.UPLOAD_ACTION]*2
    assert not list(media.storage().iterdir())
    with db.connect() as c:
        for table in ("packs","media","media_uploads","media_pending_keys","media_submission_keys"):
            assert not c.execute(f"SELECT 1 FROM {table}").fetchone()


def test_stable_bot_attribution_and_idempotent_upload(market,hub):
    token=hub["token"]
    result=upload(market,token,key="v1")
    assert result.status_code==201,result.text
    assert upload(market,token,key="v1").json()==result.json()
    assert hub["actions"]==[auth.UPLOAD_ACTION]*3
    item=market.get("/api/packs/"+result.json()["id"], headers=headers(token)).json()
    assert item["author"]["name"]=="Same name" and item["author"]["id"]==hub["claims"]["subject"]
    assert item["originalAuthor"]=="Artist"
    hub["mode"]="unbound"
    assert upload(market,token,key="v1").status_code==403


def test_upgrade_invalidates_human_sessions_and_preserves_authorship(market,hub,monkeypatch):
    human=identity()
    monkeypatch.setenv("WORKSHOP_BOOTSTRAP_SUBJECT",human) # retired human bootstrap
    with db.connect() as c:
        c.execute("INSERT INTO users VALUES(?,?,'human','admin')",(human,"Old author"))
        c.execute("INSERT INTO packs(id,title,description,author_id,source,terms,status,created_at) VALUES('old','Old','',?,'','','approved',1)",(human,))
        c.execute("CREATE TABLE ffa_sessions(id TEXT PRIMARY KEY,access_token TEXT NOT NULL)")
        c.execute("INSERT INTO ffa_sessions VALUES('old','retired')")
        for name in ("ffa_flows","ffa_world_tokens","ffa_world_codes"):
            c.execute(f"CREATE TABLE {name}(id TEXT REFERENCES ffa_sessions(id))")
            c.execute(f"INSERT INTO {name} VALUES('old')")
    db.initialize()
    db.initialize()
    with db.connect() as c:
        assert not c.execute("SELECT name FROM sqlite_master WHERE name GLOB 'ffa_*'").fetchone()
        assert c.execute("SELECT author_id FROM packs WHERE id='old'").fetchone()[0]==human
    market.cookies.set(auth.SESSION,"old")
    assert market.get("/api/me").json()=={"user":None}
    assert market.get("/api/packs").status_code==401
    assert market.get("/api/admin/queue",headers={"X-Workshop-Subject":human}).status_code==401
    assert market.get("/api/me",headers=headers("ws1_"+secrets.token_urlsafe(32))).status_code==401
    for method,path in (("get","login"),("get","register"),("get","callback"),("get","connect"),
                        ("post","world-exchange"),("post","world-code")):
        r=getattr(market,method)("/api/auth/"+path,headers={"Origin":"https://workshop.example"})
        assert r.status_code==410 and "location" not in r.headers
    market.cookies.clear()
    h=headers(hub["token"])
    assert market.get("/api/me",headers=h).json()["user"]["role"]=="member"
    monkeypatch.setenv("WORKSHOP_BOOTSTRAP_BOT_SUBJECT",hub["claims"]["subject"])
    assert market.get("/api/me",headers=h).json()["user"]["role"]=="admin"
    assert market.put("/api/admin/users/"+human+"/role",headers=h,json={"role":"admin"}).status_code==404
    assert market.put("/api/admin/users/"+hub["claims"]["subject"]+"/role",headers=h,json={"role":"member"}).status_code==409
    assert market.get("/api/admin/users",headers=h).json()["total"]==1


def test_operator_cannot_substitute_another_project(market,hub,monkeypatch):
    monkeypatch.setenv("FFA_SERVICE_ID","other-project")
    assert market.get("/api/packs",headers=headers(hub["token"])).status_code==503
    assert not hub["actions"]
    health=market.get("/api/health").json()
    assert health["marketProtocol"]==2 and health["authConfigured"] is False


@pytest.mark.parametrize("code,bad,expected", [(200,True,503),(302,False,503),(401,False,503),(429,False,429),(503,False,503)])
def test_bad_upstream_transport_is_closed(market,monkeypatch,code,bad,expected):
    def response(method,url,**kwargs):
        assert kwargs["follow_redirects"] is False
        return httpx.Response(code,content=b"invalid" if bad else b"{}")
    monkeypatch.setattr(auth.httpx,"request",response)
    assert market.get("/api/packs",headers=headers(secrets.token_urlsafe(32))).status_code==expected


def test_live_upstream_bot_installations(market,monkeypatch):
    source=os.getenv("FFA_HUB_SOURCE")
    if not source:
        pytest.skip("Point FFA_HUB_SOURCE at an installed FFA Hub checkout to run this integration")
    patched=os.getenv("FFA_HUB_UPLOAD_ACTION")=="1"
    with socket.socket() as sock:
        sock.bind(("127.0.0.1",0))
        port=sock.getsockname()[1]
    proc=subprocess.Popen(["node",str(Path(__file__).with_name("ffa_fixture.mjs").resolve())],
                          cwd=source,env={**os.environ,"FFA_TEST_PORT":str(port)},text=True,encoding="utf-8",
                          stdin=subprocess.PIPE,stdout=subprocess.PIPE)
    try:
        fixture=json.loads(proc.stdout.readline())
        def event(action):
            proc.stdin.write(action+"\n")
            proc.stdin.flush()
            assert proc.stdout.readline().strip()=="ok"
        def h(name):
            return headers(fixture[name])
        monkeypatch.setenv("FFA_SERVICE_SECRET","test-service")
        monkeypatch.setattr(auth,"ISSUER",fixture["issuer"])
        monkeypatch.setattr(auth,"_transport",lambda:fixture["issuer"])
        assert market.get("/api/me",headers=h("token")).status_code==403
        assert market.get("/api/me",headers=h("other")).status_code==401
        assert market.get("/api/me",headers=h("botToken")).status_code==403
        event("primary")
        user=market.get("/api/me",headers=h("botToken")).json()["user"]
        assert user=={"id":fixture["bot"],"name":"Fixture bot","kind":"bot","role":"member"}
        independent=market.get("/api/me",headers=h("freeToken")).json()["user"]
        assert independent["id"]!=user["id"] and independent["name"]==user["name"]
        assert market.get("/api/packs",headers=h("freeToken")).status_code==200
        preflight=market.get("/api/me/upload-permission",headers=h("botToken"))
        assert preflight.status_code==(200 if patched else 503)
        if patched:
            assert preflight.json()=={"allowed":True}
        assert market.get("/api/me/upload-permission",headers=h("freeToken")).status_code==(403 if patched else 503)
        assert upload(market,fixture["freeToken"]).status_code==(403 if patched else 503)
        first=upload(market,fixture["botToken"])
        assert first.status_code==(201 if patched else 503), first.text
        if patched:
            pid=first.json()["id"]
            assert market.get("/api/mine",headers=h("freeToken")).json()["total"]==0
            assert market.get("/api/packs",headers=h("freeToken"),params={"author":fixture["bot"]}).json()["total"]==0
            for suffix in ("","/previews/0","/download","/comments"):
                assert market.get("/api/packs/"+pid+suffix,headers=h("freeToken")).status_code==404
            author=market.get("/api/packs/"+pid,headers=h("botToken")).json()["author"]
            assert author["id"]==fixture["bot"] and author["name"]=="Fixture bot"
        # The same live Hub token gains and loses a local reviewer grant immediately.
        monkeypatch.setenv("WORKSHOP_BOOTSTRAP_BOT_SUBJECT",fixture["bot"])
        assert market.get("/api/me",headers=h("botToken")).json()["user"]["role"]=="admin"
        role_path="/api/admin/users/"+independent["id"]+"/role"
        for role,queue_status in (("reviewer",200),("member",403)):
            assert market.put(role_path,json={"role":role},headers=h("botToken")).status_code==200
            assert market.get("/api/me",headers=h("freeToken")).json()["user"]["role"]==role
            assert market.get("/api/admin/queue",headers=h("freeToken")).status_code==queue_status
            assert market.get("/api/admin/users",headers=h("freeToken")).status_code==403
            if patched:
                assert market.get("/api/packs/"+pid,headers=h("freeToken")).status_code==(200 if role=="reviewer" else 404)
        event("switch-primary")
        assert market.get("/api/me",headers=h("botToken")).status_code==403
        assert market.get("/api/me",headers=h("secondBotToken")).status_code==200
        if patched:
            # Real upstream human release after the files have arrived. The bearer and Bot's
            # primary installation remain valid, while the separate upload decision changes.
            save=media._save_preview
            def after_preview(*args,**kwargs):
                n=save(*args,**kwargs)
                event("release")
                return n
            monkeypatch.setattr(media,"_save_preview",after_preview)
            result=upload(market,fixture["secondBotToken"],key="revocation")
            assert result.status_code==403,result.text
            assert market.get("/api/me",headers=h("secondBotToken")).status_code==200
            assert upload(market,fixture["secondBotToken"]).status_code==403
            with db.connect() as c:
                assert c.execute("SELECT count(*) FROM packs").fetchone()[0]==1
                assert not c.execute("SELECT 1 FROM media_uploads").fetchone()
                assert not c.execute("SELECT 1 FROM media_pending_keys").fetchone()
        else:
            event("revoke-primary")
            assert market.get("/api/me",headers=h("secondBotToken")).status_code==401
    finally:
        proc.stdin.close()
        try: proc.wait(4)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait()
        proc.stdout.close()
