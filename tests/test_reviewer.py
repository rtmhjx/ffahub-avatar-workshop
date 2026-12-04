"""A review grant is a narrow, revocable permission, independent of account login."""
import io
import json
import zipfile

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from server import auth, db, media, terms
from server.app import app


def as_user(subject):
    return {"X-Test-User":subject}


@pytest.fixture
def client(tmp_path,monkeypatch):
    monkeypatch.setenv("WORKSHOP_DATA_DIR",str(tmp_path))
    monkeypatch.setenv("WORKSHOP_PUBLIC_URL","https://testserver")
    monkeypatch.setenv("WORKSHOP_BOOTSTRAP_SUBJECT","boss")
    monkeypatch.setenv("WORKSHOP_EGRESS_KIB_S","4096")
    def principal(request,**kwargs):
        uid=request.headers.get("X-Test-User")
        if uid:
            return dict(id=uid,name=uid,kind="human")
    monkeypatch.setattr(auth,"principal",principal)
    with TestClient(app,base_url="https://testserver") as http:
        for uid in ("boss","maker","checker"):
            r=http.get("/api/me",headers=as_user(uid))
            assert r.json()["user"]["role"]==("admin" if uid=="boss" else "member")
        yield http


def grant(http,target,role,actor="boss",**extra):
    return http.put(f"/api/admin/users/{target}/role",headers=as_user(actor),json=dict(role=role,**extra))


def submit(http,subject):
    arc,img=io.BytesIO(),io.BytesIO()
    with zipfile.ZipFile(arc,"w") as z:
        z.writestr("sample.json","{}")
    Image.new("RGB",(4,4)).save(img,"PNG")
    metadata=dict(title="Draft",description="Private test",originalAuthor="Original",source="Original",terms="CC0",
                  redistributionConfirmed=True,termsAccepted=True,termsVersion=terms.VERSION,worlds=["figure"])
    result=http.post("/api/packs",headers=as_user(subject),data={"metadata":json.dumps(metadata)},files={
        "archive":("item.zip",arc.getvalue(),"application/zip"),"previews":("img.png",img.getvalue(),"image/png")})
    assert result.status_code==201,result.text
    return result.json()["id"]


def review(http,pid,decision="approve",actor="checker",check=True):
    payload={"decision":decision,"reason":"Review fixture"}
    if decision=="approve" and check:
        item=http.get("/api/packs/"+pid,headers=as_user(actor)).json()
        payload["reviewed"]=[v["id"] for v in item.get("reviewItems",[])]
    return http.post("/api/admin/packs/"+pid+"/review",headers=as_user(actor),json=payload)


def test_explicit_admin_confirmation_rollback_compatibility_and_last_admin(client):
    for extra in ({},{"confirmAdmin":1},{"confirmAdmin":"true"},{"confirmAdmin":False}):
        assert grant(client,"checker","admin",**extra).status_code==422
    assert grant(client,"boss","reviewer").status_code==409
    assert grant(client,"checker","reviewer").json()["role"]=="reviewer"
    users=client.get("/api/admin/users",params={"q":"checker"},headers=as_user("boss")).json()["items"]
    assert users[0]["role"]=="reviewer"
    db.initialize()
    assert client.get("/api/me",headers=as_user("checker")).json()["user"]["role"]=="reviewer"
    # An old build sees a safe member. Legacy role writes cannot resurrect a stale grant.
    with db.connect() as c:
        assert c.execute("SELECT role FROM users WHERE id='checker'").fetchone()[0]=="member"
        c.execute("UPDATE users SET role='member' WHERE id='checker'")
    assert client.get("/api/me",headers=as_user("checker")).json()["user"]["role"]=="member"
    assert grant(client,"checker","admin",confirmAdmin=True).status_code==200
    assert grant(client,"checker","reviewer").status_code==200
    assert grant(client,"boss","member").status_code==409
    assert grant(client,"boss","reviewer").status_code==409
    with db.connect() as c:
        assert c.execute("SELECT role FROM users WHERE id='boss'").fetchone()[0]=="admin"
        assert c.execute("SELECT action,detail FROM audit ORDER BY id DESC LIMIT 1").fetchone()[1]=="reviewer"
        assert not c.execute("PRAGMA foreign_key_check").fetchall()


