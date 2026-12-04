import hashlib
import json
import re
from datetime import datetime, timedelta, timezone
from typing import Annotated, Literal
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Path, Query, Request
from pydantic import BaseModel, Field

from . import db, media, attestation


router = APIRouter(prefix="/api")
Limit = Annotated[int, Query(ge=1, le=100)]
Offset = Annotated[int, Query(ge=0)]
Sort = Literal["new","likes","downloads"]
Period = Literal["all","day","week","month"]


def actor(request: Request):
    return db.current_user(request)


User = Annotated[dict, Depends(actor)]


def audit(c, user, action, target, detail=""):
    c.execute("INSERT INTO audit(actor,action,target,detail) VALUES(?,?,?,?)", (user["id"], action, target, detail))


def public_author(c, subject):
    return dict(c.execute("SELECT id,name,kind FROM users WHERE id=?", (subject,)).fetchone())


def period_start(period, now=None):
    if period == "all":
        return 0
    tz = timezone(timedelta(hours=8))
    today = (now or datetime.now(tz)).astimezone(tz).replace(hour=0,minute=0,second=0,microsecond=0)
    if period == "week":
        today -= timedelta(days=today.weekday())
    elif period == "month":
        today = today.replace(day=1)
    return int(today.timestamp())


def visible(c, pack_id, user, public_only=False):
    row = c.execute("SELECT * FROM packs WHERE id=?", (pack_id,)).fetchone()
    if row and (row["status"] == "approved" or (
        not public_only and db.can_read_pack(db.current_role(c,user["id"]),user["id"],row)
    )):
        return row
    raise HTTPException(404, "作品不存在或尚未公开")


def pack(c, row, user, score=0):
    pid = row["id"]
    counts = c.execute("""SELECT (SELECT COUNT(*) FROM downloads WHERE pack_id=?) downloads,
        (SELECT COUNT(*) FROM pack_likes WHERE pack_id=?) likes,
        EXISTS(SELECT 1 FROM pack_likes WHERE pack_id=? AND user_id=?) liked""", (pid,pid,pid,user["id"])).fetchone()
    return dict(id=pid,title=row["title"],description=row["description"],originalAuthor=row["original_author"],source=row["source"],terms=row["terms"],
        status=row["status"],createdAt=row["created_at"],reason=row["reason"],author=public_author(c,row["author_id"]),
        worlds=[dict(w) for w in c.execute("""SELECT w.id,w.name FROM worlds w JOIN pack_worlds a ON w.id=a.world_id
            WHERE a.pack_id=? ORDER BY w.id""",(pid,))],
        tags=[t[0] for t in c.execute("SELECT tag FROM pack_tags WHERE pack_id=? ORDER BY tag",(pid,))],
        likes=counts["likes"],liked=bool(counts["liked"]),downloads=counts["downloads"],score=score,**media.describe(c,pid))


def listing(c,user,where,args,limit,offset,sort="new",period="all"):
    predicate = " AND ".join(where)
    total = c.execute(f"SELECT COUNT(*) FROM packs p WHERE {predicate}",args).fetchone()[0]
    rank = "0"
    rank_args = []
    if sort != "new":
        table = "downloads" if sort == "downloads" else "pack_likes"
        rank = f"(SELECT COUNT(*) FROM {table} e WHERE e.pack_id=p.id AND e.created_at>=?)"
        rank_args = [period_start(period)]
    rows = c.execute(f"""SELECT p.*, {rank} AS score FROM packs p WHERE {predicate}
                     ORDER BY score DESC,p.created_at DESC,p.id LIMIT ? OFFSET ?""", [*rank_args,*args,limit,offset])
    return dict(total=total,items=[pack(c,r,user,r["score"]) for r in rows])


@router.get("/me")
def me(request: Request):
    return {"user":db.identity(request)}


@router.get("/me/upload-permission")
def upload_permission(request: Request):
    # Advisory only. POST /packs independently validates before receiving and committing files.
    db.upload_user(request)
    return {"allowed":True}


