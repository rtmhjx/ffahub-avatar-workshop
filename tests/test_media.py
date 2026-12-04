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
        return {"id": who, "kind": "bot", "role": "admin" if who == "review" else "member"}

    monkeypatch.setenv("WORKSHOP_DATA_DIR", str(tmp_path))
    monkeypatch.setattr(media, "current_user", principal)
    monkeypatch.setattr(media, "upload_user", principal)
    monkeypatch.setenv("WORKSHOP_EGRESS_KIB_S", "4096")
    db.initialize()
    with db.connect() as conn:
        conn.executemany("INSERT INTO users VALUES(?,?,?,?)",
                         [("review","R","bot","admin"),("artist","A","bot","member"),("reader","B","bot","member")])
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
    save = media._save_preview
    def paused(*args):
        entered.set()
        assert release.wait(timeout=8)
        return save(*args)
    monkeypatch.setattr(media, "_save_preview", paused)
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
        db.execute("UPDATE packs SET status='approved'")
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
    validate_preview = media._save_preview
    principal = media.upload_user
    def after_preview(*args):
        size = validate_preview(*args)
        def changed(request):
            if change == "switch_subject":
                return {**principal(request), "id":"reader"}
            raise HTTPException(expected, "fixture authorization change")
        monkeypatch.setattr(media, "upload_user", changed)
        return size
    monkeypatch.setattr(media, "_save_preview", after_preview)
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
        db.execute("UPDATE packs SET status='approved'")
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
        db.execute("UPDATE packs SET status='approved'")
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
    assert upload([]).status_code == 422
    assert upload(["a/logo.png","b/logo.png"]).status_code == 422
    created = upload(["model/logo.png"])
    assert created.status_code == 201
    pid = created.json()["id"]
    with connect() as conn:
        assert media.describe(conn,pid)["previewCount"] == 1
        assert [x["label"] for x in media.review_items(conn,pid)][-2:] == ["figure.json","model/logo.png"]
    assert client.get(f"/api/packs/{pid}/previews/0", headers=headers()).headers["content-type"] == "image/webp"
