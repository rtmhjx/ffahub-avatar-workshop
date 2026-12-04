import os
from contextlib import asynccontextmanager
from pathlib import Path
from urllib.parse import urlsplit

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from . import auth, catalog, db, media, terms


@asynccontextmanager
async def lifespan(app):
    db.initialize()
    yield


app = FastAPI(title="形象工坊", lifespan=lifespan,docs_url=None,redoc_url=None,openapi_url=None)


@app.exception_handler(RequestValidationError)
async def invalid_input(request, error):
    # Validation errors may include the submitted value (including expired pairing codes).
    errors = [{"loc":issue["loc"],"msg":issue["msg"]} for issue in error.errors()]
    return JSONResponse({"detail":errors},status_code=422)


@app.middleware("http")
async def browser_boundary(request: Request, call_next):
    if request.method not in {"GET","HEAD","OPTIONS"}:
        origin = request.headers.get("origin")
        configured = urlsplit(os.environ.get("WORKSHOP_PUBLIC_URL",""))
        expected = f"{configured.scheme}://{configured.netloc}"
        if ((origin and origin != expected) or request.headers.get("sec-fetch-site") == "cross-site"
                or (request.cookies.get(auth.SESSION) and not origin and request.headers.get("sec-fetch-site") != "same-origin")):
            return JSONResponse({"detail":"请在工坊页面内操作"}, status_code=403)
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options","nosniff")
    response.headers.setdefault("Referrer-Policy","no-referrer")
    if request.url.path.startswith("/api/"):
        response.headers.setdefault("Cache-Control","no-store")
    return response


@app.get("/api/health")
def health():
    with db.connect() as c:
        c.execute("SELECT id FROM worlds LIMIT 1").fetchone()
    return {"ok":True, "service":"avatar-workshop", "marketProtocol":3, "termsVersion":terms.document().version,
            "authConfigured":os.getenv("FFA_SERVICE_ID",auth.SERVICE_ID)==auth.SERVICE_ID and
                os.getenv("FFA_CLIENT_ID")=="avatar-workshop-web" and
                (os.getenv("FFA_WORKSHOP_LOGIN_SESSION")!="1" or bool(os.getenv("FFA_SERVICE_SECRET"))) and
                all(os.getenv(k) for k in ("FFA_CLIENT_SECRET","WORKSHOP_PUBLIC_URL"))}


@app.get("/api/terms")
def submission_terms():
    return terms.document()


app.include_router(auth.router)
app.include_router(media.router)
app.include_router(catalog.router)
app.mount("/", StaticFiles(directory=Path(__file__).resolve().parents[1]/"web",html=True,check_dir=False),name="workshop")
