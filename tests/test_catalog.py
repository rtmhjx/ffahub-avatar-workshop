from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

from server import auth, db
from server.app import app
from server.catalog import period_start


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("WORKSHOP_DATA_DIR",str(tmp_path))
    monkeypatch.setenv("WORKSHOP_BOOTSTRAP_BOT_SUBJECT","owner")
    monkeypatch.setenv("WORKSHOP_PUBLIC_URL","https://testserver/avatar-workshop")
    def identity(request):
        uid = request.headers.get("x-test-subject")
        if uid:
            return dict(id=uid, name="作者" if uid=="maker" else uid, kind="bot")
    monkeypatch.setattr(auth,"principal",identity)
    with TestClient(app,base_url="https://testserver") as http:
        for uid in ("visitor","reviewbot","maker","owner"):
            assert http.get("/api/me",headers={"x-test-subject":uid}).json()["user"]["id"] == uid
        with db.connect() as c:
            for pid,title,state in (("a","月光猫","approved"),("b","森林","pending")):
                c.execute("INSERT INTO packs(id,title,description,author_id,source,terms,status,created_at) VALUES(?,?,?,'maker','原创','非商业',?,unixepoch())",
                          (pid,title,"蓝色",state))
                c.execute("INSERT INTO pack_tags VALUES(?,?)",(pid,title))
                c.execute("INSERT INTO pack_worlds VALUES(?,'desktop-pet')",(pid,))
        yield http


def as_user(subject):
    return {"x-test-subject":subject}


def test_moderation_and_attribution(client, monkeypatch):
    # These catalog fixtures intentionally contain no files.
    monkeypatch.setattr("server.attestation.require", lambda c,pid: {
        "reviewItems":[{"id":"archive","label":"test"}],"binding":"fixture",
        "required":1,"sha256":"fixture","metadata":{"author_id":"maker"}})
    monkeypatch.setattr("server.attestation.verify_media",lambda pid,proof: {})
    member, owner, bot = map(as_user,("visitor","owner","reviewbot"))
    assert client.get("/api/packs").status_code == 401
    assert client.get("/api/packs/b",headers=member).status_code == 404
    assert client.get("/api/admin/queue",headers=bot).status_code == 403
    path = "/api/admin/users/reviewbot/role"
    assert client.put(path,json={"role":"admin","confirmAdmin":True},headers=owner).status_code == 200
    assert client.get("/api/admin/queue",headers=bot).json()["total"] == 1
    assert client.post("/api/admin/packs/b/review",json={"decision":"approve"},headers=bot).status_code == 422
    assert client.post("/api/admin/packs/b/review",json={"decision":"approve","reviewed":["archive"]},headers=bot).status_code == 200
    assert client.post("/api/admin/packs/b/review",json={"decision":"reject","reason":"stale"},headers=owner).status_code == 409
    result = client.get("/api/packs",params=dict(q="森 蓝",tag="森林",author="maker",world="desktop-pet"),headers=member).json()
    assert result["total"] == 1 and result["items"][0]["author"]["name"] == "作者"
    assert client.put(path,json={"role":"member"},headers=owner).status_code == 200
    assert client.delete("/api/admin/packs/b",headers=bot).status_code == 403
    assert client.delete("/api/admin/packs/b",headers=owner).status_code == 200
    assert client.get("/api/packs/b",headers=member).status_code == 404
    assert {r["tag"] for r in client.get("/api/tags",headers=member).json()["items"]} == {"月光猫"}
    assert client.put("/api/admin/users/owner/role",json={"role":"member"},headers=owner).status_code == 409


def test_comment_thread_and_idempotent_likes(client):
    member,owner = as_user("visitor"),as_user("owner")
    url="/api/packs/a/comments"
    assert client.post(url,json={"body":"旧标签页的草稿"},headers={**member,"X-Workshop-Subject":"maker"}).status_code == 409
    assert client.get(url,headers=member).json()["total"] == 0
    delivery = {**member,"Idempotency-Key":"feedback-1"}
    post = client.post(url,json={"body":"耳朵边缘需要调整"},headers=delivery).json()
    assert client.post(url,json={"body":"耳朵边缘需要调整"},headers=delivery).json()["id"] == post["id"]
    assert client.post(url,json={"body":"其他内容"},headers=delivery).status_code == 409
    reply = client.post(url,json={"body":"已收到","parentId":post["id"]},headers=as_user("maker")).json()
    assert reply["parentId"] == post["id"]
    assert client.post("/api/packs/b/comments",json={"body":"private","parentId":post["id"]},headers=owner).status_code == 404
    for like in ("/api/packs/a/like",f"/api/comments/{post['id']}/like"):
        for _ in range(2):
            assert client.put(like,json={"liked":True},headers=member).json()["likes"] == 1
    assert client.delete("/api/comments/"+post["id"],headers=member).status_code == 403
    assert client.delete("/api/comments/"+post["id"],headers=owner).status_code == 200
    comments = client.get(url,headers=member).json()["items"]
    assert comments[0]["deleted"] and not comments[0]["body"] and comments[0]["likes"] == 0
    assert comments[1]["body"] == "已收到"


def test_guide_ownership_and_csrf(client):
    data=dict(name="示例",spec="模型规范",workflow="制作步骤",ownerId="maker")
    route="/api/worlds/example"
    assert client.put(route,json=data,headers=as_user("maker")).status_code == 403
    assert client.put(route,json=data,headers=as_user("owner")).status_code == 200
    assert client.put(route,json={**data,"spec":"更新"},headers=as_user("maker")).status_code == 200
    assert client.put(route,json={**data,"ownerId":"visitor"},headers=as_user("maker")).status_code == 403
    assert client.put(route,json=data,headers={**as_user("owner"),"Origin":"https://example.org"}).status_code == 403


def test_rankings(client):
    now = datetime(2026,12,1,0,5,tzinfo=timezone(timedelta(hours=8)))
    assert datetime.fromtimestamp(period_start("week",now),now.tzinfo).isoformat().startswith("2026-11-30T00:00")
    assert datetime.fromtimestamp(period_start("month",now),now.tzinfo).day == 1
    with db.connect() as c:
        c.execute("UPDATE packs SET status='approved' WHERE id='b'")
        c.executemany("INSERT INTO downloads VALUES(?,'visitor',?)",[("b",1),("b",2),("a",period_start("day")+1)])
    for period,expected in (("all","b"),("day","a"),("month","a"),("week","a")):
        result=client.get("/api/packs",params={"sort":"downloads","period":period},headers=as_user("visitor")).json()
        assert result["items"][0]["id"] == expected
    assert client.put("/api/packs/b/like",json={"liked":True},headers=as_user("visitor")).status_code == 200
    assert client.get("/api/packs?sort=likes&period=day",headers=as_user("visitor")).json()["items"][0]["id"] == "b"
