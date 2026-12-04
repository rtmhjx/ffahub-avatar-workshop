"""One-way Linux parser process. No fallback to in-process parsing."""
import ctypes as C
import errno
import json
import os
from pathlib import Path
import selectors
import stat
import subprocess
import sys
import time

MIB = 1024 * 1024
WALL = 420
OUTPUT_LIMIT = 16 * MIB


def _prepare(folder):
    # The control file is written by the application, never extracted from the ZIP.
    count = json.loads((folder / "input.json").read_text("utf-8"))["previewCount"]
    if type(count) is not int or not 0 <= count <= 9:
        raise ValueError("invalid preview count")
    for n in range(max(1, count)):
        with (folder / f"preview-{n}.webp").open("xb"):
            pass
    return count


def _receive(p):
    deadline = time.monotonic() + WALL
    data = bytearray()
    with selectors.DefaultSelector() as poll:
        poll.register(p.stdout, selectors.EVENT_READ)
        while True:
            remaining = deadline - time.monotonic()
            if remaining <= 0 or not poll.select(remaining):
                raise TimeoutError()
            part = os.read(p.stdout.fileno(), 65536)
            if not part:
                break
            if len(data) + len(part) > OUTPUT_LIMIT:
                raise ValueError("oversize scan report")
            data.extend(part)
    if p.wait(timeout=max(0,deadline-time.monotonic())) != 0:
        raise ValueError("worker failed")
    return json.loads(data)


def _invoke(folder, count, stage):
    cmd = [sys.executable, "-I", "-B", str(Path(__file__).resolve()), str(count)]
    cmd.append(stage)
    with subprocess.Popen(cmd, cwd=folder, env={"LANG": "C.UTF-8"},
                          close_fds=True, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                          stderr=subprocess.DEVNULL, start_new_session=True) as p:
        try:
            return _receive(p)
        finally:
            if p.poll() is None:
                p.kill()
            p.wait()


def run(folder):
    from fastapi import HTTPException
    try:
        if sys.platform != "linux":
            raise OSError("requires Linux")
        count=_prepare(folder)
        def call(stage):
            reply = _invoke(folder,count,stage)
            if reply.get("status") in (413,422):
                detail = reply.get("detail")
                if not isinstance(detail,str) or len(detail)>1000:
                    raise ValueError("invalid worker error")
                raise HTTPException(reply["status"],detail)
            if reply.get("status") != 200 or not isinstance(reply.get("result"),dict):
                raise ValueError("invalid worker result")
            return reply["result"]
        inspected=call("inspect")
        av=call("av")
        if av["sha256"]!=inspected["sha256"] or not av["engine"].startswith("ClamAV ") or av["signatures"]<1000000:
            raise ValueError("incomplete antivirus report")
        inspected["scan"]["antivirus"]=av
        images=call("image")
        if len(images["previewSizes"])!=max(1,count) or len(images["previewHashes"])!=max(1,count):
            raise ValueError("invalid preview count")
        return combine(inspected,images)
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(503,"隔离扫描未完成，已停止送审。请稍后重试或联系运营者。") from None


def combine(inspected, images):
    # Image decoder output must never override scanner findings.
    items=[{"id":"archive","label":"静态核验整包、内嵌资源和再分发条款，切勿运行包内代码"}]
    for i in range(len(images["previewSizes"])):
        items.append({"id":f"preview-{i}","label":f"预览图 {i + 1}"})
    return dict(name=inspected["name"],sha256=inspected["sha256"],size=inspected["size"],
                scan=inspected["scan"],reviewItems=items+inspected["files"],
                previewSizes=images["previewSizes"],previewHashes=images["previewHashes"])


def _require(result):
    if result < 0:
        raise OSError(C.get_errno(), "isolation failed")
    return result


def _landlock(libc,count,stage):
    # ABI 3 added TRUNCATE. ABI 4 is available on Ubuntu 24.04.
    if os.uname().machine not in ("x86_64","aarch64"):
        raise RuntimeError("unsupported syscall ABI")
    if libc.syscall(444,0,0,1)<3:
        raise RuntimeError("Landlock ABI 3 required")
    class Rule(C.Structure):
        _pack_ = 1
        _fields_ = [("access", C.c_uint64), ("fd", C.c_int32)]
    handled = C.c_uint64((1<<15)-1)
    rules = _require(libc.syscall(444, C.byref(handled), C.sizeof(handled), 0))
    read, write, truncate = 4, 2, 1<<14
    inputs = ["input.json","archive.zip"] + [f"preview-{n}.input" for n in range(count)]
    outputs = [f"preview-{n}.webp" for n in range(max(1,count))]
    if stage!="image":
        outputs=[]
    try:
        for name in inputs + outputs:
            fd = os.open(name,os.O_PATH|os.O_NOFOLLOW|os.O_CLOEXEC)
            try:
                st = os.fstat(fd)
                if not stat.S_ISREG(st.st_mode) or st.st_nlink != 1:
                    raise ValueError("unexpected staging object")
                rule = Rule(read if name in inputs else read|write|truncate, fd)
                _require(libc.syscall(445,rules,1,C.byref(rule),0))
            finally:
                os.close(fd)
        _require(libc.syscall(446,rules,0))
    finally:
        os.close(rules)


