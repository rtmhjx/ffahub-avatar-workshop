"""Media contract tests use a temporary directory, SQLite and synthetic authenticated principals."""
import time
import hashlib
import io
import json
import zipfile
from concurrent.futures import ThreadPoolExecutor
from threading import Event

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from PIL import Image

from server import db, media


def archive():
    data = io.BytesIO()
    with zipfile.ZipFile(data, "w", compression=zipfile.ZIP_DEFLATED) as bundle:
        bundle.writestr("Avatar/manifest.json", '{"name":"test"}')
    return data.getvalue()


def preview():
    data = io.BytesIO()
    Image.new("RGBA", (32, 32), (0, 255, 0, 128)).save(data, format="PNG")
    return data.getvalue()


@pytest.fixture
def shop(tmp_path, monkeypatch):
    def principal(request):
        who = request.headers.get("X-Test-Principal")
        if not who:
            raise HTTPException(401)
        return {"id": who, "kind": "human", "role": "admin" if who == "review" else "member"}

    monkeypatch.setenv("WORKSHOP_DATA_DIR", str(tmp_path))
    monkeypatch.setattr(media, "current_user", principal)
    monkeypatch.setattr(media, "upload_user", principal)
    monkeypatch.setenv("WORKSHOP_EGRESS_KIB_S", "4096")
    db.initialize()
    with db.connect() as conn:
        conn.executemany("INSERT INTO users VALUES(?,?,?,?)",
                         [("review","R","human","admin"),("artist","A","human","member"),("reader","B","human","member")])
    app = FastAPI()
    app.include_router(media.router)
    with TestClient(app) as client:
        yield client, db.connect


def headers(subject="artist"):
    return {"X-Test-Principal": subject}


def submit(client, image=None, zip_data=None, world="desktop-pet", key=None, subject="artist"):
    meta = dict(title="Tina", description="立绘", originalAuthor="Fixture artist", redistributionConfirmed=True, termsAccepted=True, termsVersion="2026-12-05.1", source="原创", terms="署名", worlds=[world], tags=["Art","art","立绘"], coverIndex=0)
    auth_headers = headers(subject)
    if key is not None:
        auth_headers["Idempotency-Key"] = key
    return client.post("/api/packs", data={"metadata": json.dumps(meta)}, headers=auth_headers,
                       files=[("archive", ("Tina.zip", archive() if zip_data is None else zip_data, "application/zip")),
                              ("previews", ("cover.png", preview() if image is None else image, "image/png"))])


def test_submission_key_replays_after_deletion_and_is_scoped(shop):
    client, connect = shop
    assert submit(client, key="not allowed").status_code == 422
    assert submit(client, key="unique.1", image=b"invalid").status_code == 422
    first = submit(client, key="unique.1")
    assert first.status_code == 201
    replay = submit(client, key="unique.1", world="figure")
    assert replay.status_code == 200 and replay.json() == first.json()
    assert replay.headers["Idempotency-Replayed"] == "true"
    with connect() as conn:
        conn.execute("UPDATE packs SET status='deleted' WHERE id=?", (first.json()["id"],))
    media.reclaim()
    assert submit(client, key="unique.1").json() == {"id":first.json()["id"], "status":"deleted"}
    independent = submit(client, key="unique.1", subject="reader")
    assert independent.status_code == 201 and independent.json()["id"] != first.json()["id"]
    with connect() as conn:
        assert conn.execute("SELECT count(*) FROM packs").fetchone()[0] == 2


def test_concurrent_identical_key_reports_in_flight(shop, monkeypatch):
    client, connect = shop
    entered, release = Event(), Event()
    save = media._run_worker
    def paused(*args):
        entered.set()
        assert release.wait(timeout=8)
        return save(*args)
    monkeypatch.setattr(media, "_run_worker", paused)
    with ThreadPoolExecutor(max_workers=1) as worker:
        pending = worker.submit(submit, client, key="same")
        try:
            assert entered.wait(timeout=5)
            conflict = submit(client, key="same")
            assert conflict.status_code == 409 and conflict.headers["Retry-After"] == "2"
        finally:
            release.set()
        assert pending.result().status_code == 201
    assert submit(client, key="same").status_code == 200
    with connect() as conn:
        assert conn.execute("SELECT count(*) FROM packs").fetchone()[0] == 1