@router.get("/packs")
def packs(user: User, q: Annotated[str, Query(max_length=200)]="", world: str="", tag: str="", author: str="",
          sort: Sort="new", period: Period="all", limit: Limit=24, offset: Offset=0):
    where, args = ["p.status='approved'"], []
    for term in q.strip().split()[:12]:
        where.append("""(instr(lower(p.title||' '||p.description||' '||coalesce(p.original_author,'')),lower(?)) OR EXISTS
            (SELECT 1 FROM pack_tags t WHERE t.pack_id=p.id AND instr(lower(t.tag),lower(?))) OR EXISTS
            (SELECT 1 FROM users u WHERE u.id=p.author_id AND instr(lower(u.name),lower(?))))""")
        args.extend([term]*3)
    if world:
        where.append("EXISTS(SELECT 1 FROM pack_worlds w WHERE w.pack_id=p.id AND w.world_id=?)")
        args.append(world)
    if tag:
        where.append("EXISTS(SELECT 1 FROM pack_tags t WHERE t.pack_id=p.id AND t.tag=?)")
        args.append(tag)
    if author:
        where.append("p.author_id=?")
        args.append(author)
    with db.connect() as c:
        return listing(c,user,where,args,limit,offset,sort,period)


@router.get("/mine")
def mine(user: User, limit: Limit=24, offset: Offset=0):
    with db.connect() as c:
        return listing(c,user,["p.author_id=?"],[user["id"]],limit,offset)


@router.get("/admin/queue")
def queue(user: User, limit: Limit=24, offset: Offset=0):
    with db.connect() as c:
        role = db.require_review_staff(c,user)
        if role == "reviewer":
            return listing(c,user,["p.status='pending'","p.author_id!=?"],[user["id"]],limit,offset)
        return listing(c,user,["p.status='pending'"],[],limit,offset)


@router.get("/packs/{pid}")
def detail(pid: str, user: User, accessOnly: bool = False):
    with db.connect() as c:
        row = visible(c,pid,user)
        if accessOnly:
            return {"id":pid,"status":row["status"]}
        result = pack(c,row,user)
        if row["status"] == "approved" and c.execute("SELECT 1 FROM media WHERE pack_id=?",(pid,)).fetchone():
            scan=attestation.require(c,pid)["scan"]
            result["installation"]={"level":scan["level"],"figures":scan["figures"]}
        if db.can_review(db.current_role(c,user["id"]),user["id"],row):
            proof=attestation.require(c,pid)
            voters=attestation.votes(c,pid,proof,pending=True)
            result["reviewItems"] = proof["reviewItems"]
            result["reviewProgress"] = dict(required=proof["required"], votes=len(voters),
                alreadyVoted=user["id"] in voters, ownActive=proof["required"]==2 and user["id"]==row["author_id"])
            result["reviewItems"][0]["label"] += (
                f" · SHA-256 {proof['sha256']} · 已确认 {len(voters)}/{proof['required']}" +
                (" · 本账号已确认，等待他人复核" if user["id"] in voters else ""))
        return result


class Review(BaseModel):
    decision: Literal["approve","reject"]
    acceptPending: bool = False
    reviewed: list[str] = Field(default_factory=list, max_length=4110)
    reason: str = Field("",max_length=2000)


