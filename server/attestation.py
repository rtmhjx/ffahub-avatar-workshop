"""Bind immutable scanner evidence and independent publication votes to stored bytes."""
import hashlib
import json
import os
import re
import stat

from fastapi import HTTPException

from . import db
from .malware import SCAN_VERSION


def init_db(c):
    c.execute("""CREATE TABLE IF NOT EXISTS pack_scans(
        pack_id TEXT PRIMARY KEY REFERENCES packs(id), report TEXT NOT NULL,
        binding TEXT NOT NULL, scanned_at INTEGER NOT NULL DEFAULT (unixepoch()))""")
    c.execute("""CREATE TABLE IF NOT EXISTS review_votes(
        pack_id TEXT NOT NULL REFERENCES packs(id), subject TEXT NOT NULL REFERENCES users(id),
        binding TEXT NOT NULL, voted_at INTEGER NOT NULL DEFAULT (unixepoch()),
        valid INTEGER NOT NULL DEFAULT 1, PRIMARY KEY(pack_id,subject,binding))""")
    # Re-granting a revoked role must not revive votes on unpublished works.
    # A published decision remains a historical record even after staff turnover.
    c.execute("""CREATE TRIGGER IF NOT EXISTS expire_review_votes AFTER UPDATE OF role ON users
        WHEN NEW.role='member' BEGIN UPDATE review_votes SET valid=0 WHERE subject=NEW.id
        AND pack_id IN (SELECT id FROM packs WHERE status='pending'); END""")
    c.execute("""CREATE TRIGGER IF NOT EXISTS expire_reviewer_votes AFTER DELETE ON reviewer_grants
        WHEN (SELECT role FROM users WHERE id=OLD.user_id)!='admin'
        BEGIN UPDATE review_votes SET valid=0 WHERE subject=OLD.user_id
        AND pack_id IN (SELECT id FROM packs WHERE status='pending'); END""")


def invalid():
    return HTTPException(409, "文件、扫描记录或审核凭据不完整或已变更。已停止分发，请退回并重新送审。")


def _metadata(c, pid):
    row = c.execute("""SELECT p.id,p.title,p.description,p.author_id,p.original_author,p.source,p.terms,
        m.archive_name,m.archive_bytes,m.sha256,m.cover_index,m.preview_sizes,
        s.version AS terms_version,s.sha256 AS terms_hash,s.accepted_at
        FROM packs p JOIN media m ON m.pack_id=p.id
        JOIN submission_consents s ON s.pack_id=p.id AND s.subject=p.author_id
        WHERE p.id=?""", (pid,)).fetchone()
    if not row:
        raise invalid()
    return {**dict(row),
            "tags": sorted(r[0] for r in c.execute("SELECT tag FROM pack_tags WHERE pack_id=?", (pid,))),
            "worlds": sorted(r[0] for r in c.execute("SELECT world_id FROM pack_worlds WHERE pack_id=?", (pid,)))}


def record(c, pack_id, sha256, preview_hashes, review_items, scan):
    meta = _metadata(c, pack_id)
    if (meta["sha256"] != sha256 or
        len(preview_hashes) != len(json.loads(meta["preview_sizes"])) or
        not all(re.fullmatch("[0-9a-f]{64}", h) for h in [sha256,*preview_hashes])):
        raise invalid()
    items = [dict(v) for v in review_items]
    files = [v for v in items if v["id"].startswith("file-")]
    av=scan.get("antivirus",{})
    if av.get("sha256") != sha256 or av.get("signatures",0)<1000000 or not av.get("engine","").startswith("ClamAV "):
        raise invalid()
    items[0]["label"] += f" · {av['engine']} 病毒库 {av['main']}/{av['daily']} · 本地规则 {SCAN_VERSION}"
    active = scan["activeFiles"]
    if (not items or items[0]["id"]!="archive" or scan["version"] != SCAN_VERSION or
        scan["files"] != len(files) or scan["activeCount"] != len(set(active)) or
        scan["level"] != ("active" if active else "standard") or
        any(i < 0 or i >= len(files) for i in active)):
        raise invalid()
    for i in active:
        files[i]["label"] += " （脚本或活动内容）"
    if active:
        items.insert(1, {"id":"active", "label":"含活动内容，须两名非投稿者独立复核。已静态核查全部入口、脚本和申请权限，未执行代码。"})
    # Keep large archives compatible with older World clients and their
    # grouped file-N list. One explicit check covers all reported manifests.
    if scan["figures"]:
        manifests = []
        for fig in scan["figures"]:
            manifests.append(f'{fig["path"]} · 入口 {fig["entry"] or "未声明"} · '
                             f'申请权限 {"、".join(fig["needs"]) or "未声明"}' +
                             (" （信息截断，请核对原文件）" if fig["truncated"] else ""))
        items.append({"id":"manifests","label":"核对形象清单及依赖：" + " / ".join(manifests)})
    if scan["findings"] or scan["omitted"]:
        notes = [f'{v["path"]} · {v["message"]}' for v in scan["findings"][:8]]
        if scan["omitted"] or len(scan["findings"]) > 8:
            notes.append("扫描提示未全部列出，请核对全部原文件")
        items.append({"id":"findings","label":"静态扫描提示：" + " / ".join(notes)})
    report = json.dumps(dict(sha256=sha256,previewHashes=preview_hashes,reviewItems=items,
                             scan=scan,metadata=meta),sort_keys=True,ensure_ascii=False,separators=(",",":"))
    binding = hashlib.sha256(report.encode("utf-8")).hexdigest()
    c.execute("INSERT INTO pack_scans(pack_id,report,binding) VALUES(?,?,?)", (pack_id,report,binding))