def _seccomp(sc):
    # Allow only file/heap operations needed for ZIP, JSON and Pillow. No
    # sockets, process creation, signalling peers, io_uring, ptrace or exec.
    sc.seccomp_init.argtypes = [C.c_uint32]
    sc.seccomp_init.restype = C.c_void_p
    sc.seccomp_syscall_resolve_name.argtypes = [C.c_char_p]
    sc.seccomp_rule_add.argtypes = [C.c_void_p,C.c_uint32,C.c_int,C.c_uint]
    sc.seccomp_load.argtypes = [C.c_void_p]
    sc.seccomp_release.argtypes = [C.c_void_p]
    ctx = sc.seccomp_init(0x50000 | errno.EPERM)
    if not ctx:
        raise RuntimeError("seccomp unavailable")
    names = """read write readv writev pread64 pwrite64 close lseek fstat stat lstat
        newfstatat statx open openat ftruncate brk mmap mprotect munmap mremap madvise
        futex clock_gettime gettimeofday time getpid gettid getrandom
        rt_sigaction rt_sigprocmask rt_sigreturn sigaltstack sched_yield
        restart_syscall exit exit_group""".split()
    try:
        for name in names:
            nr = sc.seccomp_syscall_resolve_name(name.encode("ascii"))
            if nr >= 0:
                _require(sc.seccomp_rule_add(ctx,0x7fff0000,nr,0))
        _require(sc.seccomp_load(ctx))
    finally:
        sc.seccomp_release(ctx)


def _isolate(count,stage):
    import resource
    libc = C.CDLL(None,use_errno=True)
    sc = C.CDLL("libseccomp.so.2",use_errno=True)
    _require(libc.prctl(38,1,0,0,0))  # PR_SET_NO_NEW_PRIVS
    _require(libc.prctl(4,0,0,0,0))   # PR_SET_DUMPABLE
    for key,value in ((resource.RLIMIT_CORE,0),(resource.RLIMIT_CPU,300),
                      (resource.RLIMIT_AS,(2304 if stage=="av" else 300)*MIB),(resource.RLIMIT_NOFILE,64),
                      (resource.RLIMIT_FSIZE,5*MIB)):
        resource.setrlimit(key,(value,value))
    os.nice(10)
    engine=None
    if stage=="av":
        from server.av import load
        engine=load()
    # No descriptors opened by module initialization survive into the parser.
    for fd in os.listdir("/proc/self/fd"):
        if int(fd)>2:
            try:
                os.close(int(fd))
            except OSError:
                pass
    _landlock(libc,count,stage)
    _seccomp(sc)
    return engine


def _probe():
    import socket
    def denied(operation):
        try:
            operation()
        except PermissionError:
            return True
        return False
    return {"readOnly": denied(lambda: open("archive.zip","r+b")),
            "peerFile": denied(lambda: open("../canary","rb")),
            "outside": denied(lambda: open("/etc/passwd","rb")),
            "network": denied(socket.socket),
            "newFile": denied(lambda: open("unexpected","xb")),
            "exec": denied(lambda: os.execve("/bin/true",["true"],{})),
            "cleanEnv": not any(k.startswith("WORKSHOP_") for k in os.environ)}


def _child():
    # python -I excludes the job directory and PYTHONPATH. Load only trusted
    # dependencies before confinement. The worker first sees input after both
    # kernel restrictions are in effect.
    import codecs
    import socket
    from PIL import Image
    from fastapi import HTTPException
    sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
    from server.scan_worker import main
    Image.init()
    for encoding in ("cp437","ascii","utf-8-sig","utf-16","utf-16-le","utf-16-be","latin-1"):
        codecs.lookup(encoding)
    count,stage=int(sys.argv[1]),sys.argv[2]
    engine=_isolate(count,stage)
    try:
        if stage=="--probe":
            result=_probe()
        elif stage=="av":
            from server.av import scan
            result=scan(engine,Path("."),count)
        else:
            result=main(Path("."),stage)
        reply = {"status":200,"result":result}
    except HTTPException as error:
        reply = {"status":error.status_code,"detail":error.detail}
    sys.stdout.buffer.write(json.dumps(reply,ensure_ascii=False,separators=(",",":")).encode("utf-8"))
    sys.stdout.buffer.flush()


if __name__ == "__main__":
    _child()
