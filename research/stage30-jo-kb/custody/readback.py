"""Read the fixed Stage 3 originals from GitHub and certified Drive in memory."""

import json
import runpy
import ssl
import subprocess
import sys
from pathlib import Path
from urllib.request import HTTPSHandler, build_opener


HERE = Path(__file__).resolve().parent
WORKSPACE = HERE.parent
PRIOR = runpy.run_path(str(WORKSPACE / "stage29-custody" / "evidence-readback.py"))


def main():
    terminal = runpy.run_path(str(WORKSPACE / "stage26-custody" / "verify-stage3-drive.py"))
    references = json.loads(terminal["receive_reference"]())
    token = subprocess.check_output(["gh", "auth", "token", "--hostname", "github.com"], encoding="utf-8").strip()
    acquire = PRIOR["ACQUIRE"]
    opener = build_opener(acquire["NoRedirect"], HTTPSHandler(context=ssl.create_default_context()))
    receipt = {"specification": "SRL30-JY-KB-READBACK/1", "runId": "SRL30-KB-ORIGIN-DRIVE-01",
               "started": acquire["now"](), "run": 48804195710, "attempt": 1, "artifactId": 16534685289,
               "head": PRIOR["HEAD"], "tree": PRIOR["TREE"], "certification": "GPG-DRIVE-LONG-RETENTION-002",
               "operator": "/root/custody26", "delegateOrigin": "/root", "environment": "Galleria Windows Codex Local",
               "archiveCopiesWritten": 0, "externalWrites": 0,
               "checks": [PRIOR["compare"](entry, references[entry[0]], opener, token) for entry in PRIOR["DEFINITIONS"]]}
    receipt["finished"] = acquire["now"]()
    with (HERE / "KB-Readback.json").open("x", encoding="utf-8") as output:
        json.dump(receipt, output, indent=2)
    print(json.dumps(receipt, indent=2))
    return 0 if all(row["status"] == "PASS" for row in receipt["checks"]) else 1


if __name__ == "__main__":
    sys.exit(main())
