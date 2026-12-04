import os
import sqlite3
from contextlib import contextmanager
from pathlib import Path

from fastapi import HTTPException


def config_dir():
    return Path(os.getenv("WORKSHOP_DATA_DIR", Path.home() / ".avatar-workshop"))


@contextmanager
def connect():
    directory = config_dir()
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    conn = sqlite3.connect(directory / "workshop.sqlite3", timeout=15)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys=ON")
    try:
        with conn:
            yield conn
    finally:
        conn.close()


def initialize():
    from . import media, auth, terms
    with connect() as c:
        c.execute("PRAGMA journal_mode=WAL")
        c.executescript("""
        CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL,
            role TEXT NOT NULL CHECK(role IN ('member','admin')));
        -- The 0.1 users.role constraint remains intact. Old services see reviewers as
        -- members. Any explicit role write by an old service clears the extra grant.
        CREATE TABLE IF NOT EXISTS reviewer_grants(
            user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE);
        CREATE TRIGGER IF NOT EXISTS reset_reviewer_grant AFTER UPDATE OF role ON users
            BEGIN DELETE FROM reviewer_grants WHERE user_id=NEW.id; END;
        CREATE VIEW IF NOT EXISTS workshop_users AS
            SELECT u.id,u.name,u.kind,CASE WHEN u.role='admin' THEN 'admin'
                WHEN r.user_id IS NOT NULL THEN 'reviewer' ELSE 'member' END AS role
            FROM users u LEFT JOIN reviewer_grants r ON r.user_id=u.id;
        CREATE TABLE IF NOT EXISTS worlds(id TEXT PRIMARY KEY, name TEXT NOT NULL, spec TEXT NOT NULL,
            workflow TEXT NOT NULL, owner_id TEXT REFERENCES users(id));
        CREATE TABLE IF NOT EXISTS packs(id TEXT PRIMARY KEY,title TEXT NOT NULL,description TEXT NOT NULL,
            author_id TEXT NOT NULL REFERENCES users(id),source TEXT NOT NULL,terms TEXT NOT NULL,
            status TEXT NOT NULL CHECK(status IN ('pending','approved','rejected','deleted')),
            created_at INTEGER NOT NULL,reviewed_at INTEGER,reason TEXT NOT NULL DEFAULT '');
        CREATE INDEX IF NOT EXISTS packs_status ON packs(status,created_at);
        CREATE TABLE IF NOT EXISTS pack_tags(pack_id TEXT REFERENCES packs(id),tag TEXT COLLATE NOCASE,PRIMARY KEY(pack_id,tag));
        CREATE TABLE IF NOT EXISTS pack_worlds(pack_id TEXT REFERENCES packs(id),world_id TEXT REFERENCES worlds(id),PRIMARY KEY(pack_id,world_id));
        CREATE TABLE IF NOT EXISTS downloads(pack_id TEXT REFERENCES packs(id),user_id TEXT REFERENCES users(id),created_at INTEGER NOT NULL);
        CREATE INDEX IF NOT EXISTS download_rank ON downloads(pack_id,created_at);
        CREATE TABLE IF NOT EXISTS pack_likes(pack_id TEXT REFERENCES packs(id),user_id TEXT REFERENCES users(id),created_at INTEGER NOT NULL,PRIMARY KEY(pack_id,user_id));
        CREATE TABLE IF NOT EXISTS comments(id TEXT PRIMARY KEY,pack_id TEXT REFERENCES packs(id),user_id TEXT REFERENCES users(id),
            parent_id TEXT REFERENCES comments(id),body TEXT NOT NULL,created_at INTEGER NOT NULL,deleted INTEGER NOT NULL DEFAULT 0);
        CREATE INDEX IF NOT EXISTS comments_pack ON comments(pack_id,created_at);
        CREATE TABLE IF NOT EXISTS comment_requests(user_id TEXT REFERENCES users(id),request_key TEXT,
            comment_id TEXT REFERENCES comments(id),fingerprint TEXT NOT NULL,PRIMARY KEY(user_id,request_key));
        CREATE TABLE IF NOT EXISTS comment_likes(comment_id TEXT REFERENCES comments(id),user_id TEXT REFERENCES users(id),created_at INTEGER NOT NULL,PRIMARY KEY(comment_id,user_id));
        CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY, actor TEXT NOT NULL,action TEXT NOT NULL,target TEXT NOT NULL,detail TEXT NOT NULL,
            created_at INTEGER NOT NULL DEFAULT (unixepoch()));
        """)
        c.execute("BEGIN IMMEDIATE")
        if "original_author" not in {r["name"] for r in c.execute("PRAGMA table_info(packs)")}:
            c.execute("ALTER TABLE packs ADD COLUMN original_author TEXT")
        c.executemany("INSERT OR IGNORE INTO worlds VALUES(?,?,?,?,NULL)", [
            ("desktop-pet","Coopanion 桌宠","ZIP 中应包含 figure.json，使用与宿主兼容的 manifest 2 / API 2 和完整的相对资源引用。",
             "在桌宠工作台验证尺寸、动作、透明背景和入口，打包形象目录，附实机预览、素材来源和再分发许可。"),
            ("figure","Figure 形象工作台","支持工作台导入的模型素材，如 Cubism model3.json、MOC3 和其引用的贴图。请在说明中注明所测版本。",
             "整理素材与相对路径，在 Figure 工作台选择文件夹导入并验证预览。将有权公开的素材打包为 ZIP，运行库的再分发许可须单独核对。")
        ])
        terms.init_db(c)
        auth.init_db(c)
        media.init_db(c)