def test_private_review_and_public_count(shop):
    client, connect = shop
    assert client.post("/api/packs").status_code == 401
    # Use one archive so its creation timestamp cannot affect the digest assertion.
    data = archive()
    response = submit(client, zip_data=data)
    assert response.status_code == 201, response.text
    pack_id = response.json()["id"]
    path = f"/api/packs/{pack_id}"
    for suffix in ("/download", "/previews/0"):
        assert client.get(path + suffix).status_code == 401
        assert client.get(path + suffix, headers=headers("reader")).status_code == 404
    with connect() as db:
        db.execute("INSERT INTO media_budget VALUES(?,?,?,?)", (int(time.time())//86400, "review", 99, 999999999))
    assert client.get(path + "/download", headers=headers("review")).content == data
    with connect() as db:
        assert tuple(db.execute("SELECT archives,bytes FROM media_budget WHERE user_id='review'").fetchone()) == (99, 999999999)
    pic = client.get(path + "/previews/0", headers=headers())
    assert pic.headers["content-type"] == "image/webp"
    assert Image.open(io.BytesIO(pic.content)).size == (32, 32)
    with connect() as db:
        assert db.execute("SELECT count(*) FROM downloads").fetchone()[0] == 0
        assert media.describe(db, pack_id)["sha256"] == hashlib.sha256(data).hexdigest()
        publish_fixture(db)
    public = client.get(path + "/download", headers=headers("reader"))
    assert public.status_code == 200 and public.content == data
    with connect() as db:
        assert db.execute("SELECT user_id FROM downloads").fetchone()[0] == "reader"
        assert db.execute("SELECT count(*) FROM media_streams").fetchone()[0] == 0


@pytest.mark.parametrize("args", [{"image": b"not an image"}, {"zip_data": b""}, {"world": "unregistered"}])
def test_invalid_submission_frees_all_staging(shop, args):
    client, connect = shop
    assert submit(client, **args).status_code == 422
    assert not any(media.storage().iterdir())
    with connect() as db:
        assert db.execute("SELECT count(*) FROM media_uploads").fetchone()[0] == 0
        assert db.execute("SELECT count(*) FROM packs").fetchone()[0] == 0


@pytest.mark.parametrize("change,expected", [("revoked",401),("route_changed",403),("switch_subject",403),("hub_offline",503)])
def test_submission_rechecks_after_media_validation(shop, monkeypatch, change, expected):
    client, connect = shop
    validate_preview = media._run_worker
    principal = media.upload_user
    def after_preview(*args):
        size = validate_preview(*args)
        def changed(request):
            if change == "switch_subject":
                return {**principal(request), "id":"reader"}
            raise HTTPException(expected, "fixture authorization change")
        monkeypatch.setattr(media, "upload_user", changed)
        return size
    monkeypatch.setattr(media, "_run_worker", after_preview)
    assert submit(client).status_code == expected
    assert not any(media.storage().iterdir())
    with connect() as db:
        assert db.execute("SELECT count(*) FROM media_uploads").fetchone()[0] == 0
        assert db.execute("SELECT count(*) FROM packs").fetchone()[0] == 0


def test_concurrent_download_quota_and_reclaim(shop, monkeypatch):
    client, connect = shop
    monkeypatch.setenv("WORKSHOP_DOWNLOADS_PER_DAY", "1")
    pack_id = submit(client).json()["id"]
    with connect() as db:
        publish_fixture(db)
    path = f"/api/packs/{pack_id}/download"
    with ThreadPoolExecutor(max_workers=2) as pool:
        tasks = [pool.submit(client.get, path, headers=headers("reader")) for _ in range(2)]
        responses = [task.result() for task in tasks]
    assert sorted(r.status_code for r in responses) == [200, 429]
    assert int(next(r for r in responses if r.status_code == 429).headers["retry-after"]) > 0
    with connect() as db:
        assert db.execute("SELECT count(*) FROM downloads").fetchone()[0] == 1
        db.execute("UPDATE packs SET status='deleted'")
    media.reclaim()
    assert client.get(path, headers=headers("review")).status_code == 404
    assert not media._folder(pack_id).exists()


def test_disconnect_charges_reserved_budget_without_counting_completed_download(shop):
    import anyio
    from starlette.requests import Request

    client, connect = shop
    pack_id = submit(client).json()["id"]
    with connect() as db:
        publish_fixture(db)
    scope = {"type": "http", "method": "GET", "asgi": {"spec_version": "2.4"},
             "headers": [(b"x-test-principal", b"reader")]}
    response = media.download(Request(scope), pack_id)

    async def gone(_):
        if _["type"] == "http.response.body":
            raise OSError("client disconnected")

    async def receive():
        return {"type": "http.disconnect"}

    from starlette.requests import ClientDisconnect
    with pytest.raises((OSError, ClientDisconnect)):
        anyio.run(response, scope, receive, gone)
    with connect() as db:
        assert db.execute("SELECT count(*) FROM downloads").fetchone()[0] == 0
        assert db.execute("SELECT count(*) FROM media_streams").fetchone()[0] == 0
        assert db.execute("SELECT archives FROM media_budget WHERE user_id='reader'").fetchone()[0] == 1


def test_cover_fallback_and_required_metadata(shop):
    client, connect = shop
    def upload(names, **overrides):
        data = io.BytesIO()
        with zipfile.ZipFile(data, "w") as bundle:
            bundle.writestr("figure.json", "{}")
            for name in names:
                bundle.writestr(name, preview())
        metadata = dict(title="作品", originalAuthor="原作者", description="介绍", terms="署名",
                        redistributionConfirmed=True, termsAccepted=True, termsVersion="2026-12-05.1", worlds=["desktop-pet"])
        metadata.update(overrides)
        return client.post("/api/packs", headers=headers(), data={"metadata":json.dumps(metadata)},
                           files={"archive":("test.zip", data.getvalue(), "application/zip")})
    for overrides in ({"originalAuthor":" "}, {"description":""}, {"redistributionConfirmed":False}):
        assert upload(["logo.png"], **overrides).status_code == 422
    assert upload([]).status_code == 201
    assert upload(["a/logo.png","b/logo.png"]).status_code == 201
    created = upload(["model/logo.png"])
    assert created.status_code == 201
    pid = created.json()["id"]
    with connect() as conn:
        assert media.describe(conn,pid)["previewCount"] == 1
        assert file_labels(conn,pid) == ["figure.json","model/logo.png"]
    assert client.get(f"/api/packs/{pid}/previews/0", headers=headers()).headers["content-type"] == "image/webp"


def _post_asset(client,name,content,extra_preview=None):
    metadata=dict(title="Test",description="Visual asset",source="Original",terms="CC0",originalAuthor="Artist",
                  redistributionConfirmed=True,termsAccepted=True,termsVersion="2026-12-05.1",
                  worlds=["desktop-pet"],coverIndex=0)
    files={"archive":(name,content,"application/octet-stream")}
    if extra_preview is not None:
        files["previews"]=("cover.png",extra_preview,"image/png")
    return client.post("/api/packs",headers=headers(),data={"metadata":json.dumps(metadata)},files=files)


def _bundle(items):
    data=io.BytesIO()
    with zipfile.ZipFile(data,"w",compression=zipfile.ZIP_DEFLATED) as z:
        for name,bytes_ in items:
            z.writestr(name,bytes_)
    return data.getvalue()


def _preview_bytes(shop,pid):
    response=shop[0].get("/api/packs/"+pid+"/previews/0",headers=headers())
    assert response.status_code==200
    return response.content


def test_plain_file_is_lossless_with_distributed_digest_and_review_list(shop):
    data=b"\0binary glTF data\xff"
    result=_post_asset(shop[0],"星星.glb",data)
    assert result.status_code==201,result.text
    pid=result.json()["id"]
    assert _preview_bytes(shop,pid)==media.Path(media.__file__).with_name("no-preview.webp").read_bytes()
    response=shop[0].get(f"/api/packs/{pid}/download",headers=headers("review"))
    with zipfile.ZipFile(io.BytesIO(response.content)) as z:
        assert z.namelist()==["星星.glb"]
        assert z.read("星星.glb")==data
    with db.connect() as c:
        info=media.describe(c,pid)
        assert info["archiveName"]=="星星.glb.zip"
        assert info["archiveSize"]==len(response.content)
        assert info["sha256"]==hashlib.sha256(response.content).hexdigest()
        assert media.review_items(c,pid)[0]["id"].startswith("archive-")
        assert file_labels(c,pid)[0]=="星星.glb"


def test_cover_choice_external_root_manifest_unique_logo_or_single_raster(shop):
    client,_=shop
    def pic(side,fmt="PNG"):
        buf=io.BytesIO()
        Image.new("RGB",(side,side)).save(buf,format=fmt)
        return buf.getvalue()
    prefix="外层/pet/maid/"
    package=[
        (prefix+"figure.json",b'\xef\xbb\xbf{"thumb":"./thumbs/image.webp"}'),
        (prefix+"figure.js",b"// passive review fixture"),
        (prefix+"thumbs/image.webp",pic(6,"WEBP")),
        ("extra/logo.png",pic(8)),
    ]
    with_logo=package+[("logo.png",pic(10))]
    for name,data,image,side in [
        ("demo.zip",_bundle(with_logo),pic(12),12),
        ("demo.zip",_bundle(with_logo),None,10),
        ("pack.figure.zip",_bundle(package),None,6),
        ("demo.zip",_bundle(package[1:]),None,8),
        ("形象.jpg",pic(4,"JPEG"),None,4),
    ]:
        response=_post_asset(client,name,data,image)
        assert response.status_code==201,response.text
        with Image.open(io.BytesIO(_preview_bytes(shop,response.json()["id"]))) as raster:
            assert raster.format=="WEBP" and raster.size==(side,side)


@pytest.mark.parametrize("ref",["../outside.png","https://example.test/x.png","C:/outside.png","x.svg","missing.jpg"])
def test_bad_or_external_thumb_uses_placeholder_never_fetches_or_renders(shop,ref):
    data=_bundle([("pack/figure.json",json.dumps({"thumb":ref})),("outside.png",preview()),
                  ("pack/x.svg",b"<svg/>"),("pack/index.html",b"<p>static</p>")])
    response=_post_asset(shop[0],"art.zip",data)
    assert response.status_code==201,response.text
    assert _preview_bytes(shop,response.json()["id"])==media.Path(media.__file__).with_name("no-preview.webp").read_bytes()


@pytest.mark.parametrize("name,blob",[
    ("setup.exe",b"data"), ("icon.DLL",b"data"), ("startup.cmd",b"data"), ("pack.tar.gz",b"data"),
    ("bad.zip",b"not zip"), ("empty.json",b""), ("opaque.bin",b"PK\x03\x04sample"),
    ("../out.json",b"data"), ("CON.txt",b"data"), ("aux.xml",b"data"),
    ("model.vrm",b"MZ"+b"\0"*80), ("name.webp",b"\x7fELFsample"),
    ("opaque.zip",_bundle([("asset.bin",b"7z\xbc\xaf\x27\x1ctest")])),
    ("model.zip",_bundle([("a/b.7z",b"data")])),
    ("model.zip",_bundle([("plugin.exe",b"data")])),
    ("nested.zip",_bundle([("other.zip",_bundle([("x.txt",b"safe")]))])),
    ("escape.zip",_bundle([("../outside",b"test")])),
    ("case.zip",_bundle([("Pic.png",b"test"),("pic.png",b"test")])),
])
def test_unsafe_or_uninspectable_assets_are_rejected(shop,name,blob):
    assert _post_asset(shop[0],name,blob).status_code==422
    with db.connect() as c:
        for table in ("packs","submission_consents","media_uploads"):
            assert not c.execute(f"SELECT 1 FROM {table}").fetchone()
    assert not list(media.storage().iterdir())


def test_single_file_final_size_and_zip_expansion_are_bounded(shop,monkeypatch):
    monkeypatch.setenv("WORKSHOP_ARCHIVE_MIB","1")
    monkeypatch.setenv("WORKSHOP_UNPACKED_MIB","1")
    assert _post_asset(shop[0],"raw.bin",b"a"*(media.MIB+1)).status_code==413
    assert _post_asset(shop[0],"packed.zip",_bundle([("raw.bin",b"a"*(media.MIB+1))])).status_code==422
    assert not list(media.storage().iterdir())


def test_real_shenshen_assets_without_external_previews(shop):
    import os
    from pathlib import Path
    source=os.environ.get("WORKSHOP_TEST_SHENSHEN_ZIP")
    if not source:
        pytest.skip("Set WORKSHOP_TEST_SHENSHEN_ZIP to a local official shenshen core ZIP")
    core=Path(source)
    companion=core.with_name("library.zip")
    for p in ([core,companion] if companion.is_file() and core!=companion else [core]):
        data=p.read_bytes()
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            manifest,=[n for n in z.namelist() if n.split("/")[-1]=="figure.json"]
            root=manifest[:-len("figure.json")]
            info=json.loads(z.read(manifest))
            assert info["id"] in ("shenshen-actions","shenshen-maid-single") and info.get("thumb")
            labels=[e.filename for e in z.infolist() if not e.is_dir()]
            asset=z.getinfo(root+info["thumb"])
            with z.open(asset) as stream, Image.open(stream) as im:
                expected=im.copy()
                expected.thumbnail((1280,1280))
        response=_post_asset(shop[0],p.name,data)
        assert response.status_code==201,response.text
        pid=response.json()["id"]
        with db.connect() as c:
            stored=media.describe(c,pid)
            assert stored["archiveSize"]==len(data) and stored["sha256"]==hashlib.sha256(data).hexdigest()
            assert file_labels(c,pid)==labels
        with Image.open(io.BytesIO(_preview_bytes(shop,pid))) as raster:
            assert raster.size==expected.size and raster.format=="WEBP"


def test_egress_unlimited_ignores_previous_clock_and_preserves_accounting(shop,monkeypatch):
    monkeypatch.setenv("WORKSHOP_EGRESS_KIB_S","0")
    pid=_post_asset(shop[0],"test.txt",b"plain").json()["id"]
    with db.connect() as c:
        publish_fixture(c)
        c.execute("UPDATE media_clock SET next_send=unixepoch()+60")
    result=shop[0].get(f"/api/packs/{pid}/download",headers=headers("reader"))
    assert result.status_code==200
    with db.connect() as c:
        assert c.execute("SELECT count(*) FROM downloads").fetchone()[0]==1
        assert c.execute("SELECT bytes FROM media_budget WHERE user_id='reader'").fetchone()[0]==len(result.content)
        assert not c.execute("SELECT 1 FROM media_streams").fetchone()


def test_zip64_directory_and_expansion_are_checked_before_use(shop,monkeypatch):
    import struct
    # Create the same ZIP64 central directory as a 2 GiB upload, but tiny.
    with monkeypatch.context() as m:
        m.setattr(zipfile,"ZIP64_LIMIT",16)
        data=_bundle([("asset.bin",bytes(range(128)))])
    record=data.index(b"PK\x06\x06")
    assert _post_asset(shop[0],"model.zip",data).status_code==201
    for offset,value in ((record+40,2**38),(record+32,5000)):
        malformed=bytearray(data)
        struct.pack_into("<Q",malformed,offset,value)
        assert _post_asset(shop[0],"model.zip",bytes(malformed)).status_code==422


def test_streamed_exact_two_gib_file_over_loopback(shop,monkeypatch):
    """Optional real boundary test. Requires ~5 GiB free. Does not buffer the whole payload."""
    import os
    import socket
    import threading

    import httpx
    import uvicorn

    if os.getenv("WORKSHOP_TEST_LARGE")!="1":
        pytest.skip("Set WORKSHOP_TEST_LARGE=1 to stream an exact 2 GiB submission and download")
    monkeypatch.setenv("WORKSHOP_EGRESS_KIB_S","0")
    monkeypatch.setenv("WORKSHOP_ARCHIVE_MIB","2048")
    monkeypatch.setenv("WORKSHOP_UNPACKED_MIB","4096")
    size=2048*media.MIB
    data=json.dumps(dict(title="Large asset",description="Test",originalAuthor="Fixture",source="Original",
                         terms="CC0",termsVersion="2026-12-05.1",termsAccepted=True,redistributionConfirmed=True,
                         worlds=["figure"]))
    prefix=('--asset-test\r\nContent-Disposition: form-data; name="metadata"\r\n\r\n'+data+
            '\r\n--asset-test\r\nContent-Disposition: form-data; name="archive"; filename="asset.bin"\r\n'
            'Content-Type: application/octet-stream\r\n\r\n').encode()
    suffix=b"\r\n--asset-test--\r\n"
    def body():
        yield prefix
        chunk=bytes(media.MIB)
        for _ in range(2048):
            yield chunk
        yield suffix
    with socket.socket() as listener:
        listener.bind(("127.0.0.1",0))
        listener.listen()
        url=f"http://127.0.0.1:{listener.getsockname()[1]}/api/packs"
        srv=uvicorn.Server(uvicorn.Config(shop[0].app,log_level="warning"))
        worker=threading.Thread(target=srv.run,kwargs={"sockets":[listener]},daemon=True)
        worker.start()
        try:
            for _ in range(200):
                if srv.started: break
                time.sleep(.02)
            with httpx.Client(timeout=300,trust_env=False) as http:
                result=http.post(url,headers={**headers(),"Content-Type":"multipart/form-data; boundary=asset-test",
                                              "Content-Length":str(len(prefix)+size+len(suffix))},content=body())
                assert result.status_code==201,result.text
                pid=result.json()["id"]
                with db.connect() as c:
                    item=media.describe(c,pid)
                    assert size<item["archiveSize"]<=size+media.WRAP_OVERHEAD
                    assert file_labels(c,pid)[0]=="asset.bin"
                    publish_fixture(c)
                length=0
                digest=hashlib.sha256()
                with http.stream("GET",url+"/"+pid+"/download",headers=headers("reader")) as response:
                    assert response.status_code==200
                    for chunk in response.iter_bytes(media.MIB):
                        length+=len(chunk)
                        digest.update(chunk)
                assert length==item["archiveSize"] and digest.hexdigest()==item["sha256"]
            print("Large upload bytes:",size,"distributed:",length,"sha256:",digest.hexdigest())
        finally:
            srv.should_exit=True
            worker.join(10)
            # Do not leave a multi-gigabyte fixture in pytest's retained temp directories.
            with db.connect() as c:
                c.execute("UPDATE packs SET status='deleted'")
            media.reclaim()

def file_labels(c,pid):
    return [v["label"].removesuffix(" （脚本或活动内容）") for v in media.review_items(c,pid)
            if v["id"].startswith("file-")]


def publish_fixture(c):
    # Media-only fixtures seed matching publication votes. Real approval is
    # exercised through the HTTP API in test_reviewer.
    from server import attestation
    c.execute("INSERT OR IGNORE INTO users VALUES('second','second','human','admin')")
    for pid, in c.execute("SELECT id FROM packs WHERE status='pending'").fetchall():
        proof=attestation.require(c,pid)
        for subject in ["review","second"][:proof["required"]]:
            c.execute("INSERT INTO review_votes(pack_id,subject,binding) VALUES(?,?,?)",
                      (pid,subject,proof["binding"]))
        c.execute("UPDATE packs SET status='approved' WHERE id=?",(pid,))
