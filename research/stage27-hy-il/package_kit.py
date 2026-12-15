"""Build and read back the Stage 27 synthetic Windows archive."""

import hashlib
import json
from pathlib import Path, PurePosixPath
import sys
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo


def sha(data):
    return hashlib.sha256(data).hexdigest()


def make_zip(source, output):
    files = {p.relative_to(source).as_posix(): p.read_bytes() for p in source.rglob("*")
             if p.is_file() and p.name != ".gitattributes"}
    required = {"Storage-Lab-27.html", "SRL27-Owner-Static.html", "START-CHECK.cmd", "launch-lab.py",
                "SRL27-Report.md", "SRL27-Independent-Review.md", "SRL27-Restoration-Gate.md", "HZ-IME-Receipt.json"}
    if not required.issubset(files):
        raise ValueError("Missing deliverables")
    for name in files:
        boundary = PurePosixPath(name)
        if boundary.is_absolute() or ".." in boundary.parts or "__pycache__" in boundary.parts or boundary.suffix in {".mp4", ".png", ".bundle"}:
            raise ValueError("Unexpected private or generated member")
    manifest = {name: sha(data) for name, data in sorted(files.items())}
    files["KIT-SHA256SUMS.txt"] = "".join(f"{digest}  {name}\n" for name, digest in manifest.items()).encode()
    with ZipFile(output, "x") as archive:
        for name, data in sorted(files.items()):
            info = ZipInfo(name, (2026, 12, 16, 0, 0, 0))
            archive.writestr(info, data, compress_type=ZIP_DEFLATED, compresslevel=9)
    with ZipFile(output) as archive:
        if archive.testzip() or set(archive.namelist()) != set(files):
            raise ValueError("Windows kit failed CRC/inventory check")
        if any(sha(archive.read(name)) != digest for name, digest in manifest.items()):
            raise ValueError("Windows kit failed byte readback")
    return dict(bytes=output.stat().st_size, sha256=sha(output.read_bytes()), crcCount=len(files), manifestCount=len(manifest))


if __name__ == "__main__":
    print(json.dumps(make_zip(*(Path(arg) for arg in sys.argv[1:])), indent=2))
