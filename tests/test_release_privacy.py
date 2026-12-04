import os
import json
import re
import secrets
import tarfile
from pathlib import Path

from fastapi.testclient import TestClient

from server.app import app


ROOT = Path(__file__).resolve().parents[1]
SECRET_FILE = re.compile(r"(^|/)(?:\.env(?:\..+)?|credentials\.env|[^/]+\.(?:key|p12|sqlite3?|pem))$", re.I)
KEY_MATERIAL = re.compile(rb"-----BEGIN (?:ENCRYPTED |RSA |EC |OPENSSH )?PRIVATE KEY-----\s+[A-Za-z0-9+/=]{25,}")
PLATFORM_TOKEN = re.compile(rb"\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{60,}|npm_[A-Za-z0-9]{36,})\b")


def check_asset(name, content):
    assert not SECRET_FILE.search(name), name
    assert not KEY_MATERIAL.search(content), name
    assert not PLATFORM_TOKEN.search(content), name


def test_frontend_project_and_installable_package():
    ignore = {".git",".venv","node_modules","__pycache__",".pytest_cache","dist"}
    for directory, children, files in os.walk(ROOT):
        children[:] = [name for name in children if name not in ignore]
        for name in files:
            path = Path(directory)/name
            check_asset(path.relative_to(ROOT).as_posix(),path.read_bytes())
    package = json.loads((ROOT/"package.json").read_text(encoding="utf-8"))
    tgz = ROOT/"dist"/f"{package['name']}-{package['version']}.tgz"
    if not tgz.exists():
        import pytest
        pytest.skip("先运行 npm run pack:world 以验证发行包")
    with tarfile.open(tgz) as archive:
        for member in archive.getmembers():
            if not member.isfile():
                continue
            assert not re.search(r"^package/(?:server|tests?|deploy|web|\.git)/",member.name),member.name
            check_asset(member.name,archive.extractfile(member).read())
    descriptor=(ROOT/"describe.json").read_text(encoding="utf-8")
    assert all(x not in descriptor for x in ("FFA_SERVICE_SECRET","FFA_CLIENT_SECRET","AVATAR_WORKSHOP_TOKEN"))


def test_operator_secrets_absent_from_pages_errors_urls_and_logs(tmp_path,monkeypatch,caplog):
    canaries=[secrets.token_urlsafe(40),secrets.token_urlsafe(40)]
    monkeypatch.setenv("FFA_SERVICE_SECRET",canaries[0])
    monkeypatch.setenv("FFA_CLIENT_SECRET",canaries[1])
    monkeypatch.setenv("FFA_CLIENT_ID","avatar-workshop-web")
    monkeypatch.setenv("WORKSHOP_PUBLIC_URL","https://workshop.example/avatar-workshop")
    monkeypatch.setenv("WORKSHOP_DATA_DIR",str(tmp_path))
    monkeypatch.setattr("server.auth._metadata",lambda:{"authorization_endpoint":"https://ffahub.net/oidc/auth"})
    with TestClient(app,follow_redirects=False) as http:
        paths=["/","/api/health","/api/me","/api/packs","/api/admin/queue",
               "/api/auth/login","/api/auth/register","/api/auth/connect","/api/auth/callback","/api/auth/keepalive",
               "/server/auth.py","/.env","/workshop.sqlite3"]
        responses=[http.get(p) for p in paths]
        responses.append(http.post("/api/auth/world-exchange",json={"code":[canaries[0]]}))
        for response in responses:
            public=response.text+str(dict(response.headers))
            assert all(marker not in public for marker in canaries)
        assert all(r.status_code==404 for r in responses[-4:-1])
        assert all(marker not in caplog.text for marker in canaries)
