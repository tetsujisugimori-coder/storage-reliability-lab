"""Check the two existing Stage 3 Drive objects in memory from private connector references."""

import datetime as dt
import hashlib
import io
import json
import runpy
import ssl
import sys
import zipfile
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import urlopen


HERE = Path(__file__).resolve().parent
WORKSPACE = HERE.parent
LOCAL = WORKSPACE / "stage26-custody-local"
HEAD = "c2daa1c8b7fea04b6aac23e1e03d99225345b0aa"
TREE = "721df9b0bf74a12f4829a7cedb4efb0a8d3cbad9"


def now():
    return dt.datetime.now(dt.timezone.utc).isoformat()


def check_archive(case, reference, definition):
    label, size, sha256, file, names = definition
    row = {"kind": label, "started": now(), "status": "HOLD"}
    try:
        parts = urlsplit(reference)
        if parts.scheme != "https" or not parts.hostname or not parts.hostname.endswith(".oaiusercontent.com"):
            raise ValueError("Unexpected connector materialization origin")
        with urlopen(reference, timeout=25, context=ssl.create_default_context()) as response:
            row["http"] = response.status
            data = response.read(size + 1)
        row["bytes"] = len(data)
        row["sha256"] = hashlib.sha256(data).hexdigest()
        row["matchesPreviousGitHubOriginal"] = data == (LOCAL / file).read_bytes()
        if len(data) != size or row["sha256"] != sha256 or not row["matchesPreviousGitHubOriginal"]:
            raise ValueError("Unexpected original identity")
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            if sorted(archive.namelist()) != sorted(names) or archive.testzip() is not None:
                raise ValueError("Unexpected archive inventory or CRC")
            row["crcPassed"] = len(names)
            if case == "artifact":
                row["checkoutMatches"] = archive.read("checkout.txt").decode("utf-8").split() == [HEAD, TREE]
            else:
                lines = archive.read("0_synthetic.txt").decode("utf-8").splitlines()
                row["checkoutMatches"] = HEAD in lines[168] and TREE in lines[169]
                row["checkoutLines"] = [169, 170]
        row["status"] = "PASS" if row["checkoutMatches"] else "FAIL"
    except (OSError, ValueError, IndexError, zipfile.BadZipFile) as error:
        row["errorClass"] = type(error).__name__
        row["causeClass"] = type(error.reason).__name__ if hasattr(error, "reason") else None
    row["finished"] = now()
    return row


def main():
    helpers = runpy.run_path(str(WORKSPACE / "stage26-custody" / "verify-stage3-drive.py"))
    receipt = json.loads((LOCAL / "Run-48804195710-attempt1-owner-receipt.json").read_bytes())
    request = json.loads(helpers["receive_reference"]())
    if request["runId"] != receipt["fileId"] or request["folderId"] != receipt["parentId"]:
        raise SystemExit("Certified folder or saved Run object identity changed")
    definitions = {
        "artifact": ("original-artifact-zip", 3336, "9fc7cede34122a8b90ba9f14274fee870355e3259c57e5ce48588a916719bbaf",
                     "artifact.zip", ["core.tap", "sqlite.json", "checkout.txt", "browser.json",
                                      "stage2.txt", "stage3.txt", "versions.txt"]),
        "run": ("original-run-attempt-log-zip", 10510, "235f2e584963623e7380c9208369ce9f428f707e524dd29f37fc8c686264aa08",
                "run-attempt-logs.zip", ["0_synthetic.txt", "synthetic/system.txt"]),
    }
    report = {"specification": "SRL27-IK-READBACK/1", "started": now(), "run": 48804195710,
              "artifact": 16534685289, "attempt": 1, "head": HEAD, "tree": TREE,
              "operator": "/root/custody26", "delegateOrigin": "/root", "host": "Galleria Windows Codex Local",
              "certification": "GPG-DRIVE-LONG-RETENTION-002", "previousRunOwnerReceiptIdentityMatches": True,
              "materialization": "Drive connector, in-memory readback through HTTPS; zero archive writes",
              "retrieval": [check_archive(case, request[case], info) for case, info in definitions.items()]}
    report["finished"] = now()
    with (HERE / "IK-Readback.json").open("x", encoding="utf-8") as output:
        json.dump(report, output, indent=2)
    print(json.dumps(report, indent=2))
    return all(row["status"] == "PASS" for row in report["retrieval"])


if __name__ == "__main__":
    sys.exit(0 if main() else 1)
