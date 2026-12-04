"""OPS-01 drill. Run as root on a Linux systemd host with this release's installed runtime."""
import hashlib
import io
import json
import os
import pathlib
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import time
import urllib.request
import uuid
import zipfile

from PIL import Image

src = pathlib.Path(__file__).resolve().parents[1]
suffix = uuid.uuid4().hex[:8]
name = "awdrill-" + suffix
app_unit = name + ".service"
unit_file = pathlib.Path("/etc/systemd/system") / app_unit
state = pathlib.Path("/var/lib") / name
port_socket = __import__("socket").socket()
port_socket.bind(("127.0.0.1", 0))
port = str(port_socket.getsockname()[1])
port_socket.close()
assert os.geteuid() == 0 and not state.exists() and not unit_file.exists()
stage = pathlib.Path(tempfile.mkdtemp(prefix=name+"-", dir="/opt"))
stage.chmod(0o755)
base = stage / "app"
env = stage / "config"
fixture = stage / "input"
events = {}


def run(args, **kwargs):
    return subprocess.run(args, check=True, **kwargs)


def assert_ready():
    for _ in range(40):
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{port}/api/health", timeout=2) as response:
                if json.load(response)["service"] == "avatar-workshop":
                    return
        except OSError:
            pass
        time.sleep(.2)
    raise RuntimeError("isolated health check failed")


def deploy(tag, expect_success=True):
    result = subprocess.run(["bash", str(fixture / "deploy/install.sh"), tag],
                            capture_output=True, text=True)
    if (result.returncode == 0) != expect_success:
        raise RuntimeError(result.stderr[-1500:])
    assert_ready()


def seed(title):
    # Populate the isolated database with real upload, media metadata, and feedback records.
    os.environ["WORKSHOP_DATA_DIR"] = str(state.resolve())
    sys.path.insert(0, str(base / "current"))
    from server import db, media, terms
    from starlette.datastructures import UploadFile
    user = {"id":"drill-artist", "kind":"human", "role":"member"}
    media.current_user = lambda _: user  # Instance-local synthetic identity.
    with db.connect() as conn:
        conn.execute("INSERT OR IGNORE INTO users VALUES(?,?,?,?)", (user["id"],"Drill artist","human","member"))
    image = io.BytesIO()
    Image.new("RGB",(32,32),"green").save(image,format="PNG")
    archive = io.BytesIO()
    with zipfile.ZipFile(archive,"w") as file:
        file.writestr("figure.json",json.dumps({"title":title}))
    pack = uuid.uuid4().hex
    media._reserve_upload(user["id"],pack)
    metadata = media._metadata(json.dumps(dict(title=title,originalAuthor="Drill artist", source="original", terms="fixture",
                                               redistributionConfirmed=True,termsAccepted=True,termsVersion=terms.VERSION,
                                               worlds=["desktop-pet"], tags=["ops"])))
    media._store_submission(pack,None,user,metadata,UploadFile(io.BytesIO(archive.getvalue()),filename="figure.zip"),
                            [UploadFile(io.BytesIO(image.getvalue()),filename="cover.png",size=len(image.getvalue()))])
    with db.connect() as conn:
        conn.execute("UPDATE packs SET status='approved' WHERE id=?", (pack,))
        conn.execute("INSERT INTO pack_likes VALUES(?,?,?)", (pack,user["id"],int(time.time())))
        conn.execute("INSERT INTO comments VALUES(?,?,?,NULL,?,?,0)", (uuid.uuid4().hex,pack,user["id"],title,int(time.time())))


def inventory(directory):
    with sqlite3.connect(directory/"workshop.sqlite3") as conn:
        assert conn.execute("PRAGMA integrity_check").fetchone()[0] == "ok"
        assert not conn.execute("PRAGMA foreign_key_check").fetchall()
        rows = conn.execute("SELECT p.title,m.pack_id,m.sha256 FROM media m JOIN packs p ON p.id=m.pack_id ORDER BY p.title").fetchall()
        for _,pack,digest in rows:
            assert hashlib.sha256((directory/"private-media"/pack/"archive.zip").read_bytes()).hexdigest() == digest
            assert (directory/"private-media"/pack/"preview-0.webp").is_file()
        assert len(rows) == conn.execute("SELECT count(*) FROM comments").fetchone()[0] == conn.execute("SELECT count(*) FROM pack_likes").fetchone()[0]
        return sorted(title for title,_,_ in rows)