def votes(c, pid, evidence, *, pending):
    rows = c.execute("""SELECT subject FROM review_votes
        WHERE pack_id=? AND binding=? AND valid=1""", (pid,evidence["binding"]))
    author = evidence["metadata"]["author_id"]
    return {subject for (subject,) in rows
            if (evidence["required"]==1 or subject!=author)
            and (not pending or db.current_role(c,subject) in ("reviewer","admin"))}


def require(c, pack_id):
    row = c.execute("""SELECT s.report,s.binding,p.status FROM pack_scans s
        JOIN packs p ON p.id=s.pack_id WHERE s.pack_id=?""", (pack_id,)).fetchone()
    if not row or hashlib.sha256(row["report"].encode("utf-8")).hexdigest()!=row["binding"]:
        raise invalid()
    evidence = json.loads(row["report"])
    if evidence["metadata"] != _metadata(c,pack_id) or evidence["scan"]["version"] != SCAN_VERSION:
        raise invalid()
    evidence["required"] = 2 if evidence["scan"]["level"]=="active" else 1
    evidence["binding"] = row["binding"]
    # Returned in the existing checklist so old clients also sign this report.
    evidence["reviewItems"][0]["id"] = "archive-" + row["binding"]
    if row["status"]=="approved" and len(votes(c,pack_id,evidence,pending=False)) < evidence["required"]:
        raise invalid()
    return evidence


def _stamp(st):
    return (st.st_dev,st.st_ino,st.st_size,st.st_mtime_ns,st.st_ctime_ns)


def verify_file(fp, expected_sha256):
    """Hash the actual open descriptor in bounded chunks; leave it ready for streaming."""
    before = os.fstat(fp.fileno())
    if not stat.S_ISREG(before.st_mode):
        raise invalid()
    fp.seek(0)
    digest = hashlib.sha256()
    for chunk in iter(lambda:fp.read(1024*1024), b""):
        digest.update(chunk)
    if digest.hexdigest()!=expected_sha256 or _stamp(os.fstat(fp.fileno()))!=_stamp(before):
        raise invalid()
    fp.seek(0)
    return _stamp(before)


def verify_media(pid, evidence):
    from .media import _folder
    folder = _folder(pid)
    meta = evidence["metadata"]
    files = [(folder/"archive.zip",meta["archive_bytes"],evidence["sha256"])]
    files.extend((folder/f"preview-{i}.webp",size,evidence["previewHashes"][i])
                 for i,size in enumerate(json.loads(meta["preview_sizes"])))
    checked = {}
    try:
        for path,size,digest in files:
            st=path.lstat()
            if not stat.S_ISREG(st.st_mode) or st.st_size!=size:
                raise invalid()
            with path.open("rb") as fp:
                checked[path]=verify_file(fp,digest)
    except OSError:
        raise invalid() from None
    return checked


def confirm_files(checked):
    try:
        if any(_stamp(path.lstat())!=stamp for path,stamp in checked.items()):
            raise invalid()
    except OSError:
        raise invalid() from None
