"""Offline ClamAV over validated, expanded entries and original previews."""
import ctypes as C
import hashlib
import zipfile
from fastapi import HTTPException
from .malware import EICAR

WINDOW = 32 * 1024**2
OVERLAP = 65536


def load():
    lib=C.CDLL('/opt/avatar-workshop/av/av.so')
    lib.aw_engine.restype=C.c_char_p
    lib.aw_scan.argtypes=[C.c_char_p,C.c_size_t]
    if lib.aw_init():
        raise RuntimeError("signature database unavailable/expired")
    return lib


def scan(lib,folder,count):
    if lib.aw_scan(EICAR,len(EICAR))!=1:
        raise RuntimeError("scanner self-test failed")
    total=0
    def check(fp):
        nonlocal total
        tail=b""
        while data:=fp.read(WINDOW):
            total+=len(data)
            if total>4096*1024**2+9*5*1024**2:
                raise RuntimeError("expanded size exceeded")
            block=tail+data
            rc=lib.aw_scan(block,len(block))
            if rc==1:
                raise HTTPException(422,"本地病毒扫描命中风险，已拒绝送审。")
            if rc!=0:
                raise RuntimeError("antivirus error")
            tail=block[-OVERLAP:]
    with (folder/"archive.zip").open("rb") as stream:
        sha=hashlib.file_digest(stream,"sha256").hexdigest()
        stream.seek(0)
        with zipfile.ZipFile(stream) as z:
            for item in z.infolist():
                if not item.is_dir():
                    with z.open(item) as fp:
                        check(fp)
    for n in range(count):
        with (folder/f"preview-{n}.input").open("rb") as fp:
            check(fp)
    return dict(engine="ClamAV "+lib.aw_engine().decode("ascii"),sha256=sha,
                main=C.c_uint.in_dll(lib,"main_version").value,
                daily=C.c_uint.in_dll(lib,"daily_version").value,
                signatures=C.c_uint.in_dll(lib,"signatures").value,
                bytes=total,window=WINDOW,overlap=OVERLAP)