try:
    fixture.mkdir()
    (fixture/"deploy").mkdir()
    shutil.copytree(src/"server",fixture/"server",ignore=shutil.ignore_patterns("__pycache__"))
    shutil.copy(src/"requirements.txt",fixture/"requirements.txt")
    (fixture/"web").mkdir()
    # Exercise the production installer with only paths, port and transient unit name relocated.
    repl = {"/opt/avatar-workshop":str(base),"/etc/avatar-workshop":str(env),
            "/var/lib/avatar-workshop":str(state),"avatar-workshop.service":app_unit,
            "User=avatar-workshop":"User="+name,"StateDirectory=avatar-workshop":"StateDirectory="+name,
            "18477":port,"avatar-workshop-deploy.lock":name+".lock"}
    for oldfile,newfile in [("avatar-workshop.service",app_unit),("install.sh","install.sh")]:
        content = (src/"deploy"/oldfile).read_text()
        for before,after in repl.items():
            content = content.replace(before,after)
        (fixture/"deploy"/newfile).write_text(content)
    # Link a read-only installed interpreter; the drill tests deployment and data, not package mirrors.
    system_runtime = pathlib.Path(sys.prefix)
    assert system_runtime != pathlib.Path(sys.base_prefix)
    digest = hashlib.sha256((fixture/"requirements.txt").read_bytes()).hexdigest()[:20]
    (base/"venvs").mkdir(parents=True)
    (base/"venvs"/f"pypi-{sys.implementation.cache_tag}-{digest}").symlink_to(system_runtime)
    assert (system_runtime/".ready").is_file()
    deploy("0.1.0-before")
    seed("before")
    run(["systemctl","stop",app_unit])
    shutil.copytree(state.resolve(),stage/"backup")
    # seed() runs as root for fixture generation; return shared files to the isolated service UID.
    # DynamicUser can be reallocated on restart. systemd owns the StateDirectory recursively.
    run(["systemctl","start",app_unit])
    assert_ready()
    restored = stage/"restored"
    shutil.copytree(stage/"backup",restored)
    events["restoredBackup"] = inventory(restored)
    assert events["restoredBackup"] == ["before"]
    goodunit = fixture/"deploy"/app_unit
    goodunit.write_text(goodunit.read_text().replace("RestartSec=3","RestartSec=4"))
    deploy("0.1.0-upgraded")
    seed("after")
    expected_config = unit_file.read_bytes()
    goodunit.write_text(goodunit.read_text().replace("--no-server-header","--invalid-ops-drill-argument"))
    deploy("0.1.0-failing",expect_success=False)
    assert (base/"current").resolve().name == "0.1.0-upgraded"
    assert unit_file.read_bytes() == expected_config
    events["afterFailedUpgrade"] = inventory(state.resolve())
    assert events["afterFailedUpgrade"] == ["after","before"]
    assert inventory(restored) == ["before"]
    events.update(codeRestored=True,unitConfigRestored=True,healthAfterRollback=200,mediaHashesMatch=True,
                  feedbackAndLikesPreserved=True,fixture="separate loopback systemd unit and SQLite/media root")
    print(json.dumps(events,sort_keys=True))
finally:
    subprocess.run(["systemctl","disable","--now",app_unit],capture_output=True)
    subprocess.run(["systemctl","clean","--what=state",app_unit],capture_output=True)
    unit_file.unlink(missing_ok=True)
    subprocess.run(["systemctl","daemon-reload"],check=False)
    (pathlib.Path("/run/lock")/(name+".lock")).unlink(missing_ok=True)
    shutil.rmtree(stage)
