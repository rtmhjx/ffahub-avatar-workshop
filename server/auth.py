"""FFA Hub OIDC for browsers and service-scoped grants for Cortico clients."""

import base64
import hashlib
import hmac
import os
import re
import secrets
import time
from functools import lru_cache
from urllib.parse import urlencode, urlsplit

import httpx
import jwt
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field
from starlette.responses import HTMLResponse, JSONResponse, RedirectResponse, Response

from . import db


router = APIRouter(prefix="/api/auth")
ISSUER = "https://ffahub.net"
TRANSPORT = "https://8.148.13.225:8443"
FLOW = "workshop_ffa_flow"
SESSION = "workshop_ffa_session"
WORLD_TOKEN = "ws1_"
SUBJECT = re.compile(r"ffa_[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}")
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
    return (_config("FFA_CLIENT_ID"), _config("FFA_CLIENT_SECRET"))


def _oidc_token(token, subject):
    result = _json("POST", _metadata()["introspection_endpoint"], auth=_credentials(),
                   data={"token": token, "token_type_hint": "access_token"})
    if type(result.get("active")) is not bool:
        raise HTTPException(503, "FFA Hub 返回无效的授权状态")
    return (result.get("active") is True and result.get("client_id") == _credentials()[0]
            and result.get("iss") == ISSUER and result.get("sub") == subject
            and isinstance(result.get("exp"), int) and result["exp"] > time.time()
            and "openid" in (result.get("scope") or "").split())


