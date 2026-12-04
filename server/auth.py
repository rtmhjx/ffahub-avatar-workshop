"""Human OIDC login and explicitly paired, revocable, session-local World credentials."""

import base64
import hashlib
import hmac
import os
import re
import secrets
import time
from html import escape
from functools import lru_cache
from urllib.parse import urlencode, urlsplit

import httpx
import jwt
from fastapi import APIRouter, Form, HTTPException, Request
from pydantic import BaseModel, Field
from starlette.responses import HTMLResponse, JSONResponse, RedirectResponse, Response

from . import db


router = APIRouter(prefix="/api/auth")
ISSUER = "https://ffahub.net"
TRANSPORT = "https://8.148.13.225:8443"
FLOW = "workshop_ffa_flow"
SESSION = "workshop_ffa_session"
SERVICE_ID = "avatar-workshop"
WORLD_TOKEN = "ws1_"
SUBJECT = re.compile(r"ffa_[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}")
MAX_SESSION = 12 * 3600
NO_STORE = {"Cache-Control": "no-store", "Referrer-Policy": "no-referrer"}


def init_db(conn):
    conn.executescript("""
        CREATE TABLE IF NOT EXISTS ffa_flows (
            id TEXT PRIMARY KEY, state_hash TEXT NOT NULL, nonce TEXT NOT NULL,
            verifier TEXT NOT NULL, expires INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS ffa_sessions (
            id TEXT PRIMARY KEY, subject TEXT NOT NULL, name TEXT NOT NULL,
            access_token TEXT NOT NULL, expires INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS ffa_renewal (
            id TEXT PRIMARY KEY REFERENCES ffa_sessions(id) ON DELETE CASCADE,
            deadline INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS ffa_workshop_grants (
            id TEXT PRIMARY KEY REFERENCES ffa_sessions(id) ON DELETE CASCADE,
            grant_token TEXT NOT NULL, authorization TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS ffa_flows_expiry ON ffa_flows(expires);
        CREATE INDEX IF NOT EXISTS ffa_sessions_expiry ON ffa_sessions(expires);
        CREATE TABLE IF NOT EXISTS ffa_world_codes (
            id TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES ffa_sessions(id) ON DELETE CASCADE,
            expires INTEGER NOT NULL
        );
        CREATE UNIQUE INDEX IF NOT EXISTS ffa_world_code_session ON ffa_world_codes(session_id);
        CREATE TABLE IF NOT EXISTS ffa_world_tokens (
            id TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES ffa_sessions(id) ON DELETE CASCADE,
            expires INTEGER NOT NULL
        );
    """)
    if "return_connect" not in {r[1] for r in conn.execute("PRAGMA table_info(ffa_flows)")}:
        conn.execute("ALTER TABLE ffa_flows ADD COLUMN return_connect INTEGER NOT NULL DEFAULT 0")


    if "renew_guard" not in {r[1] for r in conn.execute("PRAGMA table_info(ffa_flows)")}:
        # Retire device tickets with legacy tool defaults, preserving web sessions.
        conn.execute("DELETE FROM ffa_world_tokens")
        conn.execute("DELETE FROM ffa_world_codes")
        conn.execute("ALTER TABLE ffa_flows ADD COLUMN renew_guard TEXT")


def _config(key, default=""):
    value = os.getenv(key, default).strip()
    if not value:
        raise HTTPException(503, f"工坊尚未配置 {key}")
    return value


def _public():
    value = _config("WORKSHOP_PUBLIC_URL")
    parsed = urlsplit(value)
    if (parsed.username or parsed.password or parsed.query or parsed.fragment or
        not parsed.netloc or not re.fullmatch(r"(?:/[a-zA-Z0-9_-]+)*/?", parsed.path) or
        not (parsed.scheme == "https" or parsed.scheme == "http"
             and parsed.hostname in ("127.0.0.1", "localhost", "::1"))):
        raise HTTPException(503, "工坊身份服务地址配置无效")
    return value.rstrip("/")


def _path(suffix):
    return urlsplit(_public()).path + suffix


def _transport():
    origin = _config("FFA_TRANSPORT_URL", TRANSPORT).rstrip("/")
    if origin not in (ISSUER, TRANSPORT):
        raise HTTPException(503, "FFA 连接入口必须是官方签发域名或其已登记 HTTPS IP")
    return origin


