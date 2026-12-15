"""Build and read back the SRL26 synthetic Windows kit with a fixed product ZIP."""

import hashlib
import json
from pathlib import Path, PurePosixPath
import sys
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo


FIXED_SHA = "0a01a3e51ee050705541787458cd501ba4e199945b42b1515308a2fecbbf1883"


def digest(data):
    return hashlib.sha256(data).hexdigest()


def package(candidate, product, previous_model, output):
    fixed = product.read_bytes()
    if digest(fixed) != FIXED_SHA or len(fixed) != 739_620:
        raise ValueError("Unexpected fixed product ZIP")
    with ZipFile(product) as archive:
        if archive.testzip() is not None or len(archive.namelist()) != 158:
            raise ValueError("Product archive was not fully validated")

    members = {path.relative_to(candidate).as_posix(): path.read_bytes()
               for path in candidate.rglob("*") if path.is_file() and path.name != ".gitattributes"}
    members["reference/stage25-ssi.mjs"] = previous_model.read_bytes()
    members["reference/Memo-Nexus-Windows-23-final.zip"] = fixed
    manifest = {name: digest(value) for name, value in sorted(members.items())}
    members["KIT-SHA256SUMS.txt"] = "".join(f"{sha}  {name}\n" for name, sha in manifest.items()).encode()
    for name in members:
        file = PurePosixPath(name)
        if file.is_absolute() or ".." in file.parts or "__pycache__" in file.parts or file.suffix == ".mp4":
            raise ValueError("Unexpected file in synthetic package")
    with ZipFile(output, "x") as z:
        for name, value in sorted(members.items()):
            info = ZipInfo(name, (2026, 12, 15, 0, 0, 0))
            z.writestr(info, value, compress_type=ZIP_DEFLATED, compresslevel=9)
    with ZipFile(output) as z:
        if z.testzip() is not None or set(z.namelist()) != set(members):
            raise ValueError("Built package inventory or CRC mismatch")
        if any(digest(z.read(name)) != sha for name, sha in manifest.items()):
            raise ValueError("Built package member mismatch")
    return {"bytes": output.stat().st_size, "sha256": digest(output.read_bytes()),
            "crcCount": len(members), "manifestCount": len(manifest), "nestedFixedProductCrc": 158}


if __name__ == "__main__":
    print(json.dumps(package(*(Path(arg) for arg in sys.argv[1:])), indent=2))
