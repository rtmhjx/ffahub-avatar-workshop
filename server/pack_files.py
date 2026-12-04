"""Passive file inspection only. Never extract, execute, render HTML or fetch URLs."""
import json
from pathlib import PurePosixPath

from fastapi import HTTPException

# ZIP is the inspectable transport. Operating-system launchers, installers and
# opaque inner archives cannot be reviewed as individual assets. JS, shaders,
# HTML and SVG may be legitimate World assets and must stay inert on the server.
FORBIDDEN = frozenset("""
.exe .dll .com .msi .msix .msixbundle .scr .pif .sys .cpl .hta .lnk .url .reg
.bat .cmd .ps1 .psm1 .vbs .vbe .wsf .wsh .sh .bash .zsh .command .desktop
.so .dylib .binexec .apk .aab .appx .jar .war .class .deb .rpm .pkg .dmg
.zip .rar .7z .tar .tgz .gz .xz .txz .bz2 .tbz2 .lz .lzma .zst .zstd
.cab .iso .wim .asar
""".split())

MAGIC = (
    b"PK\x03\x04", b"PK\x05\x06", b"PK\x07\x08", b"Rar!\x1a\x07",
    b"7z\xbc\xaf\x27\x1c", b"\x1f\x8b\x08", b"\xfd7zXZ\x00", b"\x28\xb5\x2f\xfd",
    b"MSCF", b"MSWIM\x00", b"\x7fELF", b"\xfe\xed\xfa\xce", b"\xce\xfa\xed\xfe",
    b"\xfe\xed\xfa\xcf", b"\xcf\xfa\xed\xfe", b"\xca\xfe\xba\xbe",
    b"L\x00\x00\x00\x01\x14\x02\x00",  # Windows shell link
)
RASTER = {".png", ".jpeg", ".jpg", ".webp"}


def inspect_entry(name, head):
    path = PurePosixPath(name)
    if (path.suffix.lower() in FORBIDDEN or path.name.lower() in FORBIDDEN
        or head.startswith(MAGIC) or head[257:262] == b"ustar"
        or (head.startswith(b"BZh") and head[3:4].isdigit())
        or (head.startswith(b"MZ") and len(head)>=64)):
        raise HTTPException(422, "包内含危险执行文件或嵌套压缩包，请仅打包需要审核的原始素材")


def _thumb(archive, entries, manifest):
    if not 0 < manifest.file_size <= 2*1024*1024:
        return None
    try:
        data = json.loads(archive.read(manifest).decode("utf-8-sig"))
    except (UnicodeError, ValueError, RecursionError):
        return None
    ref = data.get("thumb") if isinstance(data,dict) else None
    if not isinstance(ref,str) or len(ref)>500 or any(ch in ref for ch in "\\:\x00"):
        return None
    ref = ref.removeprefix("./")
    if (any(part in ("", ".", "..") for part in ref.split("/"))
        or PurePosixPath(ref).suffix.lower() not in RASTER):
        return None
    # Exact archive-member lookup. No filesystem, URL, symlink or parent resolution.
    prefix = manifest.filename.rpartition("/")[0]
    return entries.get(f"{prefix}/{ref}" if prefix else ref)


def covers(archive):
    entries = {e.filename:e for e in archive.infolist() if not e.is_dir()
               and "__MACOSX" not in e.filename.split("/") and not PurePosixPath(e.filename).name.startswith("._")}
    logos = [e for e in entries.values() if PurePosixPath(e.filename).name.lower()=="logo.png"]
    roots = [e for e in logos if "/" not in e.filename]
    if len(roots)==1:
        yield roots[0]
    manifests = [e for e in entries.values() if PurePosixPath(e.filename).name=="figure.json"
                 and e.filename.count("/")<=3]
    if len(manifests)==1:
        target = _thumb(archive,entries,manifests[0])
        if target:
            yield target
    if len(logos)==1:
        yield logos[0]
    # Do not guess which texture or animation to publish from a multi-file model.
    if len(entries)==1:
        single = next(iter(entries.values()))
        if PurePosixPath(single.filename).suffix.lower() in RASTER:
            yield single
