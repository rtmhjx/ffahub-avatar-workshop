"""Run from a disposable Linux test service. Never use a production data directory."""
import hashlib
import io
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import zipfile

from fastapi.testclient import TestClient
from server import auth, db, terms, media, sandbox
from server.app import app
from server.malware import EICAR


def drill(root):
    p=root/"job"
    p.mkdir()
    (root/"canary").write_text("peer")
    (p/"input.json").write_text('{"previewCount":0}')
    (p/"archive.zip").touch()
    sandbox._prepare(p)
    result=sandbox._invoke(p,0,"--probe")["result"]
    assert len(result)>=7 and all(result.values()),result
    print("Kernel denial probes:",result,flush=True)
    os.environ.update(WORKSHOP_DATA_DIR=str(root/"store"),WORKSHOP_PUBLIC_URL="https://testserver",
                      WORKSHOP_BOOTSTRAP_SUBJECT="chief",WORKSHOP_BOOTSTRAP_BOT_SUBJECT="chief",
                      WORKSHOP_EGRESS_KIB_S="0")
    def principal(request,**kwargs):
        uid=request.headers["X-Test"]
        return dict(id=uid,name=uid,kind="bot" if hasattr(db,"upload_user") else "human")
    auth.principal=principal
    with TestClient(app,base_url="https://testserver") as c:
        def op(method,path,who="chief",**kw):
            return c.request(method,"/api/"+path,headers={"X-Test":who},**kw)
        for uid in ["chief","maker","checker"]:
            assert op("GET","me",uid).status_code==200
        def grant(role):
            assert op("PUT","admin/users/checker/role",json={"role":role}).status_code==200
        grant("reviewer")
        def send(name,data):
            meta=dict(title="Asset",description="Fixture",originalAuthor="Author",source="original",terms="CC0",
                      redistributionConfirmed=True,termsAccepted=True,termsVersion=terms.VERSION,worlds=["assets"])
            return op("POST","packs","maker",data={"metadata":json.dumps(meta)},files={"archive":(name,data)})
        rejected=send("test.txt",EICAR)
        assert rejected.status_code==422,rejected.text
        payload=io.BytesIO()
        with zipfile.ZipFile(payload,"w") as z:
            z.writestr("figure.json",json.dumps({"entry":"figure.js","needs":["windows"]}))
            z.writestr("figure.js","export const value=17")
        data=payload.getvalue()
        submitted=send("test.zip",data)
        assert submitted.status_code==201,submitted.text
        pid=submitted.json()["id"]
        path="packs/"+pid
        detail=op("GET",path).json()
        assert detail["reviewProgress"]["required"]==2 and "windows" in json.dumps(detail)
        ids=[x["id"] for x in detail["reviewItems"]]
        def vote(who):
            return op("POST","admin/"+path+"/review",who,json=dict(decision="approve",reviewed=ids,acceptPending=True))
        assert vote("checker").json()["status"]=="pending"
        assert vote("checker").status_code==409
        grant("member")
        grant("reviewer")
        assert vote("chief").json()["status"]=="pending"
        assert op("GET","packs").json()["total"]==0
        arc=media._folder(pid)/"archive.zip"
        arc.write_bytes(b"x"+data[1:])
        assert vote("checker").status_code==409
        assert op("GET",path+"/download").status_code==409
        arc.write_bytes(data)
        assert vote("checker").json()["status"]=="approved"
        assert op("GET",path+"/download").content==data
        preview=media._folder(pid)/"preview-0.webp"
        preview.write_bytes(b"x"+preview.read_bytes()[1:])
        assert op("GET",path+"/previews/0").status_code==409
        with db.connect() as conn:
            evidence=json.loads(conn.execute("select report from pack_scans where pack_id=?",(pid,)).fetchone()[0])
            assert evidence["sha256"]==hashlib.sha256(data).hexdigest()
            print("Engine:",evidence["scan"]["antivirus"],flush=True)
            conn.execute("update packs set title='modified' where id=?",(pid,))
        assert op("GET",path+"/download").status_code==409
        print("Verified signature blocking, review quorum, revocation and tamper checks.")


if __name__=="__main__":
    with TemporaryDirectory() as directory:
        drill(Path(directory))