def _begin(signup, connect=False):
    client_id, _ = _credentials()
    callback = _public() + "/api/auth/callback"
    endpoint = _metadata()["authorization_endpoint"]
    nonce, state, verifier, flow = (secrets.token_urlsafe(32) for _ in range(4))
    now = int(time.time())
    with db.connect() as conn:
        conn.execute("DELETE FROM ffa_flows WHERE expires <= ?", (now,))
        conn.execute("DELETE FROM ffa_sessions WHERE expires <= ?", (now,))
        conn.execute("INSERT INTO ffa_flows(id,state_hash,nonce,verifier,expires,return_connect) VALUES(?,?,?,?,?,?)",
                     (_hash(flow), _hash(state), nonce, verifier, now + 600, int(connect)))
    query = dict(client_id=client_id, response_type="code", redirect_uri=callback,
                 scope="openid profile", state=state, nonce=nonce,
                 code_challenge=_b64digest(verifier), code_challenge_method="S256")
    if signup:
        query.update(screen_hint="signup", prompt="login")
    response = RedirectResponse(endpoint + "?" + urlencode(query), 302, headers=NO_STORE)
    response.set_cookie(FLOW, flow, max_age=600, httponly=True, secure=callback.startswith("https://"),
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
        row = conn.execute("DELETE FROM ffa_flows WHERE id=? AND state_hash=? AND expires>? RETURNING nonce,verifier,return_connect",
                           (_hash(request.cookies.get(FLOW, "")), _hash(state), int(time.time()))).fetchone()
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
    session = secrets.token_urlsafe(32)
    ttl = min(int(tokens.get("expires_in", 300)), 300)
    if ttl <= 0:
        raise HTTPException(401, "FFA 授权已失效")
    with db.connect() as conn:
        conn.execute("DELETE FROM ffa_sessions WHERE id=?", (_hash(request.cookies.get(SESSION, "")),))
        conn.execute("INSERT INTO ffa_sessions VALUES(?,?,?,?,?)",
                     (_hash(session), subject, str(info.get("name") or subject)[:128], access, int(time.time()) + ttl))
    response = RedirectResponse(_path("/api/auth/connect" if row["return_connect"] else "/"), 303, headers=NO_STORE)
    response.delete_cookie(FLOW, path=_path("/api/auth/callback"), secure=callback_url.startswith("https://"), httponly=True)
    response.set_cookie(SESSION, session, max_age=ttl, secure=callback_url.startswith("https://"),
                        httponly=True, samesite="lax", path=_path("/"))
    return response


def _grant_identity(token, *, resolve_name=False):
    service = _config("FFA_SERVICE_ID", "avatar-workshop")
    auth = (service, _config("FFA_SERVICE_SECRET"))
    def call(path, body):
        envelope = _json("POST", _transport() + "/v1/" + path, auth=auth, json=body)
        decision = "active" if path == "introspect" else "allowed"
        payload = envelope.get("result")
        if envelope.get("ok") is not True or not isinstance(payload, dict) or type(payload.get(decision)) is not bool:
            raise HTTPException(503, "FFA Hub 返回无效的授权状态")
        return payload
    grant = call("introspect", {"token": token})
    subject, kind = grant.get("subject", ""), grant.get("principalType")
    if (grant.get("active") is not True or grant.get("issuer") != ISSUER or grant.get("audience") != service
        or not isinstance(subject, str) or not SUBJECT.fullmatch(subject) or not isinstance(grant.get("expiresAt"), int)
        or grant["expiresAt"] <= time.time() * 1000):
        raise HTTPException(401, "工坊 FFA 授权已撤销、过期或受众错误")
    if kind == "bot":
        if (grant.get("isPrimary") is not True or grant.get("botId") != subject or
            not isinstance(grant.get("scope"), list) or "bot:execute" not in grant["scope"]):
            raise HTTPException(403, "需要本工坊获授权的 bot 主运行端")
        result = call("authorize-operation", {"token": token, "action": "bot.execute", "routeEpoch": grant.get("routeEpoch")})
        if result.get("allowed") is not True or result.get("subject") != subject:
            raise HTTPException(403, "bot 运行端授权已变更")
    elif kind != "human" or grant.get("scope") != "login":
        raise HTTPException(403, "需要本工坊的登录授权")
    name = grant.get("displayName")
    if not name and resolve_name:
        # Resolve only the verified token's own subject, never a request-supplied ID.
        envelope = _json("POST", _transport() + "/v1/links", auth=auth, json={"subject": subject})
        account = envelope.get("result")
        if not isinstance(account, dict) or account.get("subject") != subject or account.get("kind") != kind:
            raise HTTPException(503, "FFA Hub 返回无效的账号资料")
        profile = account.get("profile")
        name = profile.get("nickname") if isinstance(profile, dict) else None
        if not isinstance(name, str) or not name.strip():
            raise HTTPException(503, "未能取得 FFA Hub 账号昵称")
    return {"id": subject, "name": str(name or subject)[:128], "kind": kind}


def principal(request: Request):
    authorization = request.headers.get("authorization")
    if authorization is not None:
        match = re.fullmatch(r"Bearer ([A-Za-z0-9_-]{1,2048})", authorization, re.I)
        if not match:
            raise HTTPException(401, "工坊凭证格式无效")
        if match[1].startswith(WORLD_TOKEN) and len(match[1]) == len(WORLD_TOKEN) + 43:
            with db.connect() as conn:
                row = conn.execute("""SELECT s.* FROM ffa_world_tokens t JOIN ffa_sessions s ON s.id=t.session_id
                                    WHERE t.id=? AND min(t.expires,s.expires)>?""",
                                   (_hash(match[1]), int(time.time()))).fetchone()
            profile = _session_principal(row)
            if profile is None:
                raise HTTPException(401, "World 人类授权已失效，请在面板重新连接")
            return profile
        resolve_name = request.url.path.endswith("/api/me") or (
            request.method == "POST" and request.url.path.endswith("/api/packs")
        )
        return _grant_identity(match[1], resolve_name=resolve_name)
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
    if not _oidc_token(row["access_token"], row["subject"]):
        with db.connect() as conn:
            conn.execute("DELETE FROM ffa_sessions WHERE id=?", (row["id"],))
        return None
    return {"id": row["subject"], "name": row["name"], "kind": "human"}


@router.get("/connect", response_class=HTMLResponse)
def connect_page(request: Request):
    # This page links a browser login to one World without returning bearer credentials to JS.
    profile = principal(request) if not request.headers.get("authorization") else None
    if profile:
        controls = """<button id="generate">生成一次性连接码</button>
        <p id="message" role="status"></p><output id="code"></output><script src="connect.js" defer></script>"""
    else:
        controls = '<a href="login?connect=true">使用 FFAHub 登录</a>　<a href="register?connect=true">注册 FFAHub 账号</a>'
    page = """<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>连接本机 World · 形象工坊</title>
    <style>body{max-width:36rem;margin:12vh auto;padding:1.5rem;font:1rem/1.7 system-ui,sans-serif}button,a{font:inherit}
    button{padding:.45rem 1rem;cursor:pointer}output{overflow-wrap:anywhere;font:1.1rem monospace;user-select:all}</style>
    <main><h1>连接本机 World</h1><p>生成连接码后，粘贴到自己的 Cortico 形象工坊 World 面板。连接码两分钟内可使用一次。
    连接使用当前人类账号，最长五分钟，网页退出或 FFA 撤权后立即失效。</p>""" + controls + "</main></html>"
    return HTMLResponse(page, headers={**NO_STORE, "Content-Security-Policy":
                        "default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'"})


@router.get("/connect.js")
def connect_script():
    return Response("""const button=document.querySelector('#generate'), output=document.querySelector('#code'), message=document.querySelector('#message');
let clearCode;
button.addEventListener('click',async()=>{
  button.disabled=true; output.textContent=''; clearTimeout(clearCode);
  try {
    const response=await fetch('world-code',{method:'POST',credentials:'same-origin'});
    if(response.status===401){location.replace('login?connect=true');return;}
    if(!response.ok)throw Error('无法生成连接码，请稍后重试。');
    const {code,expiresAt}=await response.json();
    output.textContent=code; message.textContent='复制下面的连接码。在自己的 World 面板完成兑换。';
    clearCode=setTimeout(()=>{output.textContent='';message.textContent='连接码已到期。'},Math.max(0,expiresAt*1000-Date.now()));
  } catch(error){message.textContent=error.message;} finally{button.disabled=false;}
});""", media_type="application/javascript", headers=NO_STORE)


@router.post("/world-code")
def world_code(request: Request):
    _check_origin(request)
    if request.headers.get("authorization") or not request.cookies.get(SESSION) or not principal(request):
        raise HTTPException(401, "请先在此浏览器使用 FFAHub 登录")
    session = _hash(request.cookies[SESSION])
    code = secrets.token_urlsafe(24)
    now = int(time.time())
    with db.connect() as conn:
        conn.execute("BEGIN IMMEDIATE")
        row = conn.execute("SELECT expires FROM ffa_sessions WHERE id=? AND expires>?",(session,now)).fetchone()
        if not row:
            raise HTTPException(401,"网页会话已过期")
        expires = min(row[0],now+120)
        conn.execute("DELETE FROM ffa_world_codes WHERE session_id=? OR expires<=?",(session,now))
        conn.execute("INSERT INTO ffa_world_codes VALUES(?,?,?)",(_hash(code),session,expires))
    return JSONResponse({"code":code, "expiresAt":expires},headers=NO_STORE)


class WorldExchange(BaseModel):
    code: str = Field(pattern=r"^[A-Za-z0-9_-]{32}$")


@router.post("/world-exchange")
def world_exchange(body: WorldExchange):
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
        conn.execute("INSERT INTO ffa_world_tokens VALUES(?,?,?)",(_hash(token),row["id"],row["expires"]))
    return JSONResponse({"token":token,"expiresAt":row["expires"]},headers=NO_STORE)


def _check_origin(request):
    parsed = urlsplit(_public())
    if request.method not in ("GET", "HEAD", "OPTIONS") and request.headers.get("origin") != f"{parsed.scheme}://{parsed.netloc}":
        raise HTTPException(403, "需要从工坊同源页面执行")


@router.post("/logout")
def logout(request: Request):
    _check_origin(request)
    with db.connect() as conn:
        conn.execute("DELETE FROM ffa_sessions WHERE id=?", (_hash(request.cookies.get(SESSION, "")),))
    response = JSONResponse({"ok": True}, headers=NO_STORE)
    response.delete_cookie(SESSION, path=_path("/"), secure=_public().startswith("https://"), httponly=True)
    return response