@router.post("/admin/packs/{pid}/review")
def review(pid: str, payload: Review, user: User):
    status = "approved" if payload.decision == "approve" else "rejected"
    reason = payload.reason.strip()
    if status == "rejected" and not reason:
        raise HTTPException(422,"请说明退回理由")
    def authorize(c):
        role = db.require_review_staff(c,user)
        row = c.execute("SELECT status,author_id FROM packs WHERE id=? AND status='pending'", (pid,)).fetchone()
        if not row:
            raise HTTPException(409, "投稿不存在或已经处理")
        if not db.can_review(role,user["id"],row):
            raise HTTPException(403, "审核员不能审核自己的投稿")
        return row

    if status == "approved":
        with db.connect() as c:
            row = authorize(c)
            proof = attestation.require(c,pid)
            if proof["required"]==2 and user["id"]==row["author_id"]:
                raise HTTPException(403,"含活动内容的稿件须由两名非投稿者审核")
            if set(payload.reviewed) != {item["id"] for item in proof["reviewItems"]}:
                raise HTTPException(422,"请刷新并核对当前摘要、授权、预览图和归档内容")
        # Hash large files outside the SQLite write lock, then recheck the
        # file identities, digest binding, roles and status under that lock.
        checked = attestation.verify_media(pid,proof)
    waiting = False
    with db.connect() as c:
        c.execute("BEGIN IMMEDIATE")
        authorize(c)
        if status=="approved":
            if attestation.require(c,pid)["binding"] != proof["binding"]:
                raise attestation.invalid()
            attestation.confirm_files(checked)
            voters=attestation.votes(c,pid,proof,pending=True)
            if user["id"] in voters:
                raise HTTPException(409,"本账号已确认，仍需其他有权账号独立复核")
            c.execute("""INSERT INTO review_votes(pack_id,subject,binding) VALUES(?,?,?)
                         ON CONFLICT(pack_id,subject,binding) DO UPDATE SET valid=1,voted_at=unixepoch()""",
                      (pid,user["id"],proof["binding"]))
            audit(c,user,"review-vote",pid,proof["binding"])
            waiting = len(voters)+1 < proof["required"]
        if not waiting:
            c.execute("UPDATE packs SET status=?,reason=?,reviewed_at=unixepoch() WHERE id=?",
                      (status,reason,pid))
            audit(c,user,status,pid,reason)
    if waiting:
        # Old panel clients assume any 2xx means published. Keep them from
        # reporting publication while retaining the committed first vote.
        message="首审已登记，作品仍在待审区，需另一名非投稿者复核。"
        if not payload.acceptPending:
            raise HTTPException(409,message)
        return {"id":pid,"status":"pending","message":message}
    if status == "rejected":
        media.reclaim()
    return {"id":pid,"status":status}


@router.delete("/admin/packs/{pid}")
def remove_pack(pid: str, user: User):
    with db.connect() as c:
        c.execute("BEGIN IMMEDIATE")
        db.require_admin(c,user)
        if not c.execute("UPDATE packs SET status='deleted' WHERE id=?", (pid,)).rowcount:
            raise HTTPException(404,"作品不存在")
        audit(c,user,"delete-pack",pid)
    media.reclaim()
    return {"ok":True}


@router.get("/tags")
def tags(user: User):
    with db.connect() as c:
        return {"items":[dict(r) for r in c.execute("""SELECT tag,count(*) count FROM pack_tags t JOIN packs p
            ON t.pack_id=p.id WHERE p.status='approved' GROUP BY tag ORDER BY count DESC,tag""")]}


WORLD_SELECT = "SELECT id,name,spec,workflow,owner_id AS ownerId FROM worlds"


@router.get("/worlds")
def worlds(user: User):
    with db.connect() as c:
        return {"items":[dict(r) for r in c.execute(WORLD_SELECT+" ORDER BY name,id")]}


class Guide(BaseModel):
    name: str = Field(min_length=1,max_length=100)
    spec: str = Field(min_length=1,max_length=16000)
    workflow: str = Field(min_length=1,max_length=16000)
    ownerId: str | None = Field(None,max_length=160)


