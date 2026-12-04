"""Submission receipts, version upgrades, and rejection without any partial records."""
import hashlib
import io
import json
import time
import zipfile

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from server import auth, db, media, terms
from server.app import app


@pytest.fixture
def client(tmp_path,monkeypatch):
    monkeypatch.setenv("WORKSHOP_DATA_DIR",str(tmp_path))
    monkeypatch.setattr(auth,"principal",lambda request,**_:dict(id="artist",name="Artist",kind="human"))
    with TestClient(app,raise_server_exceptions=False) as http:
        yield http


def payload():
    return dict(title="Test",description="Preview",originalAuthor="Original",source="Original",terms="CC BY",
                redistributionConfirmed=True,worlds=["figure"],termsAccepted=True,
                termsVersion=terms.document().version,termsSha256=terms.document().sha256)


def post(http,data,key="demo"):
    zipdata,pic=io.BytesIO(),io.BytesIO()
    Image.new("RGB",(2,2)).save(pic,format="PNG")
    with zipfile.ZipFile(zipdata,"w") as archive:
        archive.writestr("figure.json",'{"name":"Demo"}')
        archive.writestr("logo.png",pic.getvalue())
    return http.post("/api/packs",headers={"Idempotency-Key":key},
                     data={"metadata":data if isinstance(data,str) else json.dumps(data)},
                     files={"archive":("demo.zip",zipdata.getvalue(),"application/zip"),
                            "previews":("cover.png",pic.getvalue(),"image/png")})


def assert_empty():
    with db.connect() as c:
        for table in ("packs","media","media_uploads","media_pending_keys","media_submission_keys","submission_consents"):
            assert not c.execute(f"SELECT 1 FROM {table}").fetchone()
    assert not list(media.storage().iterdir())


def test_get_terms_and_receipt_use_identical_text_and_trusted_author(client):
    doc=client.get("/api/terms").json()
    assert set(doc)=={"version","sha256","text"}
    assert doc["version"]==client.get("/api/health").json()["termsVersion"]=="2026-12-05.1"
    assert doc["text"] and "\r" not in doc["text"]
    assert hashlib.sha256(doc["text"].encode("utf-8")).hexdigest()==doc["sha256"]
    start=int(time.time())
    result=post(client,{**payload(),"subject":"impostor","acceptedAt":1,"consent":["forged","hash"]})
    assert result.status_code==201,result.text
    assert client.get("/api/packs/"+result.json()["id"]).json()["originalAuthor"]=="Original"
    replay=post(client,payload())
    assert replay.status_code==200 and replay.json()==result.json()
    with db.connect() as c:
        receipt,=c.execute("SELECT * FROM submission_consents").fetchall()
        assert receipt["subject"]=="artist" and receipt["pack_id"]==result.json()["id"]
        assert start<=receipt["accepted_at"]<=int(time.time())
        assert receipt["sha256"]==doc["sha256"] and receipt["version"]==doc["version"]
        archived,=c.execute("SELECT * FROM workshop_terms").fetchall()
        assert dict(archived)==doc


@pytest.mark.parametrize("key,value",[
    ("termsAccepted",False),("termsAccepted",1),("termsAccepted","true"),("termsAccepted",None),
    ("termsVersion",None),("termsVersion","2026-12-05"),("termsVersion",100),
    ("termsSha256","0"*64),("redistributionConfirmed",False),("redistributionConfirmed",None),
    ("originalAuthor","  "),("originalAuthor", None)
])
def test_rejects_missing_tampered_or_unaccepted_terms(client,key,value):
    data=payload()
    if value is None:
        del data[key]
    else:
        data[key]=value
    assert post(client,data).status_code==422
    assert_empty()


def test_duplicate_consent_fields_are_ambiguous(client):
    raw='{"termsAccepted":false,'+json.dumps(payload())[1:]
    assert post(client,raw).status_code==422
    assert_empty()


def test_pack_and_receipt_roll_back_together(client):
    with db.connect() as c:
        c.execute("""CREATE TRIGGER fail_media BEFORE INSERT ON media
                     BEGIN SELECT RAISE(ABORT,'test fixture failure'); END""")
    assert post(client,payload()).status_code==500
    assert_empty()
    with db.connect() as c:
        c.execute("DROP TRIGGER fail_media")
    assert post(client,payload()).status_code==201


def test_terms_upgrade_keeps_old_version_and_does_not_backfill(client,monkeypatch):
    old=payload()
    first=post(client,old)
    assert first.status_code==201
    with db.connect() as c:
        c.execute("""INSERT INTO packs(id,title,description,author_id,source,terms,status,created_at)
                     VALUES('legacy','Old','','artist','','','approved',1)""")
    text="Future agreement\n"
    digest=hashlib.sha256(text.encode("utf-8")).hexdigest()
    monkeypatch.setattr(terms,"document",lambda:terms.Document(old["termsVersion"],digest,text))
    with pytest.raises(RuntimeError,match="without a new version"):
        db.initialize()
    monkeypatch.setattr(terms,"document",lambda:terms.Document("future",digest,text))
    db.initialize()
    db.initialize()
    assert post(client,old,key="another").status_code==422
    assert post(client,payload()).json()==first.json()
    assert post(client,payload(),key="another").status_code==201
    with db.connect() as c:
        assert not c.execute("SELECT 1 FROM submission_consents WHERE pack_id='legacy'").fetchone()
        assert c.execute("SELECT version FROM submission_consents WHERE pack_id=?",(first.json()["id"],)).fetchone()[0]==old["termsVersion"]
        assert c.execute("SELECT count(*) FROM workshop_terms").fetchone()[0]==2
        assert c.execute("SELECT count(*) FROM submission_consents").fetchone()[0]==2
        assert not c.execute("PRAGMA foreign_key_check").fetchall()



def test_01_upgrade_keeps_existing_admin_sessions_and_world_codes(client):
    with db.connect() as c:
        # Recreate the old schema and populate synthetic data, including a live login.
        c.execute("DROP TABLE submission_consents")
        c.execute("DROP TABLE workshop_terms")
        c.execute("ALTER TABLE packs DROP COLUMN original_author")
        c.execute("INSERT INTO users VALUES('artist','old','human','admin')")
        c.execute("""INSERT INTO packs(id,title,description,author_id,source,terms,status,created_at)
                     VALUES('legacy','Old','','artist','','','approved',1)""")
        c.execute("INSERT INTO ffa_sessions VALUES('sample','artist','name','fixture',unixepoch()+60)")
        c.execute("INSERT INTO ffa_world_tokens VALUES('token','sample',unixepoch()+60)")
        c.execute("INSERT INTO ffa_world_codes VALUES('code','sample',unixepoch()+60)")
    db.initialize()
    db.initialize()
    assert client.get("/api/me").json()["user"]["role"]=="admin"
    assert client.get("/api/packs/legacy").json()["originalAuthor"] is None
    with db.connect() as c:
        assert c.execute("SELECT subject FROM ffa_sessions WHERE id='sample'").fetchone()[0]=="artist"
        assert c.execute("SELECT id FROM ffa_world_tokens").fetchone()[0]=="token"
        assert c.execute("SELECT id FROM ffa_world_codes").fetchone()[0]=="code"
        assert not c.execute("SELECT 1 FROM submission_consents").fetchone()
        assert not c.execute("PRAGMA foreign_key_check").fetchall()
