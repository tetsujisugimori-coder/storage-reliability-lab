"""Assemble the Windows kit from a fixed public-ready research tree."""

import argparse
import hashlib
import json
from pathlib import Path, PurePosixPath
from zipfile import ZIP_DEFLATED, ZipFile


FIXED_PRODUCT = "Memo-Nexus-Windows-23-final.zip"
FIXED_BYTES = 739_620
FIXED_SHA = "0a01a3e51ee050705541787458cd501ba4e199945b42b1515308a2fecbbf1883"
OLDER_FILES = ("compare-snapshots.py", "check-delta.py")
OLDER_FOLDERS = ("cutover", "draft-review")


def content(path):
    if not path.is_file() or path.is_symlink():
        raise ValueError(f"Expected ordinary source file: {path.name}")
    return path.read_bytes()


def sha(data):
    return hashlib.sha256(data).hexdigest()


def package(candidate, product, destination):
    research = candidate / "research" / "stage24-gg-gv"
    prior = candidate / "research" / "stage23-fr-gf"
    fixed = content(product)
    if product.name != FIXED_PRODUCT or len(fixed) != FIXED_BYTES or sha(fixed) != FIXED_SHA:
        raise ValueError("Wrong fixed Memo-Nexus ZIP")
    with ZipFile(product) as inner:
        if inner.testzip() or len(inner.infolist()) != 158:
            raise ValueError("Fixed Memo-Nexus ZIP failed CRC/inventory check")
    members = {p.relative_to(research).as_posix(): content(p) for p in research.rglob("*")
               if p.is_file() and p.name != ".gitattributes"}
    for name in OLDER_FILES:
        members[f"stage23-reference/{name}"] = content(prior / name)
    for folder in OLDER_FOLDERS:
        for p in (prior / folder).rglob("*"):
            if p.is_file():
                members[f"stage23-reference/{p.relative_to(prior).as_posix()}"] = content(p)
    members[FIXED_PRODUCT] = fixed
    for name in members:
        path = PurePosixPath(name)
        if path.is_absolute() or ".." in path.parts or "__pycache__" in path.parts or name.endswith(".pyc"):
            raise ValueError("Unexpected path in kit input")

    hashes = {name: sha(payload) for name, payload in sorted(members.items())}
    members["KIT-SHA256SUMS.txt"] = "".join(f"{digest}  {name}\n" for name, digest in hashes.items()).encode()
    with ZipFile(destination, "x", compression=ZIP_DEFLATED, compresslevel=9) as archive:
        for name, data in sorted(members.items()):
            archive.writestr(name, data)
    with ZipFile(destination) as archive:
        if archive.testzip() or set(archive.namelist()) != set(members):
            raise ValueError("Output ZIP failed CRC/inventory check")
        if any(sha(archive.read(name)) != sha(data) for name, data in members.items()):
            raise ValueError("Output ZIP failed byte readback")
    return {"specification": "SRL24-WINDOWS-ZIP/1", "bytes": destination.stat().st_size,
            "sha256": sha(content(destination)), "crcPassed": len(members), "membersMatch": len(members),
            "fixedProduct": {"bytes": len(fixed), "sha256": sha(fixed), "crcPassed": 158}}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("candidate", type=Path)
    parser.add_argument("fixed_product", type=Path)
    parser.add_argument("new_zip", type=Path)
    args = parser.parse_args()
    print(json.dumps(package(args.candidate, args.fixed_product, args.new_zip), indent=2))


if __name__ == "__main__":
    main()
