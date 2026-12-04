"""Authenticate only live, service-scoped primary FFA Hub Bot installations."""
import os
import re
import time

import httpx
from fastapi import APIRouter, HTTPException, Request

router = APIRouter(prefix="/api/auth")
ISSUER = "https://ffahub.net"
TRANSPORT = "https://8.148.13.225:8443"
SERVICE_ID = "avatar-workshop"
UPLOAD_ACTION = "avatar-workshop.upload"
SUBJECT = re.compile(r"ffa_[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}")
SESSION = "workshop_ffa_session"  # Retired cookie, never accepted for authentication.


def init_db(conn):
    # Invalidate legacy human sessions/codes including the stored OIDC access tokens.
    # Preserve all business rows, stable author IDs, review history and administrator audit.
    for table in ("ffa_world_codes", "ffa_world_tokens", "ffa_flows", "ffa_sessions"):
        conn.execute(f"DROP TABLE IF EXISTS {table}")


def _config(key, default=""):
    value = os.getenv(key, default).strip()
    if not value:
        raise HTTPException(503, f"工坊尚未配置 {key}")
    return value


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
        if not response.is_success:
            raise HTTPException(503, "FFA Hub 服务端认证失败或暂时不可用")
        result = response.json()
        if not isinstance(result, dict):
            raise ValueError("invalid response")
        return result
    except (httpx.HTTPError, ValueError) as exc:
        raise HTTPException(503, "无法验证 FFA Hub 的响应") from exc


def principal(request: Request, *, for_upload=False):
    authorization = request.headers.get("authorization")
    if authorization is None:
        return None
    # Hub installation bearer is 32 random bytes encoded as unpadded base64url.
    # Legacy ws1_ World tickets and browser cookies cannot establish Bot identity.
    match = re.fullmatch(r"Bearer ([A-Za-z0-9_-]{43})", authorization, re.I)
    if not match:
        raise HTTPException(401, "请提供有效的 FFAHub Bot 安装凭证")
    token = match[1]
    service = _config("FFA_SERVICE_ID", SERVICE_ID)
    if service != SERVICE_ID:
        raise HTTPException(503, "此工坊仅接受 avatar-workshop 服务凭证")
    credentials = (service, _config("FFA_SERVICE_SECRET"))

    def call(path, body):
        envelope = _json("POST", _transport() + "/v1/" + path, auth=credentials, json=body)
        payload = envelope.get("result")
        if envelope.get("ok") is not True or not isinstance(payload, dict):
            raise HTTPException(503, "FFA Hub 返回无效响应")
        return payload

    grant = call("introspect", {"token": token})
    if type(grant.get("active")) is not bool:
        raise HTTPException(503, "FFA Hub 返回无效的授权状态")
    subject = grant.get("subject")
    if (not grant["active"] or grant.get("issuer") != ISSUER or grant.get("audience") != service
        or not isinstance(subject, str) or not SUBJECT.fullmatch(subject)
        or type(grant.get("expiresAt")) is not int or grant["expiresAt"] <= time.time()*1000):
        raise HTTPException(401, "工坊 FFA 授权已撤销、过期或受众错误")
    epoch = grant.get("routeEpoch")
    if (grant.get("principalType") != "bot" or grant.get("isPrimary") is not True or grant.get("botId") != subject
        or type(epoch) is not int or epoch < 0 or grant.get("role") != "connector"
        or not all(isinstance(grant.get(k), str) and grant[k] for k in ("authorizationId","installationId","deviceId"))
        or not isinstance(grant.get("scope"), list) or "bot:execute" not in grant["scope"]):
        raise HTTPException(403, "本工坊仅接受获授权的 FFAHub Bot 主运行端")
    action = UPLOAD_ACTION if for_upload else "bot.execute"
    result = call("authorize-operation", {"token": token, "action": action, "routeEpoch": epoch})
    if type(result.get("allowed")) is not bool:
        raise HTTPException(503, "FFA Hub 返回无效的操作授权")
    if not result["allowed"]:
        if for_upload and result.get("reason") == "unknown_action":
            raise HTTPException(503, "FFAHub 尚未提供此工坊的人类绑定核验，投稿暂未开放")
        if for_upload and result.get("reason") == "human_binding_required":
            raise HTTPException(403, "请先在 FFAHub 将此 Bot 绑定至有效的人类主要管理员")
        raise HTTPException(403, "Bot 操作授权已拒绝或主运行端已变更")
    if (any(result.get(k) != grant[k] for k in ("issuer","audience","subject","botId","principalType","role",
                                                  "authorizationId","installationId","deviceId","expiresAt","scope"))
        or result.get("active") is not True or result.get("isPrimary") is not True
        or type(result.get("routeEpoch")) is not int or result["routeEpoch"] != epoch
        or result["expiresAt"] <= time.time()*1000
        or for_upload and result.get("action") != UPLOAD_ACTION):
        raise HTTPException(503, "FFA Hub 未证实此 Bot 当前安装的操作权限")
    if for_upload:
        # The same HTTP request is checked before reading the multipart stream and again
        # after file validation. A change away and back to this installation changes the epoch.
        runtime = (subject, grant["authorizationId"], grant["installationId"], epoch)
        if getattr(request.state, "upload_runtime", runtime) != runtime:
            raise HTTPException(403, "投稿期间 Bot 主运行端已变更，请重新提交")
        request.state.upload_runtime = runtime
    name = grant.get("displayName")
    if for_upload and getattr(request.state, "name_subject", None) == subject:
        name = request.state.bot_name
    if (not isinstance(name,str) or not name.strip()) and (for_upload or request.url.path.rstrip("/").endswith("/api/me")):
        account = call("links", {"subject": subject})
        if account.get("subject") != subject or account.get("kind") != "bot":
            raise HTTPException(503, "FFA Hub 返回无效的账号资料")
        profile = account.get("profile")
        name = profile.get("nickname") if isinstance(profile, dict) else None
        if not isinstance(name, str) or not name.strip():
            raise HTTPException(503, "未能取得 FFA Hub 账号昵称")
    if for_upload:
        request.state.name_subject, request.state.bot_name = subject, name
    return {"id":subject, "name":(name if isinstance(name,str) and name.strip() else subject)[:128], "kind":"bot"}


# Explicit 410 during migration. No endpoint issues or exchanges human credentials.
@router.get("/login")
@router.get("/register")
@router.get("/callback")
@router.get("/connect")
@router.get("/connect.js")
@router.post("/world-code")
@router.post("/world-exchange")
@router.post("/logout")
def retired():
    raise HTTPException(410, "人类网页登录与连接码入口已关闭，请通过 Cortico World 的 FFAHub Bot 配对功能进入")
