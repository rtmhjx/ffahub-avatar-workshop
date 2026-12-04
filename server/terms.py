"""Versioned submission terms. Public text and the receipt always use the same bytes."""
from dataclasses import dataclass
from functools import lru_cache
from hashlib import sha256
from pathlib import Path

from fastapi import HTTPException

VERSION = "2026-12-05.1"


@dataclass(frozen=True)
class Document:
    version: str
    sha256: str
    text: str


@lru_cache(maxsize=1)
def document():
    raw = Path(__file__).with_name("workshop-terms.txt").read_bytes()
    text = raw.decode("utf-8")
    if not text.strip() or text.startswith("\ufeff") or "\r" in text:
        raise RuntimeError("Workshop terms must be nonempty UTF-8 with LF line endings")
    return Document(VERSION, sha256(raw).hexdigest(), text)


def init_db(conn):
    # A version is immutable. Keep the full original once, even after a later update.
    doc = document()
    conn.execute("""CREATE TABLE IF NOT EXISTS workshop_terms(
        version TEXT PRIMARY KEY, sha256 TEXT NOT NULL, text TEXT NOT NULL, UNIQUE(version,sha256))""")
    conn.execute("""CREATE TABLE IF NOT EXISTS submission_consents(
        pack_id TEXT PRIMARY KEY REFERENCES packs(id), subject TEXT NOT NULL REFERENCES users(id),
        accepted_at INTEGER NOT NULL, version TEXT NOT NULL, sha256 TEXT NOT NULL,
        FOREIGN KEY(version,sha256) REFERENCES workshop_terms(version,sha256))""")
    conn.execute("INSERT OR IGNORE INTO workshop_terms(version,sha256,text) VALUES(?,?,?)",
                 (doc.version,doc.sha256,doc.text))
    existing = conn.execute("SELECT sha256,text FROM workshop_terms WHERE version=?", (doc.version,)).fetchone()
    if tuple(existing) != (doc.sha256,doc.text):
        raise RuntimeError("Workshop terms changed without a new version")
    # No backfill. A pre-existing submission is not evidence of acceptance.


def validate(metadata):
    doc = document()
    if metadata.get("termsAccepted") is not True:
        raise HTTPException(422, "请先阅读并明确同意工坊投稿协议")
    if metadata.get("termsVersion") != doc.version or metadata.get("termsSha256",doc.sha256) != doc.sha256:
        raise HTTPException(422, "投稿协议版本或内容不符，请重新阅读并同意当前版本")
    return doc.version, doc.sha256


def record(conn, pack_id, consent):
    doc = document()
    if consent != (doc.version,doc.sha256):
        raise HTTPException(422, "投稿协议已更新，请重新阅读并同意")
    # This runs inside the pack transaction. Never use a client-supplied subject or timestamp.
    conn.execute("""INSERT INTO submission_consents(pack_id,subject,accepted_at,version,sha256)
                    SELECT id,author_id,created_at,?,? FROM packs WHERE id=?""",
                 (*consent,pack_id))
