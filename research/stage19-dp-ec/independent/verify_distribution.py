"""Independently verify a Stage 19 synthetic ZIP against a Git object database."""

import argparse
import hashlib
import json
import stat
import subprocess
from datetime import datetime, timezone
from pathlib import Path, PurePosixPath
from zipfile import ZipFile

LAUNCHER_ROOT = "tools/windows-daily-trial/"
LAUNCHERS = {
    "launch-trial.py", "protected_bundle.py", "START-MEMO-PROTECTED.cmd",
    "START-MEMO-WINDOWS-19.cmd", "PROTECTED-TRIAL.md",
}
MANIFEST = "memo-protected-release.json"


def verify(bundle, repository, requested_commit):
    def git(*args):
        return subprocess.check_output(["git", "-C", str(repository), *args])

    commit = git("rev-parse", requested_commit + "^{commit}").decode().strip()
    tree = git("rev-parse", commit + "^{tree}").decode().strip()
    object_format = git("rev-parse", "--show-object-format").decode().strip()
    tracked = {}
    for row in git("ls-tree", "-r", "-z", commit).split(b"\x00"):
        if row:
            identity, name = row.split(b"\t", 1)
            mode, kind, object_id = identity.decode().split()
            if kind == "blob" and mode in {"100644", "100755"}:
                tracked[name.decode()] = object_id

    with ZipFile(bundle) as archive:
        names = archive.namelist()
        assert len(names) == len(set(names)), "Duplicate archive entry."
        for info in archive.infolist():
            filename = info.filename
            path = PurePosixPath(filename)
            assert not path.is_absolute() and path.as_posix() == filename
            assert not ({"..", "."} & set(path.parts)) and "\\" not in filename and ":" not in filename
            assert not stat.S_ISLNK(info.external_attr >> 16)
        assert archive.testzip() is None
        release = json.loads(archive.read(MANIFEST))
        assert release["commit"] == commit and release["tree"] == tree
        declared = release["files"]
        assert {"index.html", "app.js", "offline-worker.js", "offline-shell-manifest.js"} <= declared.keys()
        expected = LAUNCHERS | {MANIFEST} | {"app/" + name for name in declared}
        assert set(names) == expected, "Unexpected or missing archive member."
        for name in names:
            if name == MANIFEST:
                continue
            blob = archive.read(name)
            if name.startswith("app/"):
                source = name[len("app/"):]
                assert hashlib.sha256(blob).hexdigest() == declared[source], name
            else:
                source = LAUNCHER_ROOT + name
            header = b"blob " + str(len(blob)).encode() + b"\x00"
            observed_git_id = hashlib.new(object_format, header + blob).hexdigest()
            assert observed_git_id == tracked[source], name
        return {"status": "PASS", "head": commit, "tree": tree,
                "zipBytes": bundle.stat().st_size, "zipSha256": hashlib.sha256(bundle.read_bytes()).hexdigest(),
                "manifestSha256": hashlib.sha256(archive.read(MANIFEST)).hexdigest(),
                "crcPassed": len(names), "appGitBlobs": len(declared), "launcherGitBlobs": len(LAUNCHERS)}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("bundle", type=Path)
    parser.add_argument("repository", type=Path)
    parser.add_argument("commit")
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    result = verify(args.bundle, args.repository, args.commit)
    result["verifiedAt"] = datetime.now(timezone.utc).isoformat()
    with args.output.open("x", encoding="utf-8") as output:
        json.dump(result, output, indent=2)
        output.write("\n")


if __name__ == "__main__":
    main()
