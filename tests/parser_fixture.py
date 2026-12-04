"""Synthetic Windows fixtures only. Linux production always runs three isolated processes."""
def run(folder):
    from server import sandbox, scan_worker
    sandbox._prepare(folder)
    result=scan_worker.main(folder,"inspect")
    result["scan"]["antivirus"]=dict(engine="ClamAV test fixture",signatures=1000000,
        sha256=result["sha256"],daily=1,main=1)
    return sandbox.combine(result,scan_worker.main(folder,"image"))
