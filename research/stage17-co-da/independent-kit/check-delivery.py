"""Compare the delivered Windows package with a separate fixed checkout."""

from argparse import ArgumentParser
from datetime import datetime, timezone
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import platform
import subprocess
from uuid import uuid4
from zipfile import ZipFile


def digest(data):
    return sha256(data).hexdigest()


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("checkout", type=Path)
    parser.add_argument("zipfile", type=Path)
    parser.add_argument("head")
    parser.add_argument("tree")
    parser.add_argument("sha256")
    args = parser.parse_args()
    checkout = args.checkout.resolve(strict=True)

    def git(*options):
        return subprocess.check_output(["git", "-c", "safe.directory=" + checkout.as_posix(),
                                        "-C", str(checkout), *options])

    report = {
        "spec": "SRL17-DA-DELIVERY/1", "runId": "da-zip-" + str(uuid4()), "started": datetime.now(timezone.utc).isoformat(),
        "environment": "Codex Local Windows", "role": "independent Windows reviewer",
        "python": platform.python_version(), "git": git("--version").decode().strip(),
        "head": git("rev-parse", "HEAD").decode().strip(), "tree": git("rev-parse", "HEAD^{tree}").decode().strip(),
    }
    assert report["head"] == args.head and report["tree"] == args.tree
    assert git("status", "--porcelain", "-uno") == b""
    packed = args.zipfile.read_bytes()
    report["zipSha256"] = digest(packed)
    assert report["zipSha256"] == args.sha256
    launcher_names = {"launch-trial.py", "protected_bundle.py", "PROTECTED-TRIAL.md",
                      "START-MEMO-PROTECTED.cmd", "START-MEMO-WINDOWS-17.cmd"}
    receipt_name = "memo-protected-release.json"
    with ZipFile(BytesIO(packed)) as release, ZipFile(BytesIO(git("archive", "--format=zip", args.head))) as revision:
        assert release.testzip() is None
        names = release.namelist()
        assert len(names) == len(set(names))
        assert all(not name.startswith(("/", "\\")) and "\\" not in name and ".." not in name.split("/") for name in names)
        receipt = json.loads(release.read(receipt_name))
        assert (receipt["commit"], receipt["tree"]) == (args.head, args.tree)
        assert receipt["origin"] == "http://127.0.0.1:48722" and receipt["scope"] == "/__memo_daily_trial__/"
        assert set(names) == {receipt_name} | launcher_names | {f"app/{name}" for name in receipt["files"]}
        for source, expected in receipt["files"].items():
            packaged = release.read("app/" + source)
            assert packaged == revision.read(source), source
            assert digest(packaged) == expected, source
        for launcher in launcher_names:
            assert release.read(launcher) == revision.read("tools/windows-daily-trial/" + launcher), launcher
        report["webAssetsByteMatched"] = len(receipt["files"])
        report["launcherAssetsByteMatched"] = len(launcher_names)
        report["zipCrcMatched"] = len(names)
        report["offlineRevision"] = receipt["offlineRevision"]
    report["finished"] = datetime.now(timezone.utc).isoformat()
    report["status"] = "PASS"
    output = Path(__file__).resolve().parent.parent / "evidence" / (report["runId"] + ".json")
    with output.open("x", encoding="utf-8") as file:
        json.dump(report, file, indent=2)
        file.write("\n")
    print(json.dumps(report))


if __name__ == "__main__":
    main()
