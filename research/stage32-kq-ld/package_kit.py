"""Package Stage 32 from fixed Git objects and read back every archived byte."""

import argparse
import hashlib
import json
from pathlib import Path, PurePosixPath
import subprocess
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo


ROOT = "research/stage32-kq-ld/"
REQUIRED = {"Storage-Lab-32.html", "SRL32-Owner-Static.html", "START-CHECK.cmd", "launch-lab.py",
            "SRL32-Report.md", "SRL32-Independent-Review.md", "SRL32-Restoration-Gate.md",
            "SRL32-Backup-Coverage.md",
            "SRL32-Media-Qualification.md", "qualify_media.py", "SRL32-Stage31-Reconciliation.md", "SRL32-Stop-Final-Generation.md", "SRL32-Next-Approval.md"}


def sha(contents):
    return hashlib.sha256(contents).hexdigest()


def git(repo, *args):
    return subprocess.check_output(["git", "-c", f"safe.directory={repo.as_posix()}", "-C", str(repo), *args])


def from_objects(repo, revision):
    listing = git(repo, "ls-tree", "-r", "-z", revision, "--", ROOT)
    objects = {}
    for row in listing.split(b"\0"):
        if not row:
            continue
        details, location = row.split(b"\t", 1)
        mode, kind, object_id = details.decode().split()
        name = location.decode().removeprefix(ROOT)
        entry = PurePosixPath(name)
        if mode not in {"100644", "100755"} or kind != "blob" or entry.is_absolute() or ".." in entry.parts:
            raise ValueError("Unexpected object in release subtree")
        if name == ".gitattributes":
            continue
        if entry.suffix.lower() in {".mp4", ".png", ".bundle"} or "__pycache__" in entry.parts:
            raise ValueError("Unexpected raw evidence or runtime member")
        objects[name] = (object_id, git(repo, "cat-file", "blob", object_id))
    if not REQUIRED.issubset(objects):
        raise ValueError("Release files missing")
    return objects


def package(repo, revision, destination):
    full_head, tree = git(repo, "show", "-s", "--format=%H%n%T", revision).decode().splitlines()
    objects = from_objects(repo, full_head)
    members = {name: contents for name, (_, contents) in objects.items()}
    members["KIT-GIT-OBJECTS.json"] = (json.dumps({"head": full_head, "tree": tree,
       "contents": {name: {"blob": obj, "sha256": sha(contents)} for name, (obj, contents) in sorted(objects.items())}},
       indent=2) + "\n").encode()
    manifest = {name: sha(contents) for name, contents in sorted(members.items())}
    members["KIT-SHA256SUMS.txt"] = "".join(f"{digest}  {name}\n" for name, digest in manifest.items()).encode()
    with ZipFile(destination, "x") as z:
        for name, contents in sorted(members.items()):
            info = ZipInfo(name, (2026, 12, 17, 0, 0, 0))
            z.writestr(info, contents, compress_type=ZIP_DEFLATED, compresslevel=9)
    with ZipFile(destination) as z:
        if z.testzip() or set(z.namelist()) != set(members):
            raise ValueError("ZIP failed CRC/inventory check")
        if any(z.read(name) != contents for name, contents in members.items()):
            raise ValueError("ZIP failed exact byte readback")
    return {"name": destination.name, "bytes": destination.stat().st_size, "head": full_head,
            "tree": tree, "sha256": sha(destination.read_bytes()), "crcCount": len(members),
            "gitBlobByteMatches": len(objects), "manifestCount": len(manifest)}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("repository", type=Path)
    parser.add_argument("revision")
    parser.add_argument("new_zip", type=Path)
    args = parser.parse_args()
    print(json.dumps(package(args.repository.resolve(strict=True), args.revision, args.new_zip), indent=2))