@router.put("/worlds/{wid}")
def guide(wid: Annotated[str,Path(pattern=r"^[a-z0-9][a-z0-9_.-]{0,99}$")], payload: Guide, user: User):
    with db.connect() as c:
        c.execute("BEGIN IMMEDIATE")
        prev = c.execute(WORLD_SELECT+" WHERE id=?",(wid,)).fetchone()
        owner = payload.ownerId or None
        if prev and prev["ownerId"] == user["id"] and "ownerId" not in payload.model_fields_set:
            owner = prev["ownerId"]
        if not prev or prev["ownerId"] != user["id"] or prev["ownerId"] != owner:
            db.require_admin(c,user)
        if owner and not c.execute("SELECT 1 FROM users WHERE id=? AND kind='human'",(owner,)).fetchone():
            raise HTTPException(422,"负责人须先以 FFAHub 人类账号登录工坊")
        c.execute("""INSERT INTO worlds VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,
            spec=excluded.spec,workflow=excluded.workflow,owner_id=excluded.owner_id""",
            (wid,payload.name,payload.spec,payload.workflow,owner))
        audit(c,user,"update-world",wid)
        return dict(c.execute(WORLD_SELECT+" WHERE id=?",(wid,)).fetchone())


@router.get("/admin/users")
def users(user: User, q: str="",limit: Limit=24,offset: Offset=0):
    with db.connect() as c:
        db.require_admin(c,user)
        expr = "FROM workshop_users WHERE kind='human' AND instr(lower(name||' '||id),lower(?))"
        return {"total":c.execute("SELECT count(*) "+expr,(q,)).fetchone()[0],
                "items":[dict(r) for r in c.execute("SELECT * "+expr+" ORDER BY role,name,id LIMIT ? OFFSET ?",(q,limit,offset))]}


class Role(BaseModel):
    role: Literal["admin","reviewer","member"]
    confirmAdmin: bool = Field(default=False, strict=True)


@router.put("/admin/users/{subject}/role")
def set_role(subject: str, payload: Role, user: User):
    with db.connect() as c:
        c.execute("BEGIN IMMEDIATE")
        db.require_admin(c,user)
        target = c.execute("SELECT * FROM workshop_users WHERE id=? AND kind='human'",(subject,)).fetchone()
        if not target:
            raise HTTPException(404,"主体尚未在工坊登记")
        if payload.role == "admin" and target["role"] != "admin" and not payload.confirmAdmin:
            raise HTTPException(422,"授予完整管理员权限需要额外明确确认")
        if target["role"] == "admin" and payload.role != "admin" and c.execute(
            "SELECT count(*) FROM users WHERE kind='human' AND role='admin'").fetchone()[0] <= 1:
            raise HTTPException(409,"需保留至少一位管理员")
        base = "admin" if payload.role == "admin" else "member"
        c.execute("UPDATE users SET role=? WHERE id=?",(base,subject))
        if payload.role == "reviewer":
            c.execute("INSERT INTO reviewer_grants(user_id) VALUES(?)",(subject,))
        if target["role"] in ("reviewer","admin") and payload.role != "admin" and payload.role != target["role"]:
            # Terminate private review transfers on downgrade, including a fast revoke/regrant.
            c.execute("""DELETE FROM media_streams WHERE user_id=? AND pack_id IN
                (SELECT id FROM packs WHERE status!='approved' AND author_id!=?)""",(subject,subject))
        audit(c,user,"set-role",subject,payload.role)
        return {**dict(target),"role":payload.role}


def comment_data(c,r,user):
    cid = r["id"]
    liked,likes = c.execute("SELECT coalesce(max(user_id=?),0),count(*) FROM comment_likes WHERE comment_id=?",
                           (user["id"],cid)).fetchone()
    return dict(id=cid,packId=r["pack_id"],parentId=r["parent_id"],body=r["body"],deleted=bool(r["deleted"]),
                author=public_author(c,r["user_id"]),createdAt=r["created_at"],liked=bool(liked),likes=likes)


@router.get("/packs/{pid}/comments")
def comments(pid: str,user: User,limit: Limit=24,offset: Offset=0):
    with db.connect() as c:
        visible(c,pid,user,True)
        total = c.execute("SELECT count(*) FROM comments WHERE pack_id=?",(pid,)).fetchone()[0]
        rows = c.execute("SELECT * FROM comments WHERE pack_id=? ORDER BY created_at,rowid LIMIT ? OFFSET ?",(pid,limit,offset))
        return {"total":total,"items":[comment_data(c,r,user) for r in rows]}


class Message(BaseModel):
    body: str = Field(min_length=1,max_length=2000)
    parentId: str | None = None