def identity(request, *, for_upload=False):
    from .auth import principal
    profile = principal(request, for_upload=True) if for_upload else principal(request)
    if profile is None:
        return None
    if profile["kind"] != "bot":
        raise HTTPException(403, "本工坊仅接受 FFAHub Bot")
    with connect() as c:
        c.execute("BEGIN IMMEDIATE")
        role = "admin" if (profile["id"] == os.getenv("WORKSHOP_BOOTSTRAP_BOT_SUBJECT")
                           and not c.execute("SELECT 1 FROM users WHERE kind='bot' AND role='admin'").fetchone()) else "member"
        c.execute("""INSERT INTO users VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET
            name=excluded.name WHERE users.kind=excluded.kind AND users.name!=excluded.name
            AND (excluded.name!=excluded.id OR users.name=users.id)""",
                  (profile["id"],profile["name"],profile["kind"],role))
        user = dict(c.execute("SELECT * FROM workshop_users WHERE id=?", (profile["id"],)).fetchone())
        if user["kind"] != profile["kind"]:
            raise HTTPException(403, "FFA 主体类型不一致")
        if role == "admin" and user["role"] != "admin":
            c.execute("UPDATE users SET role='admin' WHERE id=?", (user["id"],))
            user["role"] = "admin"
        return user


def current_user(request, *, for_upload=False):
    user = identity(request, for_upload=for_upload)
    if user is None:
        raise HTTPException(401, "请通过 Cortico World 使用 FFAHub Bot 连接工坊")
    expected = request.headers.get("X-Workshop-Subject")
    if expected is not None and user["id"] != expected:
        raise HTTPException(409, "工坊账号已经切换，请刷新后重试")
    return user


def upload_user(request):
    return current_user(request, for_upload=True)


def current_role(conn, subject):
    # Read live grants. Neither browser sessions nor installation tokens embed a local role.
    row = conn.execute("SELECT role FROM workshop_users WHERE id=? AND kind='bot'", (subject,)).fetchone()
    return row[0] if row else None


def require_review_staff(conn, user):
    role = current_role(conn, user["id"])
    if role not in ("admin", "reviewer"):
        raise HTTPException(403, "需要工坊审核员或管理员权限")
    return role


def can_review(role, subject, row):
    return row["status"] == "pending" and (
        role == "admin" or (role == "reviewer" and row["author_id"] != subject)
    )


def can_read_pack(role, subject, row):
    return row["status"] == "approved" or (
        row["status"] != "deleted" and (
            row["author_id"] == subject or role == "admin" or can_review(role, subject, row)
        )
    )


def require_admin(conn, user):
    row = conn.execute("SELECT role FROM users WHERE id=? AND kind='bot'", (user["id"],)).fetchone()
    if not row or row[0] != "admin":
        raise HTTPException(403, "需要工坊管理员权限")


def admin_user(request):
    user = current_user(request)
    with connect() as c:
        require_admin(c, user)
    return user
