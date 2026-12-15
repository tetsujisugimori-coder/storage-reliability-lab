"""Compare official GitHub and certified Drive originals in memory."""

import hashlib
import io
import json
import runpy
import ssl
import subprocess
import sys
import zipfile
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import HTTPSHandler, build_opener, urlopen


HERE = Path(__file__).resolve().parent
PRIOR = HERE.parent / "stage26-custody"
ACQUIRE = runpy.run_path(str(PRIOR / "acquire-stage3.py"))
HEAD = "c2daa1c8b7fea04b6aac23e1e03d99225345b0aa"
TREE = "721df9b0bf74a12f4829a7cedb4efb0a8d3cbad9"
DEFINITIONS = (
    ("artifact", "ARTIFACT_ENDPOINT", 3336, "9fc7cede34122a8b90ba9f14274fee870355e3259c57e5ce48588a916719bbaf",
     {"core.tap", "sqlite.json", "checkout.txt", "browser.json", "stage2.txt", "stage3.txt", "versions.txt"}),
    ("run", "ATTEMPT_ENDPOINT", 10510, "235f2e584963623e7380c9208369ce9f428f707e524dd29f37fc8c686264aa08",
     {"0_synthetic.txt", "synthetic/system.txt"}),
)


def materialize(reference, size, row):
    uri = urlsplit(reference)
    if uri.scheme != "https" or not uri.hostname or not uri.hostname.endswith(".oaiusercontent.com"):
        raise ValueError("Unexpected Drive connector delivery origin")
    with urlopen(reference, timeout=25, context=ssl.create_default_context()) as response:
        row["driveStatus"] = response.status
        return response.read(size + 1)


def compare(definition, reference, opener, token):
    kind, endpoint, size, sha256, names = definition
    row = {"kind": kind, "started": ACQUIRE["now"](), "status": "HOLD", "http": [], "locationPresent": []}
    try:
        latest_source = ACQUIRE["read_archive"](ACQUIRE[endpoint], opener, token, row)
        certified = materialize(reference, size, row)
        row["bytes"] = len(certified)
        row["sha256"] = hashlib.sha256(certified).hexdigest()
        row["exactGithubDriveComparison"] = latest_source == certified
        if row["bytes"] != size or row["sha256"] != sha256 or not row["exactGithubDriveComparison"]:
            row["status"] = "FAIL" if latest_source is not None else "HOLD"
            return row
        with zipfile.ZipFile(io.BytesIO(certified)) as archive:
            row["crcPass"] = len(archive.infolist()) if archive.testzip() is None else 0
            row["inventoryMatches"] = set(archive.namelist()) == names and len(archive.infolist()) == len(names)
            if kind == "artifact":
                row["checkoutMatches"] = archive.read("checkout.txt").decode("utf-8").split() == [HEAD, TREE]
            else:
                lines = archive.read("0_synthetic.txt").decode("utf-8").splitlines()
                row["checkoutMatches"] = HEAD in lines[168] and TREE in lines[169]
        row["status"] = "PASS" if (row["crcPass"] == len(names) and row["inventoryMatches"] and row["checkoutMatches"]) else "FAIL"
    except (OSError, ValueError, KeyError, IndexError, zipfile.BadZipFile) as error:
        row["errorClass"] = type(error).__name__
    finally:
        row["finished"] = ACQUIRE["now"]()
    return row


def main():
    terminal = runpy.run_path(str(PRIOR / "verify-stage3-drive.py"))
    references = json.loads(terminal["receive_reference"]())
    token = subprocess.check_output(["gh", "auth", "token", "--hostname", "github.com"], encoding="utf-8").strip()
    opener = build_opener(ACQUIRE["NoRedirect"], HTTPSHandler(context=ssl.create_default_context()))
    report = {"specification": "SRL29-JK-JN-READBACK/1", "runId": "SRL29-JN-ORIGIN-DRIVE-01", "started": ACQUIRE["now"](),
              "run": 48804195710, "attempt": 1, "artifactId": 16534685289, "head": HEAD, "tree": TREE,
              "certification": "GPG-DRIVE-LONG-RETENTION-002", "operator": "/root/custody26", "delegateOrigin": "/root",
              "environment": "Galleria Windows Codex Local", "newArchiveCopies": 0, "externalWrites": 0,
              "checks": [compare(definition, references[definition[0]], opener, token) for definition in DEFINITIONS]}
    report["finished"] = ACQUIRE["now"]()
    with (HERE / "JN-Readback.json").open("x", encoding="utf-8") as output:
        json.dump(report, output, indent=2)
    print(json.dumps(report, indent=2))
    return 0 if all(row["status"] == "PASS" for row in report["checks"]) else 1


if __name__ == "__main__":
    sys.exit(main())