def _json(method, url, **kwargs):
    try:
        response = httpx.request(method, url, timeout=8, follow_redirects=False, **kwargs)
        if response.status_code == 429:
            raise HTTPException(429, "FFA Hub 请求频繁，请稍后再试")
        if response.status_code >= 500:
            raise HTTPException(503, "FFA Hub 暂时不可用")
        if not response.is_success:
            # Service authentication uses Basic credentials controlled by the operator.
            if response.status_code in (401, 403) and kwargs.get("auth"):
                raise HTTPException(503, "FFA Hub 服务端凭证未获授权")
            raise HTTPException(401, "FFA Hub 未接受本次认证")
        result = response.json()
        if not isinstance(result, dict):
            raise ValueError("invalid response")
        return result
    except (httpx.HTTPError, ValueError) as exc:
        raise HTTPException(503, "无法验证 FFA Hub 的响应") from exc


@lru_cache(maxsize=2)
def _discover(origin, hour):
    config = _json("GET", origin + "/.well-known/openid-configuration")
    if config.get("issuer") != ISSUER:
        raise HTTPException(503, "FFA Hub 签发者不匹配")
    for key in ("authorization_endpoint", "token_endpoint", "jwks_uri", "introspection_endpoint", "userinfo_endpoint"):
        url = config.get(key, "")
        parsed = urlsplit(url)
        if origin != f"{parsed.scheme}://{parsed.netloc}" or parsed.query or parsed.fragment:
            raise HTTPException(503, "FFA Hub 端点来源不匹配")
    return config


