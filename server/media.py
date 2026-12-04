"""Private upload storage, review access and bounded, authenticated media delivery."""

import hashlib
import json
import os
import re
import shutil
import stat
import time
import tempfile
import uuid
import zipfile
from pathlib import Path
from urllib.parse import quote

import anyio
from fastapi import APIRouter, HTTPException, Request
from starlette.datastructures import UploadFile
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.formparsers import MultiPartException
from starlette.responses import StreamingResponse

from . import db, terms
from .db import config_dir, connect, current_user, upload_user

router = APIRouter()
MIB = 1024 * 1024
CHUNK = 64 * 1024
WRAP_OVERHEAD = 2048  # up to two UTF-8 file names and ZIP64 headers
PREVIEW_LIMIT = 5 * MIB


def limit(name, default):
    value = int(os.getenv("WORKSHOP_" + name, default))
    if name == "EGRESS_KIB_S" and value == 0:
        return 0
    if value < 1:
        raise RuntimeError(f"WORKSHOP_{name} must be positive")
    return value


def archive_limit():
    return min(limit("ARCHIVE_MIB", 2048), 2048) * MIB


def storage():
    return Path(config_dir()) / "private-media"


def init_db(conn):
    conn.executescript("""
        CREATE TABLE IF NOT EXISTS media (
            pack_id TEXT PRIMARY KEY REFERENCES packs(id),
            archive_name TEXT NOT NULL, archive_bytes INTEGER NOT NULL,
            sha256 TEXT NOT NULL, cover_index INTEGER NOT NULL,
            preview_sizes TEXT NOT NULL, stored_bytes INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS media_uploads (
            id TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS media_pending_keys (
            user_id TEXT NOT NULL, key_hash TEXT NOT NULL,
            upload_id TEXT NOT NULL UNIQUE REFERENCES media_uploads(id) ON DELETE CASCADE,
            PRIMARY KEY(user_id,key_hash)
        );
        CREATE TABLE IF NOT EXISTS media_submission_keys (
            user_id TEXT NOT NULL, key_hash TEXT NOT NULL,
            pack_id TEXT NOT NULL UNIQUE REFERENCES packs(id),
            PRIMARY KEY(user_id,key_hash)
        );
        CREATE TABLE IF NOT EXISTS media_clock (id INTEGER PRIMARY KEY, next_send REAL NOT NULL);
        INSERT OR IGNORE INTO media_clock VALUES(1,0);
        CREATE TABLE IF NOT EXISTS media_streams (
            id TEXT PRIMARY KEY, pack_id TEXT NOT NULL, user_id TEXT NOT NULL,
            expires INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS media_budget (
            day INTEGER NOT NULL, user_id TEXT NOT NULL,
            archives INTEGER NOT NULL, bytes INTEGER NOT NULL,
            PRIMARY KEY(day,user_id)
        );
    """)


def describe(conn, pack_id):
    row = conn.execute("SELECT * FROM media WHERE pack_id=?", (pack_id,)).fetchone()
    if not row:
        return {}
    return dict(archiveName=row["archive_name"], archiveSize=row["archive_bytes"],
                sha256=row["sha256"], coverIndex=row["cover_index"],
                previewCount=len(json.loads(row["preview_sizes"])))


def review_items(conn, pack_id):
    from . import attestation
    return attestation.require(conn,pack_id)["reviewItems"]


def _folder(pack_id):
    # Directory names originate here, never from form data, a URL or an author's filename.
    if not re.fullmatch(r"[0-9a-f]{32}", pack_id):
        raise ValueError("Invalid media directory id")
    return storage() / pack_id


def _remove(pack_id):
    try:
        shutil.rmtree(_folder(pack_id))
    except FileNotFoundError:
        pass