def test_reviewer_scope_self_review_and_two_distinct_decisions(client):
    a,b,own=submit(client,"maker"),submit(client,"maker"),submit(client,"checker")
    h=as_user("checker")
    assert grant(client,"checker","reviewer").status_code==200
    queue=client.get("/api/admin/queue",headers=h).json()
    assert queue["total"]==2 and {p["id"] for p in queue["items"]}=={a,b}
    assert "reviewItems" not in client.get("/api/packs/"+own,headers=h).json()
    for decision in ("approve","reject"):
        assert review(client,own,decision).status_code==403
    for suffix in ("","/previews/0","/download"):
        assert client.get("/api/packs/"+a+suffix,headers=h).status_code==200
    if hasattr(media,"review_items"):
        assert review(client,a,check=False).status_code==422
    assert review(client,a).status_code==200
    assert review(client,b,"reject").status_code==200
    for suffix in ("","/previews/0","/download","/comments"):
        assert client.get("/api/packs/"+b+suffix,headers=h).status_code==404
    assert client.get("/api/packs/"+b,headers=as_user("maker")).json()["reason"]=="Review fixture"
    assert client.get("/api/admin/queue",headers=h).json()["total"]==0
    assert review(client,b,"approve",check=False).status_code==409
    # Preserve existing administrator authority, even over their own submission.
    assert review(client,submit(client,"boss"),actor="boss").status_code==200


def test_reviewer_cannot_manage_accounts_remove_content_or_manage_worlds(client):
    assert grant(client,"checker","reviewer").status_code==200
    h=as_user("checker")
    assert client.get("/api/admin/users",headers=h).status_code==403
    assert grant(client,"checker","admin","checker",confirmAdmin=True).status_code==403
    assert grant(client,"maker","reviewer","checker").status_code==403
    pid=submit(client,"maker")
    assert review(client,pid).status_code==200
    comment=client.post(f"/api/packs/{pid}/comments",json={"body":"Hello"},headers=as_user("maker")).json()
    assert client.delete("/api/comments/"+comment["id"],headers=h).status_code==403
    assert client.delete("/api/admin/packs/"+pid,headers=h).status_code==403
    world={"name":"Lab","spec":"ZIP","workflow":"Prepare"}
    assert client.put("/api/worlds/lab",json=world,headers=h).status_code==403
    assert client.put("/api/worlds/figure",json=world,headers=h).status_code==403
    assert client.put("/api/worlds/lab",json={**world,"ownerId":"checker"},headers=as_user("boss")).status_code==200
    assert client.put("/api/worlds/lab",json={**world,"workflow":"Revised"},headers=h).status_code==200
    assert client.put("/api/worlds/lab",json={**world,"ownerId":"maker"},headers=h).status_code==403


def test_private_transfer_and_prior_authority_do_not_survive_revocation(client):
    grant(client,"checker","reviewer")
    h=as_user("checker")
    pid=submit(client,"maker")
    with db.connect() as c:
        c.execute("INSERT INTO media_streams VALUES('in-progress',?,'checker',unixepoch()+100)",(pid,))
    media._check_staff_transfer("in-progress")
    assert grant(client,"checker","member").status_code==200
    assert client.get("/api/me",headers=h).json()["user"]["role"]=="member"
    assert client.get("/api/admin/queue",headers=h).status_code==403
    for suffix in ("","/download","/previews/0"):
        assert client.get("/api/packs/"+pid+suffix,headers=h).status_code==404
    assert review(client,pid,"reject").status_code==403
    assert grant(client,"checker","reviewer").status_code==200
    with pytest.raises(RuntimeError,match="no longer authorized"):
        media._check_staff_transfer("in-progress")
    assert client.get("/api/packs/"+pid,headers=h).status_code==200


def test_upgrade_retires_bot_roles_without_transferring_them_to_humans(client):
    with db.connect() as c:
        c.execute("INSERT INTO users VALUES('old-boss','boss','bot','admin')")
        c.execute("INSERT INTO users VALUES('old-checker','checker','bot','member')")
        c.execute("INSERT INTO reviewer_grants(user_id) VALUES('old-checker')")
        c.execute("INSERT INTO ffa_sessions VALUES('s','old-boss','boss','fixture',unixepoch()+300)")
        c.execute("INSERT INTO ffa_world_tokens VALUES('w','s',unixepoch()+300)")
    db.initialize()
    with db.connect() as c:
        assert not c.execute("SELECT 1 FROM ffa_world_tokens WHERE id='w'").fetchone()
        assert c.execute("SELECT role FROM users WHERE id='old-boss'").fetchone()[0]=="member"
        assert not c.execute("SELECT 1 FROM reviewer_grants WHERE user_id='old-checker'").fetchone()
        assert db.current_role(c,"boss")=="admin"
        assert db.current_role(c,"checker")=="member"
        assert db.current_role(c,"old-boss") is None
        assert not c.execute("PRAGMA foreign_key_check").fetchall()
    assert grant(client,"old-boss","reviewer").status_code==404
    assert client.get("/api/me",headers=as_user("old-boss")).status_code==403


def test_only_validated_public_details_include_installation(client):
    pid=submit(client,"maker")
    url="/api/packs/"+pid
    assert "installation" not in client.get(url,headers=as_user("maker")).json()
    assert review(client,pid,actor="boss").status_code==200
    assert client.get(url,headers=as_user("checker")).json()["installation"]=={"level":"standard","figures":[]}
    with db.connect() as c:
        c.execute("UPDATE packs SET description='changed' WHERE id=?",(pid,))
    assert client.get(url,headers=as_user("checker")).status_code==409