def _metadata():
    return _discover(_transport(), int(time.time()) // 3600)


def _hash(value):
    return hashlib.sha256(value.encode()).hexdigest()


def _b64digest(value):
    return base64.urlsafe_b64encode(hashlib.sha256(value.encode()).digest()).decode().rstrip("=")


def _credentials():
    if _config("FFA_SERVICE_ID", SERVICE_ID) != SERVICE_ID or _config("FFA_CLIENT_ID") != "avatar-workshop-web":
        raise HTTPException(503, "需要形象工坊专用的登录配置")
    return (_config("FFA_CLIENT_ID"), _config("FFA_CLIENT_SECRET"))


def _oidc_token(token, subject):
    result = _json("POST", _metadata()["introspection_endpoint"], auth=_credentials(),
                   data={"token": token, "token_type_hint": "access_token"})
    if type(result.get("active")) is not bool:
        raise HTTPException(503, "FFA Hub 返回无效的授权状态")
    return (result.get("active") is True and result.get("client_id") == _credentials()[0]
            and result.get("principal_type") == "human" and result.get("iss") == ISSUER and result.get("sub") == subject
            and isinstance(result.get("exp"), int) and result["exp"] > time.time()
            and isinstance(result.get("scope"), str) and "openid" in result["scope"].split())


def _service(path, body):
    if os.getenv("FFA_WORKSHOP_LOGIN_SESSION") != "1" or _config("FFA_SERVICE_ID", SERVICE_ID) != SERVICE_ID:
        raise HTTPException(503, "未启用 FFA 工坊专用登录会话")
    reply = _json("POST", _transport() + "/v1/" + path, json=body,
                  auth=(SERVICE_ID, _config("FFA_SERVICE_SECRET")))
    if reply.get("ok") is not True or not isinstance(reply.get("result"), dict):
        raise HTTPException(503, "无法核实工坊专用授权")
    return reply["result"]


def _human_grant(grant, subject, authorization):
    return (grant.get("issuer") == ISSUER and grant.get("audience") == SERVICE_ID
            and grant.get("subject") == subject and grant.get("authorizationId") == authorization
            and grant.get("principalType") == "human" and grant.get("scope") == "login"
            and grant.get("role") == "participant" and "botId" in grant and grant["botId"] is None
            and type(grant.get("expiresAt")) is int and grant["expiresAt"] > int(time.time()*1000))


def _grant_valid(token, subject, authorization):
    grant = _service("authorize-operation", {"token": token, "action": "account.login"})
    return (grant.get("allowed") is True and grant.get("active") is True
            and _human_grant(grant, subject, authorization))


def _login_grant(access, subject):
    grant = _service("avatar-workshop/login-session", {"token":access,"operationId":_hash(access)})
    token, authorization = grant.get("accessToken"), grant.get("authorizationId")
    if (not isinstance(token,str) or not re.fullmatch(r"[A-Za-z0-9_-]{43}",token)
        or not isinstance(authorization,str) or not 1 <= len(authorization) <= 128
        or not _human_grant(grant,subject,authorization) or not _grant_valid(token,subject,authorization)):
        raise HTTPException(401, "工坊专用登录会话无效")
    return token, authorization, grant["expiresAt"] // 1000


def _begin(signup, connect=False, guard=None):
    client_id, _ = _credentials()
    callback = _public() + "/api/auth/callback"
    endpoint = _metadata()["authorization_endpoint"]
    nonce, state, verifier, flow = (secrets.token_urlsafe(32) for _ in range(4))
    now = int(time.time())
    with db.connect() as conn:
        conn.execute("DELETE FROM ffa_flows WHERE expires <= ?", (now,))
        conn.execute("DELETE FROM ffa_sessions WHERE expires <= ?", (now,))
        conn.execute("INSERT INTO ffa_flows(id,state_hash,nonce,verifier,expires,return_connect,renew_guard) VALUES(?,?,?,?,?,?,?)",
                     (_hash(flow), _hash(state), nonce, verifier, now + 600, int(connect),guard))
    query = dict(client_id=client_id, response_type="code", redirect_uri=callback,
                 scope="openid profile", state=state, nonce=nonce,
                 code_challenge=_b64digest(verifier), code_challenge_method="S256")
    if signup:
        query.update(screen_hint="signup", prompt="login")
    if guard:
        query["prompt"] = "none"
    response = RedirectResponse(endpoint + "?" + urlencode(query), 303 if guard else 302, headers=NO_STORE)
    response.set_cookie(FLOW + ("_renew" if guard else ""), flow, max_age=600, httponly=True, secure=callback.startswith("https://"),
                        samesite="lax", path=_path("/api/auth/callback"))
    return response


@router.get("/login")
def login(connect: bool = False):
    return _begin(False, connect)


@router.get("/register")
def register(connect: bool = False):
    return _begin(True, connect)


@router.get("/callback")
def callback(request: Request, state: str = "", code: str = "", iss: str | None = None):
    if not state or len(state) > 200 or not code or len(code) > 4096 or iss not in (None, ISSUER):
        raise HTTPException(400, "FFA 登录取消或授权结果无效")
    with db.connect() as conn:
        for flow_cookie in [FLOW, FLOW + "_renew"]:
            row = conn.execute("DELETE FROM ffa_flows WHERE id=? AND state_hash=? AND expires>? RETURNING *",
                               (_hash(request.cookies.get(flow_cookie, "")), _hash(state), int(time.time()))).fetchone()
            if row:
                break
    if not row:
        raise HTTPException(400, "登录请求已失效，请重新开始")
    params = _metadata()
    callback_url = _public() + "/api/auth/callback"
    client_id, secret = _credentials()
    tokens = _json("POST", params["token_endpoint"], auth=(client_id, secret),
                   data={"grant_type": "authorization_code", "redirect_uri": callback_url,
                         "code": code, "code_verifier": row["verifier"]})
    access = tokens.get("access_token")
    if not isinstance(access, str) or not access or str(tokens.get("token_type", "")).lower() != "bearer":
        raise HTTPException(401, "FFA 登录令牌无效")
    try:
        id_token = tokens["id_token"]
        header = jwt.get_unverified_header(id_token)
        keys = _json("GET", params["jwks_uri"])["keys"]
        raw_key = next(k for k in keys if k.get("kid") == header["kid"] and k.get("kty") == "RSA"
                       and k.get("use", "sig") == "sig" and k.get("alg", "RS256") == "RS256")
        claims = jwt.decode(id_token, jwt.PyJWK.from_dict(raw_key).key, algorithms=["RS256"],
                            issuer=ISSUER, audience=client_id, options={"require": ["iat","exp","sub","nonce"]})
        subject = claims["sub"]
        if (not SUBJECT.fullmatch(subject) or not hmac.compare_digest(claims["nonce"], row["nonce"])
            or claims.get("azp", client_id) != client_id
            or (isinstance(claims["aud"], list) and len(claims["aud"]) > 1 and "azp" not in claims)):
            raise ValueError("identity mismatch")
    except (StopIteration, KeyError, ValueError, TypeError, jwt.PyJWTError) as exc:
        raise HTTPException(401, "FFA 签名或授权声明无效") from exc
    if not _oidc_token(access, subject):
        raise HTTPException(401, "FFA 授权已失效")
    info = _json("GET", params["userinfo_endpoint"], headers={"Authorization": "Bearer " + access})
    if info.get("sub") != subject or info.get("principal_type") != "human":
        raise HTTPException(401, "FFA 人类身份不匹配")
    name = str(info.get("name") or subject)[:128]
    ttl = tokens.get("expires_in")
    if type(ttl) is not int or ttl <= 0:
        raise HTTPException(401, "FFA 授权已失效")
    ttl = min(ttl, 300)
    destination = "/api/auth/connect" if row["return_connect"] else "/"
    if row["renew_guard"]:
        current = _browser_session(request)
        if (not current or current["subject"] != subject
            or not hmac.compare_digest(row["renew_guard"], _renew_guard(current))
            or not _session_principal(current)):
            raise HTTPException(401, "登录已变化，自动续期已停止")
        session = request.cookies[SESSION]
        with db.connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            now = int(time.time())
            deadline = current["deadline"] or now + MAX_SESSION
            ttl = min(ttl,deadline-now)
            updated = conn.execute("""UPDATE ffa_sessions SET name=?,access_token=?,expires=?
                WHERE id=? AND access_token=? AND expires>?""",
                (name,access,now+ttl,current["id"],current["access_token"],now))
            if not updated.rowcount or ttl<=0:
                raise HTTPException(401, "续期已失效")
            conn.execute("INSERT OR IGNORE INTO ffa_renewal VALUES(?,?)",(current["id"],deadline))
        destination = "/api/auth/keepalive?continuing=true"
    else:
        session = secrets.token_urlsafe(32)
        extended = os.getenv("FFA_WORKSHOP_LOGIN_SESSION") == "1"
        if extended:
            token, authorization, expires = _login_grant(access,subject)
            ttl = min(MAX_SESSION,expires-int(time.time()))
            if ttl <= 0:
                raise HTTPException(401,"授权已过期")
        with db.connect() as conn:
            conn.execute("DELETE FROM ffa_sessions WHERE id=?", (_hash(request.cookies.get(SESSION, "")),))
            conn.execute("INSERT INTO ffa_sessions VALUES(?,?,?,?,?)",
                         (_hash(session), subject, name, access, int(time.time()) + ttl))
            if extended:
                conn.execute("INSERT INTO ffa_workshop_grants VALUES(?,?,?)", (_hash(session),token,authorization))
    response = RedirectResponse(_path(destination), 303, headers=NO_STORE)
    response.delete_cookie(flow_cookie, path=_path("/api/auth/callback"), secure=callback_url.startswith("https://"), httponly=True)
    response.set_cookie(SESSION, session, max_age=ttl, secure=callback_url.startswith("https://"),
                        httponly=True, samesite="lax", path=_path("/"))
    return response


def _world_token(header):
    match = re.fullmatch(r"(?i:Bearer) (ws1_[A-Za-z0-9_-]{43})", header or "")
    if not match:
        raise HTTPException(401, "请使用人类网页登录并配对 World，工坊不接受 Hub 或 Bot 令牌")
    return match[1]


def principal(request: Request, *, for_upload=False):
    authorization=request.headers.get("authorization")
    if authorization is not None:
        key = _hash(_world_token(authorization))
        with db.connect() as conn:
            row = conn.execute("""SELECT s.* FROM ffa_world_tokens t JOIN ffa_sessions s ON s.id=t.session_id
                                  WHERE t.id=? AND min(t.expires,s.expires)>?""",
                               (key,int(time.time()))).fetchone()
        profile = _session_principal(row)
        # Do not let an already revoked pairing survive an in-flight Hub request.
        with db.connect() as conn:
            active=conn.execute("SELECT 1 FROM ffa_world_tokens WHERE id=? AND expires>?",(key,int(time.time()))).fetchone()
        if profile is None or not active:
            raise HTTPException(401, "World 人类授权已失效，请重新登录并连接")
        return profile
    session = request.cookies.get(SESSION)
    if not session:
        return None
    _check_origin(request)
    with db.connect() as conn:
        row = conn.execute("SELECT * FROM ffa_sessions WHERE id=? AND expires>?",
                           (_hash(session), int(time.time()))).fetchone()
    return _session_principal(row)


def _session_principal(row):
    if not row:
        return None
    with db.connect() as conn:
        grant = conn.execute("SELECT * FROM ffa_workshop_grants WHERE id=?", (row["id"],)).fetchone()
    valid = (_grant_valid(grant["grant_token"],row["subject"],grant["authorization"]) if grant
             else _oidc_token(row["access_token"], row["subject"]))
    if not valid:
        with db.connect() as conn:
            conn.execute("DELETE FROM ffa_sessions WHERE id=? AND access_token=?", (row["id"],row["access_token"]))
        return None
    with db.connect() as conn:
        if not conn.execute("SELECT 1 FROM ffa_sessions WHERE id=? AND expires>?",
                            (row["id"],int(time.time()))).fetchone():
            return None
    return {"id": row["subject"], "name": row["name"], "kind": "human"}


@router.get("/connect", response_class=HTMLResponse)
def connect_page(request: Request):
    # This page links a browser login to one World without returning bearer credentials to JS.
    profile = principal(request) if not request.headers.get("authorization") else None
    if profile:
        controls = f"""<button id="generate" data-subject="{escape(profile["id"])}">生成一次性连接码</button>
        <p id="message" role="status"></p><output id="code"></output><script src="connect.js" defer></script>"""
    else:
        controls = '<a href="login?connect=true">使用 FFAHub 登录</a>　<a href="register?connect=true">注册 FFAHub 账号</a>'
    if profile:
        controls = "<p>当前账号 " + escape(profile["name"]) + "</p>" + controls
    page = """<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>连接本机 World · 形象工坊</title>
    <style>body{max-width:36rem;margin:12vh auto;padding:1.5rem;font:1rem/1.7 system-ui,sans-serif}button,a{font:inherit}
    button{padding:.45rem 1rem;cursor:pointer}output{overflow-wrap:anywhere;font:1.1rem monospace;user-select:all}</style>
    <main><h1>连接本机 World</h1><p>连接码两分钟内可使用一次。持有者可代表你使用工坊权限，包括审核或管理权限。仅在你信任的 Cortico 形象工坊 World 面板粘贴，切勿交给他人或模型。
    连接使用当前人类账号，随网页退出、登录过期或 FFA 撤权失效。
    常规登录只有五分钟。如需长时间使用，请先<a href="keepalive" target="_blank" rel="noopener">打开续期页</a>，
    确认续期已开启后再生成连接码。已有短期连接不会延长。</p>""" + controls + "</main></html>"
    return HTMLResponse(page, headers={**NO_STORE, "Content-Security-Policy":
                        "default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'"})


@router.get("/connect.js")
def connect_script():
    return Response("""const button=document.querySelector('#generate'), output=document.querySelector('#code'), message=document.querySelector('#message');
let clearCode;
button.addEventListener('click',async()=>{
  button.disabled=true; output.textContent=''; clearTimeout(clearCode);
  try {
    const response=await fetch('world-code',{method:'POST',credentials:'same-origin',headers:{'X-Workshop-Subject':button.dataset.subject}});
    if(response.status===401){location.replace('login?connect=true');return;}
    if(response.status===409)throw Error('当前账号已改变，请刷新并确认账号。');
    if(!response.ok)throw Error('无法生成连接码，请稍后重试。');
    const {code,expiresAt}=await response.json();
    output.textContent=code; message.textContent='复制下面的连接码。在自己的 World 面板完成兑换。';
    clearCode=setTimeout(()=>{output.textContent='';message.textContent='连接码已到期。'},Math.max(0,expiresAt*1000-Date.now()));
  } catch(error){message.textContent=error.message;} finally{button.disabled=false;}
});""", media_type="application/javascript", headers=NO_STORE)


@router.post("/world-code")
def world_code(request: Request):
    _check_origin(request)
    if "authorization" in request.headers or not request.cookies.get(SESSION) or not principal(request):
        raise HTTPException(401, "请先在此浏览器使用 FFAHub 登录")
    session = _hash(request.cookies[SESSION])
    code = secrets.token_urlsafe(24)
    now = int(time.time())
    with db.connect() as conn:
        conn.execute("BEGIN IMMEDIATE")
        row = conn.execute("SELECT expires,subject FROM ffa_sessions WHERE id=? AND expires>?",(session,now)).fetchone()
        if not row:
            raise HTTPException(401,"网页会话已过期")
        if request.headers.get("X-Workshop-Subject",row["subject"]) != row["subject"]:
            raise HTTPException(409,"账号已变化，请刷新后确认当前账号")
        expires = min(row[0],now+120)
        conn.execute("DELETE FROM ffa_world_codes WHERE session_id=? OR expires<=?",(session,now))
        conn.execute("INSERT INTO ffa_world_codes VALUES(?,?,?)",(_hash(code),session,expires))
    return JSONResponse({"code":code, "expiresAt":expires},headers=NO_STORE)


class WorldExchange(BaseModel):
    marketProtocol: int = Field(default=0,strict=True)
    code: str = Field(pattern=r"^[A-Za-z0-9_-]{32}$")


@router.post("/world-exchange")
def world_exchange(body: WorldExchange, request: Request):
    if "authorization" in request.headers:
        raise HTTPException(401, "请使用网页生成的一次性连接码")
    if body.marketProtocol != 3:
        raise HTTPException(426,"请升级到形象包工坊 0.3 或更新版本，重新连接个人账号并选择模型权限。")
    digest = _hash(body.code)
    with db.connect() as conn:
        row = conn.execute("""SELECT s.* FROM ffa_world_codes c JOIN ffa_sessions s ON s.id=c.session_id
                             WHERE c.id=? AND min(c.expires,s.expires)>?""",(digest,int(time.time()))).fetchone()
    if not _session_principal(row):
        raise HTTPException(401, "连接码无效、已兑换或已到期")
    # Recheck after remote introspection and consume in one transaction, including parallel exchanges.
    with db.connect() as conn:
        now = int(time.time())
        used = conn.execute("""DELETE FROM ffa_world_codes WHERE id=? AND expires>? AND session_id IN
                                (SELECT id FROM ffa_sessions WHERE id=? AND expires>?) RETURNING session_id""",
                            (digest,now,row["id"],now)).fetchone()
        if not used:
            raise HTTPException(401, "连接码无效、已兑换或已到期")
        token = WORLD_TOKEN + secrets.token_urlsafe(32)
        deadline = conn.execute("SELECT deadline FROM ffa_renewal WHERE id=?", (row["id"],)).fetchone()
        expires = deadline[0] if deadline else row["expires"]
        conn.execute("INSERT INTO ffa_world_tokens VALUES(?,?,?)",(_hash(token),row["id"],expires))
    return JSONResponse({"token":token,"expiresAt":expires},headers=NO_STORE)


def _check_origin(request):
    parsed = urlsplit(_public())
    if request.method not in ("GET", "HEAD", "OPTIONS") and request.headers.get("origin") != f"{parsed.scheme}://{parsed.netloc}":
        raise HTTPException(403, "需要从工坊同源页面执行")


@router.post("/logout")
def logout(request: Request):
    _check_origin(request)
    if "authorization" in request.headers:
        raise HTTPException(401,"请从网页退出登录")
    sid = _hash(request.cookies.get(SESSION, ""))
    with db.connect() as conn:
        conn.execute("BEGIN IMMEDIATE")
        grant = conn.execute("SELECT grant_token FROM ffa_workshop_grants WHERE id=?", (sid,)).fetchone()
        conn.execute("DELETE FROM ffa_sessions WHERE id=?", (sid,))
    result = {"ok":True}
    if grant:
        try:
            result["hubSignedOut"] = _service("avatar-workshop/logout-session",{"token":grant[0]}).get("signedOut") is True
        except HTTPException:
            result["hubSignedOut"] = False  # Local logout and revocation are already committed.
    response = JSONResponse(result, headers=NO_STORE)
    response.delete_cookie(SESSION, path=_path("/"), secure=_public().startswith("https://"), httponly=True)
    return response



@router.post("/world-revoke")
def world_revoke(request: Request):
    # A device can only revoke itself. No browser session or other device is affected.
    key = _hash(_world_token(request.headers.get("authorization")))
    with db.connect() as conn:
        conn.execute("DELETE FROM ffa_world_tokens WHERE id=?", (key,))
    return JSONResponse({"ok":True},headers=NO_STORE)


def _browser_session(request):
    if "authorization" in request.headers:
        raise HTTPException(401, "请从网页登录")
    with db.connect() as conn:
        return conn.execute('''SELECT s.*,r.deadline,g.id AS extended FROM ffa_sessions s
            LEFT JOIN ffa_renewal r ON r.id=s.id LEFT JOIN ffa_workshop_grants g ON g.id=s.id
            WHERE s.id=? AND s.expires>?''',
            (_hash(request.cookies.get(SESSION,"")),int(time.time()))).fetchone()


def _renew_guard(row):
    # Bind even a delayed tab callback to this exact browser session and token generation.
    return _hash(row["id"] + ":" + row["access_token"])


@router.post("/renew")
def renew(request:Request, guard:str = Form(pattern=r"^[a-f0-9]{64}$")):
    _check_origin(request)
    row = _browser_session(request)
    if (not row or row["extended"] or not hmac.compare_digest(_renew_guard(row),guard)
        or not _session_principal(row)):
        raise HTTPException(401, "会话已变化，请重新打开续期页")
    return _begin(False,guard=guard)


@router.get("/keepalive", response_class=HTMLResponse)
def keepalive(request:Request, continuing:bool=False):
    row = _browser_session(request)
    content = '<p>登录已过期。请<a href="login?connect=true">重新登录</a>并再次打开本页。</p>'
    if row and _session_principal(row):
        content = "<p>当前账号 " + escape(row["name"]) + "</p>"
        if row["extended"]:
            content += "<p>已使用工坊专用登录会话，最长十二小时，可关闭本页。</p>"
        else:
            resume = "yes" if continuing and row["deadline"] and row["expires"] < row["deadline"] else "no"
            content += f'''<p>适合大文件传输。开启后本窗口将每两分钟进入 FFAHub 重新验证同一账号，最长十二小时。
            请保持窗口打开。关闭窗口、电脑休眠、浏览器暂停计时或授权失败都可能中断传输。</p>
            <p>开启后再生成 World 连接码。退出工坊账号会立即停止所有关联连接。</p>
            <form action="renew" method="post" data-resume="{resume}" data-window="{_hash(row["id"])}">
            <input name="guard" type="hidden" value="{_renew_guard(row)}">
            <button>开启自动续期</button></form><p id="message" role="status"></p>
            <script src="keepalive.js" defer></script>'''
            if row["deadline"] and row["expires"] >= row["deadline"]:
                content = "<p>会话即将达到十二小时上限。需要继续使用时请重新登录和连接。</p>"
    page = '''<!doctype html><html lang="zh-CN"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1"><title>保持登录 · 形象工坊</title>
    <style>body{max-width:36rem;margin:12vh auto;padding:1.5rem;font:1rem/1.7 system-ui,sans-serif}
    button{font:inherit;padding:.45rem 1rem;cursor:pointer}</style><main><h1>保持工坊登录</h1>''' + content + '</main></html>'
    return HTMLResponse(page, headers={**NO_STORE, "Referrer-Policy":"same-origin","Content-Security-Policy":
                        "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'"})


@router.get("/keepalive.js")
def keepalive_script():
    return Response('''const form=document.querySelector("form"), message=document.querySelector("#message");
const key="workshop-auto-renew";
form.onsubmit=()=>sessionStorage.setItem(key,form.dataset.window);
if(form.dataset.resume==="yes" && sessionStorage.getItem(key)===form.dataset.window){
  sessionStorage.removeItem(key);
  form.hidden=true;
  message.textContent="已开启续期。请保持这个窗口打开，可回到工坊上传作品或生成连接码。";
  setTimeout(()=>form.requestSubmit(),120000);
}''', media_type="application/javascript", headers=NO_STORE)
