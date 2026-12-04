"""Private sandbox entrypoint. Parse untrusted inputs only after isolation is active."""
import hashlib
import json
import re
import stat
import struct
import unicodedata
import zipfile
import zlib
from pathlib import Path

from fastapi import HTTPException
from PIL import Image, ImageOps, UnidentifiedImageError
from starlette.datastructures import UploadFile

from .malware import ArchiveScanner
from .pack_files import covers, inspect_entry

MIB = 1024*1024
CHUNK = 64*1024
PREVIEW_LIMIT = 5*MIB
PLACEHOLDER = Path(__file__).with_name("no-preview.webp").read_bytes()


def _bad(message):
    return HTTPException(422,message)


def _zip_names(infos):
    names = {}
    for entry in infos:
        name = entry.orig_filename
        parts = name.removesuffix("/").split("/")
        if ("\\" in name or "\x00" in name or len(name) > 500 or len(parts) > 32
                or any(part in ("", ".", "..") or part.endswith((" ", "."))
                       or re.search(r'[\x00-\x1f<>:"|?*]', part)
                       or part.split(".")[0].rstrip().upper() in
                       {"CON", "PRN", "AUX", "NUL", "CONIN$", "CONOUT$", "CLOCK$",
                        *(f"{p}{n}" for p in ("COM", "LPT") for n in "123456789¹²³")}
                       for part in parts)):
            raise _bad("ZIP 包含不兼容的文件路径")
        kind = stat.S_IFMT(entry.external_attr >> 16)
        if kind not in (0, stat.S_IFREG, stat.S_IFDIR) or (entry.external_attr & 0x400):
            raise _bad("ZIP 不支持链接或特殊文件")
        if (kind and kind != (stat.S_IFDIR if entry.is_dir() else stat.S_IFREG)) or (entry.is_dir() and entry.file_size):
            raise _bad("ZIP 目录记录无效")
        for depth in range(1, len(parts) + 1):
            spelling = "/".join(parts[:depth])
            key = unicodedata.normalize("NFC", spelling).upper()
            leaf = depth == len(parts)
            is_dir = not leaf or entry.is_dir()
            prior = names.get(key)
            if prior and (prior[0] != spelling or prior[1] != is_dir or (leaf and prior[2])):
                raise _bad("ZIP 中文件名或目录名冲突")
            names[key] = (spelling, is_dir, leaf or bool(prior and prior[2]))


def _check_zip(path,unpacked_limit):
    try:
        with path.open("rb") as fp:
            if fp.read(4) != b"PK\x03\x04":
                raise _bad("需要标准 ZIP 文件，不能包含自解压程序")
            # Bound Python's central-directory parser before constructing ZipInfo objects.
            fp.seek(max(0, path.stat().st_size - 65557))
            tail = fp.read()
            at = tail.rfind(b"PK\x05\x06")
            if at == -1 or len(tail) - at < 22:
                raise _bad("需要完整的 ZIP 归档")
            _, disk, cd_disk, count, total, cd_size, cd_offset, comment = struct.unpack_from("<4s4H2LH", tail, at)
            end = path.stat().st_size - len(tail) + at
            # Python writes ZIP64 for a 2 GiB member. Inspect the real directory and
            # locator before zipfile allocates anything. Reject spans and variable records.
            if end >= 20:
                fp.seek(end-20)
                locator, first_disk, loc, disks = struct.unpack("<4sLQL",fp.read(20))
                if locator == b"PK\x06\x07":
                    if first_disk or disks!=1 or disk or cd_disk or loc+56!=end-20:
                        raise _bad("ZIP64 定位记录无效")
                    fp.seek(loc)
                    sig,n,_,_,disk,cd_disk,count,total,cd_size,cd_offset = struct.unpack("<4sQ2H2L4Q",fp.read(56))
                    if sig!=b"PK\x06\x06" or n!=44:
                        raise _bad("ZIP64 目录无效")
                    end=loc
            if (disk or cd_disk or count != total or not 1 <= total <= 4096 or cd_size > 2*MIB
                    or cd_offset+cd_size!=end or len(tail)-at != 22+comment):
                raise _bad("ZIP 目录过大或无效")
            with zipfile.ZipFile(fp) as z:
                entries = z.infolist()
                if len(entries) != total or not any(not e.is_dir() and e.file_size for e in entries):
                    raise _bad("ZIP 没有有效文件")
                _zip_names(entries)
                if sum(e.file_size for e in entries) > unpacked_limit:
                    raise _bad("ZIP 解压后超过容量上限")
                scanner = ArchiveScanner()
                items = []
                for i,entry in enumerate(entries):
                    if entry.compress_type not in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED) or entry.flag_bits & 1:
                        raise _bad("ZIP 仅支持无密码的 stored/deflated 文件")
                    with z.open(entry) as member:
                        if entry.is_dir():
                            if member.read(1):
                                raise _bad("ZIP 目录记录无效")
                            continue
                        items.append({"id":f"file-{i}","label":entry.filename})
                        first = member.read(CHUNK)
                        inspect_entry(entry.filename, first)
                        scanner.start(entry.filename, entry.file_size)
                        scanner.feed(first)
                        length = len(first)
                        while part := member.read(CHUNK):
                            length += len(part)
                            if length > entry.file_size:
                                raise _bad("ZIP 条目长度不符")
                            scanner.feed(part)
                        if length != entry.file_size:
                            raise _bad("ZIP 条目不完整")
                        scanner.end()
                return items, scanner.result()
    except (zipfile.BadZipFile, OSError, EOFError, zlib.error, ValueError, RuntimeError, struct.error):
        raise _bad("无法验证 ZIP 内容") from None