def reclaim():
    now = int(time.time())
    with connect() as conn:
        conn.execute("BEGIN IMMEDIATE")
        conn.execute("DELETE FROM media_streams WHERE expires<=?", (now,))
        for row in conn.execute("SELECT id FROM media_uploads WHERE expires<=?", (now,)).fetchall():
            try:
                _remove(row[0])
            except OSError:
                continue
            conn.execute("DELETE FROM media_uploads WHERE id=?", (row[0],))
        rows = conn.execute("""SELECT p.id FROM packs p JOIN media m ON m.pack_id=p.id
            WHERE p.status IN ('rejected','deleted') AND m.stored_bytes>0
            AND NOT EXISTS(SELECT 1 FROM media_streams s WHERE s.pack_id=p.id) LIMIT 16""").fetchall()
        for row in rows:
            try:
                _remove(row[0])
            except OSError:
                continue
            conn.execute("UPDATE media SET stored_bytes=0 WHERE pack_id=?", (row[0],))
        conn.execute("DELETE FROM media_budget WHERE day<?", (now // 86400 - 1,))


def _busy(message, wait=30):
    return HTTPException(429, message, headers={"Retry-After": str(wait)})


def _reserve_upload(user_id, pack_id, key_hash=None):
    storage().mkdir(parents=True, exist_ok=True)
    reclaim()
    now = int(time.time())
    max_stored = archive_limit() + WRAP_OVERHEAD + 9 * PREVIEW_LIMIT
    with connect() as conn:
        conn.execute("BEGIN IMMEDIATE")
        if key_hash:
            replay = conn.execute("""SELECT p.id,p.status FROM media_submission_keys k JOIN packs p ON p.id=k.pack_id
                WHERE k.user_id=? AND k.key_hash=?""", (user_id,key_hash)).fetchone()
            if replay:
                return dict(replay)
            if conn.execute("SELECT 1 FROM media_pending_keys WHERE user_id=? AND key_hash=?", (user_id,key_hash)).fetchone():
                raise HTTPException(409, "相同投稿正在处理中，请稍后用原键重试", headers={"Retry-After":"2"})
        count, mine = conn.execute("SELECT count(*),count(CASE WHEN user_id=? THEN 1 END) FROM media_uploads",
                                   (user_id,)).fetchone()
        if mine or count >= limit("UPLOAD_SLOTS", 1):
            raise _busy("已有上传正在进行，请稍后重试")
        recent = conn.execute("SELECT count(*) FROM packs WHERE author_id=? AND created_at>=?",
                              (user_id, now - 86400)).fetchone()[0]
        if recent >= limit("UPLOADS_PER_DAY", 10):
            raise _busy("已达到过去 24 小时的投稿限额", 3600)
        stored = conn.execute("SELECT coalesce(sum(stored_bytes),0) FROM media").fetchone()[0]
        if stored + (count + 1) * max_stored > limit("STORAGE_MIB", 16384) * MIB:
            raise HTTPException(507, "工坊媒体空间不足")
        # Starlette spools large multipart files to TMPDIR before creating the final ZIP.
        # Reserve both copies on a shared volume, or each independently on split volumes.
        tmp = Path(tempfile.gettempdir())
        copies = (count+1) * (max_stored+MIB)
        reserve = limit("DISK_RESERVE_MIB",512)*MIB
        shared = tmp.stat().st_dev == storage().stat().st_dev
        if (shutil.disk_usage(storage()).free < copies*(2 if shared else 1)+reserve
            or not shared and shutil.disk_usage(tmp).free < copies+reserve):
            raise HTTPException(507, "文件暂存或工坊磁盘空间不足")
        conn.execute("INSERT INTO media_uploads VALUES(?,?,?)", (pack_id, user_id, now + limit("UPLOAD_TIMEOUT_S",21600) + 2100))
        if key_hash:
            conn.execute("INSERT INTO media_pending_keys VALUES(?,?,?)", (user_id,key_hash,pack_id))


def _bad(message):
    return HTTPException(422, message)


def _metadata(raw):
    if not isinstance(raw, str) or len(raw) > 20_000:
        raise _bad("需要 metadata JSON")
    def unique_keys(pairs):
        obj = {}
        for key, value in pairs:
            if key in obj:
                raise ValueError("Duplicate metadata field")
            obj[key] = value
        return obj

    try:
        data = json.loads(raw, object_pairs_hook=unique_keys)
    except (ValueError, RecursionError):
        raise _bad("metadata JSON 无效") from None
    if not isinstance(data, dict):
        raise _bad("metadata 应为对象")
    clean = {"consent": terms.validate(data)}
    for key, max_length in dict(title=120, description=4000, originalAuthor=200, source=2000, terms=4000).items():
        value = data.get(key, "")
        if not isinstance(value, str) or len(value.strip()) > max_length or (key != "source" and not value.strip()):
            raise _bad(f"请检查字段 {key}，长度上限为 {max_length}")
        clean[key] = value.strip()
    for key, max_items, max_length in [("worlds", 16, 160), ("tags", 20, 48)]:
        values = data.get(key, [])
        if not isinstance(values, list) or len(values) > max_items or (key == "worlds" and not values):
            raise _bad(f"请检查 {key} 列表")
        if any(not isinstance(v, str) or not 1 <= len(v.strip()) <= max_length for v in values):
            raise _bad(f"{key} 中包含无效条目")
        clean[key] = []
        seen = set()
        for value in values:
            value = value.strip()
            identity = value.casefold() if key == "tags" else value
            if identity not in seen:
                clean[key].append(value)
                seen.add(identity)
    if data.get("redistributionConfirmed") is not True:
        raise _bad("请确认拥有素材的再分发权")
    clean["coverIndex"] = data.get("coverIndex", 0)
    return clean


def _save_archive(upload, folder):
    name = upload.filename or ""
    if not name or len(name)>180 or "/" in name or "\\" in name or "\x7f" in name:
        raise _bad("请使用安全的文件名，不要包含路径")
    member = zipfile.ZipInfo(name)
    if name.endswith((" ", ".")) or re.search(r'[\x00-\x1f<>:"|?*]',name):
        raise _bad("文件名含有不安全的字符")
    path = folder / "archive.zip"
    size = 0
    digest = hashlib.sha256()
    cap = archive_limit()
    if upload.size is not None and upload.size > cap:
        raise HTTPException(413, "文件超过 2 GiB 或站点配置上限")
    if name.lower().endswith(".zip"):
        with path.open("xb") as out:
            while chunk := upload.file.read(CHUNK):
                size += len(chunk)
                if size > cap:
                    raise HTTPException(413, "ZIP 超过大小限制")
                out.write(chunk)
                digest.update(chunk)
    else:
        # Wrap a single file without executing or transforming its bytes. Bound both
        # the input and the distributed ZIP, and hash the finalized directory too.
        member.external_attr = (stat.S_IFREG | 0o644) << 16
        first = upload.file.read(CHUNK)
        if not first:
            raise _bad("上传文件为空")
        with zipfile.ZipFile(path,"x",compression=zipfile.ZIP_STORED) as bundle:
            with bundle.open(member,"w",force_zip64=upload.size is None or upload.size>=zipfile.ZIP64_LIMIT) as dest:
                chunk = first
                while chunk:
                    size += len(chunk)
                    if size > cap:
                        raise HTTPException(413,"文件超过大小限制")
                    dest.write(chunk)
                    chunk = upload.file.read(CHUNK)
        size = path.stat().st_size
        if size > cap+WRAP_OVERHEAD:
            raise HTTPException(413,"文件归档后超过大小限制")
        name += ".zip"
        with path.open("rb") as result:
            while chunk := result.read(CHUNK):
                digest.update(chunk)
    return name, size, digest.hexdigest()


def _open_verified(path,size,expected):
    """Verify an opened regular file and keep that descriptor through the final byte."""
    from . import attestation
    flags=os.O_RDONLY | getattr(os,"O_NOFOLLOW",0) | getattr(os,"O_NONBLOCK",0) | getattr(os,"O_BINARY",0)
    try:
        fp=os.fdopen(os.open(path,flags),"rb")
    except OSError:
        raise HTTPException(409,"文件缺失或已替换，请重新扫描") from None
    try:
        statinfo=os.fstat(fp.fileno())
        if not stat.S_ISREG(statinfo.st_mode) or statinfo.st_size!=size:
            raise HTTPException(409,"文件与扫描记录不匹配")
        fp.verified_stamp=attestation._stamp(statinfo)
        if attestation.verify_file(fp,expected)!=fp.verified_stamp:
            raise attestation.invalid()
        return fp
    except BaseException:
        fp.close()
        raise


def _run_worker(folder):
    from . import sandbox
    return sandbox.run(folder)


def _scan_upload(folder,name,size,digest,previews):
    # All on-disk names are server constants. The worker cannot write the archive or inputs.
    count=len(previews)
    for i,file in enumerate(previews):
        if file.size is None or not 0<file.size<=PREVIEW_LIMIT:
            raise HTTPException(413,"每张预览图最多 5 MiB")
        length=0
        with (folder / f"preview-{i}.input").open("xb") as dest:
            while part:=file.file.read(CHUNK):
                length+=len(part)
                if length>PREVIEW_LIMIT:
                    raise HTTPException(413,"每张预览图最多 5 MiB")
                dest.write(part)
    cfg=folder / "input.json"
    cfg.write_text(json.dumps({"name":name,"archiveLimit":archive_limit(),
                               "unpackedLimit":min(limit("UNPACKED_MIB",4096),4096)*MIB,
                               "previewCount":count}),encoding="utf-8")
    result=_run_worker(folder)
    if (not isinstance(result,dict) or result.get("sha256")!=digest or result.get("size")!=size
        or result.get("name")!=name or not isinstance(result.get("scan"),dict)
        or not isinstance(result.get("reviewItems"),list)):
        raise HTTPException(503,"归档与扫描结果不一致")
    sizes, hashes = result.get("previewSizes"),result.get("previewHashes")
    if (not isinstance(sizes,list) or len(sizes)!=max(1,count)
        or not isinstance(hashes,list) or len(hashes)!=len(sizes)):
        raise HTTPException(503,"扫描未生成完整预览")
    for i,length in enumerate(sizes):
        if type(length) is not int or not 0<length<=PREVIEW_LIMIT:
            raise HTTPException(503,"扫描预览尺寸不符")
        with _open_verified(folder / f"preview-{i}.webp",length,hashes[i]) as stream:
            # Check only the container header. No image decoder runs in the API.
            header=stream.read(12)
            if header[:4]!=b"RIFF" or header[8:12]!=b"WEBP":
                raise HTTPException(503,"扫描预览格式不符")
    cfg.unlink()
    for i in range(count):
        (folder / f"preview-{i}.input").unlink()
    return result


def _store_submission(pack_id, request, actor, data, archive, previews):
    cover = data["coverIndex"]
    if type(cover) is not int or not 0 <= cover < max(1, len(previews)):
        raise _bad("coverIndex 超出预览图范围")
    folder = _folder(pack_id)
    folder.mkdir()
    name, size, digest = _save_archive(archive, folder)
    result = _scan_upload(folder,name,size,digest,previews)
    sizes = result["previewSizes"]
    # The credential or primary bot installation can be revoked while a slow body is arriving.
    try:
        latest = upload_user(request)
    except HTTPException as exc:
        if exc.status_code == 401:
            raise HTTPException(401, "投稿期间授权已失效，请重新登录后提交") from exc
        raise
    if (latest["id"], latest["kind"]) != (actor["id"], actor["kind"]):
        raise HTTPException(403, "投稿期间身份已变更，请重新提交")
    with connect() as conn:
        conn.execute("BEGIN IMMEDIATE")
        for world in data["worlds"]:
            if not conn.execute("SELECT 1 FROM worlds WHERE id=?", (world,)).fetchone():
                raise _bad(f"未知 World {world}")
        conn.execute("""INSERT INTO packs(id,title,description,author_id,original_author,source,terms,status,created_at)
                    VALUES(?,?,?,?,?,?,?,'pending',?)""",
                     (pack_id, data["title"], data["description"], actor["id"], data["originalAuthor"], data["source"],
                      data["terms"], int(time.time())))
        terms.record(conn, pack_id, data["consent"])
        conn.executemany("INSERT INTO pack_tags(pack_id,tag) VALUES(?,?)", [(pack_id,t) for t in data["tags"]])
        conn.executemany("INSERT INTO pack_worlds(pack_id,world_id) VALUES(?,?)", [(pack_id,w) for w in data["worlds"]])
        conn.execute("INSERT INTO media VALUES(?,?,?,?,?,?,?)",
                     (pack_id, name, size, digest, cover, json.dumps(sizes), size + sum(sizes)))
        from . import attestation
        attestation.record(conn,pack_id,digest,result["previewHashes"],result["reviewItems"],result["scan"])
        conn.execute("""INSERT INTO media_submission_keys(user_id,key_hash,pack_id)
            SELECT user_id,key_hash,upload_id FROM media_pending_keys WHERE upload_id=?""", (pack_id,))
        conn.execute("DELETE FROM media_uploads WHERE id=?", (pack_id,))


@router.post("/api/packs", status_code=201)
async def submit(request: Request):
    actor = await anyio.to_thread.run_sync(upload_user, request)
    if request.headers.get("content-type", "").partition(";")[0].strip().lower() != "multipart/form-data":
        raise HTTPException(415, "请使用 multipart/form-data 上传")
    cap = archive_limit() + 9*PREVIEW_LIMIT + MIB
    length = request.headers.get("content-length")
    if length is not None and (not re.fullmatch(r"[0-9]{1,18}", length) or int(length) > cap):
        raise HTTPException(413, "上传请求超过限制")
    pack_id = uuid.uuid4().hex
    key = request.headers.get("idempotency-key")
    if key is not None and not re.fullmatch(r"[A-Za-z0-9._:-]{1,128}", key):
        raise _bad("Idempotency-Key 需要 1 至 128 个字母、数字或 ._:-")
    replay = await anyio.to_thread.run_sync(_reserve_upload, actor["id"], pack_id,
                                            hashlib.sha256(key.encode("ascii")).hexdigest() if key else None)
    if replay:
        from starlette.responses import JSONResponse
        return JSONResponse(replay, headers={"Idempotency-Replayed":"true"})
    received = 0

    async def bounded_receive():
        nonlocal received
        message = await request.receive()
        received += len(message.get("body", b""))
        if received > cap:
            # Starlette closes any multipart spool it created on MultiPartException.
            raise MultiPartException("上传请求超过限制")
        return message

    committed = False
    try:
        bounded = Request(request.scope, receive=bounded_receive)
        with anyio.fail_after(limit("UPLOAD_TIMEOUT_S",21600)):
            async with bounded.form(max_files=10, max_fields=1, max_part_size=64*1024) as fields:
                archive = fields.get("archive")
                previews = fields.getlist("previews")
                if (set(fields.keys()) - {"archive", "previews", "metadata"} or len(fields.getlist("metadata")) != 1 or
                        len(fields.getlist("archive")) != 1 or not isinstance(archive, UploadFile) or
                        len(previews) > 9 or not all(isinstance(p, UploadFile) for p in previews)):
                    raise _bad("请提供 metadata、一个 archive 及最多 9 张 previews")
                await anyio.to_thread.run_sync(_store_submission, pack_id, request, actor, _metadata(fields["metadata"]), archive, previews)
                committed = True
    except TimeoutError:
        raise HTTPException(408, "上传超时") from None
    except StarletteHTTPException:
        if received > cap:
            raise HTTPException(413, "上传请求超过限制") from None
        raise
    finally:
        if not committed:
            with connect() as conn:
                conn.execute("BEGIN IMMEDIATE")
                if not conn.execute("SELECT 1 FROM media WHERE pack_id=?", (pack_id,)).fetchone():
                    _remove(pack_id)
                    conn.execute("DELETE FROM media_uploads WHERE id=?", (pack_id,))
    return {"id": pack_id, "status": "pending"}

def _media_read(request, pack_id, index):
    actor = current_user(request)
    now = int(time.time())
    day = now // 86400
    with connect() as conn:
        conn.execute("BEGIN IMMEDIATE")
        row = conn.execute("""SELECT m.*,p.status,p.author_id FROM media m JOIN packs p
            ON p.id=m.pack_id WHERE p.id=?""", (pack_id,)).fetchone()
        role = db.current_role(conn, actor["id"])
        if not row or not row["stored_bytes"] or not db.can_read_pack(role, actor["id"], row):
            raise HTTPException(404, "文件不存在")
        staff_transfer = row["status"] != "approved" and row["author_id"] != actor["id"]
        reviewer = db.can_review(role, actor["id"], row)
        from . import attestation
        proof = attestation.require(conn,pack_id)
        is_archive = index is None
        if is_archive:
            size, filename = row["archive_bytes"], "archive.zip"
        else:
            sizes = json.loads(row["preview_sizes"])
            if not 0 <= index < len(sizes):
                raise HTTPException(404, "预览图不存在")
            size, filename = sizes[index], f"preview-{index}.webp"
        path = _folder(pack_id) / filename
        if not path.is_file():
            raise HTTPException(503, "媒体文件暂不可用")
        conn.execute("DELETE FROM media_streams WHERE expires<=?", (now,))
        streams = conn.execute("SELECT count(*) FROM media_streams").fetchone()[0]
        if streams >= limit("STREAM_SLOTS", 16):
            raise _busy("下载通道繁忙", 2)
        if not reviewer:
            total_bytes = conn.execute("SELECT coalesce(sum(bytes),0) FROM media_budget WHERE day=?", (day,)).fetchone()[0]
            usage = conn.execute("SELECT archives, bytes FROM media_budget WHERE day=? AND user_id=?",
                                 (day, actor["id"])).fetchone() or (0, 0)
            if (is_archive and usage[0] >= limit("DOWNLOADS_PER_DAY", 8)
                    or usage[1] + size > limit("USER_DAILY_MIB", 4096)*MIB
                    or total_bytes + size > limit("SITE_DAILY_MIB", 16384)*MIB):
                raise _busy("今日 UTC 下载配额已用完", (day + 1)*86400 - now)
            conn.execute("""INSERT INTO media_budget(day,user_id,archives,bytes) VALUES(?,?,?,?)
                ON CONFLICT(day,user_id) DO UPDATE SET archives=archives+excluded.archives,bytes=bytes+excluded.bytes""",
                         (day, actor["id"], int(is_archive), size))
        stream_id = uuid.uuid4().hex
        conn.execute("INSERT INTO media_streams VALUES(?,?,?,?)", (stream_id, pack_id, actor["id"], now + 300))
    headers = {"Content-Length": str(size), "Cache-Control": "private, no-store",
               "X-Content-Type-Options": "nosniff", "Vary": "Cookie, Authorization"}
    if is_archive:
        headers["Content-Disposition"] = "attachment; filename=avatar.zip; filename*=UTF-8''" + quote(row["archive_name"], safe="")
        headers["X-Archive-SHA256"] = row["sha256"]
    # Verification may involve 2 GiB. Hold a stream slot, not a SQLite write lock.
    stream = None
    try:
        expected = proof["sha256"] if is_archive else proof["previewHashes"][index]
        stream = _open_verified(path,size,expected)
        with connect() as conn:
            latest=conn.execute("SELECT status,author_id FROM packs WHERE id=?", (pack_id,)).fetchone()
            if (not latest or latest["status"]!=row["status"] or
                not db.can_read_pack(db.current_role(conn,actor["id"]),actor["id"],latest) or
                not conn.execute("SELECT 1 FROM media_streams WHERE id=?",(stream_id,)).fetchone()):
                raise HTTPException(404,"文件访问权已失效")
            if attestation.require(conn,pack_id)["binding"] != proof["binding"]:
                raise HTTPException(409,"扫描记录已改变，请重试")
        return _download_response(stream, headers, stream_id, is_archive and row["status"] == "approved",
                                  "application/zip" if is_archive else "image/webp", staff_transfer)
    except BaseException:
        if stream:
            stream.close()
        _close_stream(stream_id,False)
        raise


def _schedule_chunk(stream_id, size):
    # A shared transmit clock paces every worker against the same site bandwidth budget.
    with connect() as conn:
        conn.execute("BEGIN IMMEDIATE")
        now = time.time()
        cursor = conn.execute("UPDATE media_streams SET expires=? WHERE id=?",
                              (int(now) + 300, stream_id))
        if not cursor.rowcount:
            raise RuntimeError("Media stream expired")
        if not limit("EGRESS_KIB_S",512):
            return 0
        next_send = conn.execute("SELECT next_send FROM media_clock WHERE id=1").fetchone()[0]
        start = max(now, next_send)
        conn.execute("UPDATE media_clock SET next_send=? WHERE id=1",
                     (start + size / (1024*limit("EGRESS_KIB_S", 512)),))
        return max(0, start - now)


def _close_stream(stream_id, record):
    with connect() as conn:
        conn.execute("BEGIN IMMEDIATE")
        if record:
            conn.execute("""INSERT INTO downloads(pack_id,user_id,created_at)
                SELECT s.pack_id,s.user_id,? FROM media_streams s JOIN packs p ON p.id=s.pack_id
                WHERE s.id=? AND p.status='approved'""", (int(time.time()), stream_id))
        conn.execute("DELETE FROM media_streams WHERE id=?", (stream_id,))


def _check_staff_transfer(stream_id):
    # Check after the bandwidth wait, so revoked staff cannot keep streaming a private file.
    with connect() as conn:
        row = conn.execute("""SELECT p.status,p.author_id,s.user_id FROM media_streams s
            JOIN packs p ON p.id=s.pack_id WHERE s.id=?""", (stream_id,)).fetchone()
        if not row or not db.can_read_pack(db.current_role(conn, row["user_id"]), row["user_id"], row):
            raise RuntimeError("Private review transfer no longer authorized")


def _download_response(stream, headers, stream_id, count_download, media_type, staff_transfer=False):
    sent = False
    speed = limit("EGRESS_KIB_S", 512)
    chunk_size = min(CHUNK, speed*1024) if speed else MIB

    async def chunks():
        nonlocal sent
        renew = 0
        async with anyio.wrap_file(stream) as file:
            while buf := await file.read(chunk_size):
                if speed or time.monotonic() >= renew:
                    delay = await anyio.to_thread.run_sync(_schedule_chunk, stream_id, len(buf))
                    if delay:
                        await anyio.sleep(delay)
                    renew = time.monotonic()+60
                if staff_transfer:
                    await anyio.to_thread.run_sync(_check_staff_transfer, stream_id)
                from . import attestation
                if attestation._stamp(os.fstat(stream.fileno())) != stream.verified_stamp:
                    raise RuntimeError("Media changed after verification")
                yield buf
        sent = True

    class MeteredResponse(StreamingResponse):
        async def __call__(self, scope, receive, send):
            try:
                await super().__call__(scope, receive, send)
            finally:
                stream.close()
                with anyio.CancelScope(shield=True):
                    await anyio.to_thread.run_sync(_close_stream, stream_id, count_download and sent)

    return MeteredResponse(chunks(), headers=headers, media_type=media_type)


@router.get("/api/packs/{pack_id}/download")
def download(request: Request, pack_id: str):
    return _media_read(request, pack_id, None)


@router.get("/api/packs/{pack_id}/previews/{index}")
def preview(request: Request, pack_id: str, index: int):
    return _media_read(request, pack_id, index)