@router.post("/packs/{pid}/comments",status_code=201)
def post_comment(pid: str,payload: Message,user: User,request: Request):
    request_key = request.headers.get("Idempotency-Key")
    body = payload.body.strip()
    if not body:
        raise HTTPException(422,"评论不能为空")
    if request_key is not None and not re.fullmatch(r"[A-Za-z0-9_.-]{1,128}",request_key):
        raise HTTPException(422,"幂等键格式无效")
    fingerprint = hashlib.sha256(json.dumps([pid,payload.parentId,body],ensure_ascii=False).encode()).hexdigest()
    with db.connect() as c:
        c.execute("BEGIN IMMEDIATE")
        visible(c,pid,user,True)
        if request_key is not None:
            prev = c.execute("SELECT * FROM comment_requests WHERE user_id=? AND request_key=?",(user["id"],request_key)).fetchone()
            if prev:
                if prev["fingerprint"] != fingerprint:
                    raise HTTPException(409,"此请求编号已用于另一条评论")
                row = c.execute("SELECT * FROM comments WHERE id=?",(prev["comment_id"],)).fetchone()
                return comment_data(c,row,user)
        if payload.parentId is not None and not c.execute("SELECT 1 FROM comments WHERE id=? AND pack_id=? AND deleted=0",
                (payload.parentId,pid)).fetchone():
            raise HTTPException(422,"回复对象不属于本作品或已删除")
        if c.execute("SELECT count(*) FROM comments WHERE user_id=? AND created_at>=unixepoch()-60",(user["id"],)).fetchone()[0] >= 15:
            raise HTTPException(429,"评论过于频繁")
        cid = uuid4().hex
        c.execute("INSERT INTO comments VALUES(?,?,?,?,?,unixepoch(),0)",(cid,pid,user["id"],payload.parentId,body))
        if request_key is not None:
            c.execute("INSERT INTO comment_requests VALUES(?,?,?,?)",(user["id"],request_key,cid,fingerprint))
        return comment_data(c,c.execute("SELECT * FROM comments WHERE id=?",(cid,)).fetchone(),user)


@router.delete("/comments/{cid}")
def remove_comment(cid: str,user: User):
    with db.connect() as c:
        c.execute("BEGIN IMMEDIATE")
        db.require_admin(c,user)
        if not c.execute("UPDATE comments SET deleted=1,body='' WHERE id=?",(cid,)).rowcount:
            raise HTTPException(404,"评论不存在")
        c.execute("DELETE FROM comment_likes WHERE comment_id=?",(cid,))
        audit(c,user,"delete-comment",cid)
        return {"ok":True}


class Like(BaseModel):
    liked: bool


def update_like(c,kind,item,user,liked):
    table, key = ("pack_likes","pack_id") if kind == "pack" else ("comment_likes","comment_id")
    if liked:
        c.execute(f"INSERT OR IGNORE INTO {table} VALUES(?,?,unixepoch())",(item,user["id"]))
    else:
        c.execute(f"DELETE FROM {table} WHERE {key}=? AND user_id=?",(item,user["id"]))
    return {"liked":liked,"likes":c.execute(f"SELECT count(*) FROM {table} WHERE {key}=?",(item,)).fetchone()[0]}


@router.put("/packs/{pid}/like")
def like_pack(pid: str,payload: Like,user: User):
    with db.connect() as c:
        c.execute("BEGIN IMMEDIATE")
        visible(c,pid,user,True)
        return update_like(c,"pack",pid,user,payload.liked)


@router.put("/comments/{cid}/like")
def like_comment(cid: str,payload: Like,user: User):
    with db.connect() as c:
        c.execute("BEGIN IMMEDIATE")
        row = c.execute("SELECT pack_id FROM comments WHERE id=? AND deleted=0",(cid,)).fetchone()
        if not row:
            raise HTTPException(404,"评论不存在")
        visible(c,row[0],user,True)
        return update_like(c,"comment",cid,user,payload.liked)