def _save_preview(upload, path):
    if upload.size is None or not 0 < upload.size <= PREVIEW_LIMIT:
        raise HTTPException(413, "每张预览图最多 5 MiB")
    try:
        with Image.open(upload.file, formats=["PNG", "JPEG", "WEBP"]) as im:
            if im.width * im.height > 12_000_000 or max(im.size) > 8192:
                raise _bad("预览图尺寸过大")
            preview = ImageOps.exif_transpose(im)
            preview.thumbnail((1280, 1280))
            # Reserialization drops untrusted metadata and trailing bytes.
            clean = preview.convert("RGBA" if "A" in preview.getbands() or "transparency" in preview.info else "RGB")
            clean.info.clear()
            with path.open("wb") as output:
                clean.save(output, format="WEBP", quality=82, method=3)
    except (UnidentifiedImageError, Image.DecompressionBombError, OSError, SyntaxError, ValueError):
        raise _bad("无法读取预览图，请使用 PNG、JPEG 或 WebP") from None
    return path.stat().st_size


def _auto_preview(folder):
    # Only automatic candidates may fall back. Explicit invalid previews fail validation.
    path = folder / "preview-0.webp"
    seen = set()
    with zipfile.ZipFile(folder / "archive.zip") as archive:
        for entry in covers(archive):
            if entry.filename in seen or not 0 < entry.file_size <= PREVIEW_LIMIT:
                continue
            seen.add(entry.filename)
            with archive.open(entry) as stream:
                try:
                    return _save_preview(UploadFile(stream, size=entry.file_size), path)
                except HTTPException as error:
                    if error.status_code not in (413,422):
                        raise
    path.write_bytes(PLACEHOLDER)
    return path.stat().st_size


def _digest(path):
    digest=hashlib.sha256()
    with path.open("rb") as fp:
        while part:=fp.read(MIB):
            digest.update(part)
    return digest.hexdigest()


def main(folder:Path,stage="inspect"):
    cfg=folder / "input.json"
    if cfg.stat().st_size > 4096:
        raise _bad("投稿校验参数错误")
    options=json.loads(cfg.read_text(encoding="utf-8"))
    count=options["previewCount"]
    cap,unpacked=options["archiveLimit"],options["unpackedLimit"]
    if (type(count) is not int or not 0<=count<=9 or type(cap) is not int or not 0<cap<=2048*MIB
        or type(unpacked) is not int or not 0<unpacked<=4096*MIB):
        raise _bad("投稿校验参数错误")
    path=folder / "archive.zip"
    size=path.stat().st_size
    if not 0<size<=cap+2048:
        raise _bad("归档大小无效")
    if stage=="inspect":
        files,scan=_check_zip(path,unpacked)
        return dict(name=options["name"],size=size,sha256=_digest(path),files=files,scan=scan)
    if stage!="image":
        raise ValueError()
    sizes, hashes=[],[]
    for i in range(max(1,count)):
        dest=folder / f"preview-{i}.webp"
        if count:
            src=folder / f"preview-{i}.input"
            with src.open("rb") as fp:
                length=_save_preview(UploadFile(fp,size=src.stat().st_size),dest)
        else:
            length=_auto_preview(folder)
        if not 0<length<=PREVIEW_LIMIT:
            raise _bad("处理后的预览图超过大小限制")
        sizes.append(length)
        hashes.append(_digest(dest))
    return dict(previewSizes=sizes,previewHashes=hashes)
