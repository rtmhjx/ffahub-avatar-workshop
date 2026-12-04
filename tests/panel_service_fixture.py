import sys,os,socket
import uvicorn
from server import auth,db
from server.app import app

if os.name == 'nt':
    from server import sandbox, scan_worker
    sandbox.run=__import__("runpy").run_path("tests/parser_fixture.py")["run"]

# On Linux only Hub's upstream identity is substituted. All local role, quota, media,
# review, list and download operations use the application and its temporary DB.
def test_principal(request, *, for_upload=False):
    header=request.headers.get("authorization","")
    users={"Bearer ws1_"+"M"*43:("maker","投稿者"), "Bearer ws1_"+"A"*43:("admin","管理员"),
           "Bearer ws1_"+"R"*43:("reviewer","审核员")}
    if header not in users:
        return None
    subject,name=users[header]
    return {"id":subject,"name":name,"kind":"human"}

auth.principal=test_principal
db.initialize()
s=socket.socket()
s.bind(("127.0.0.1",0))
print(s.getsockname()[1],flush=True)
uvicorn.Server(uvicorn.Config(app,log_level="error")).run(sockets=[s])
