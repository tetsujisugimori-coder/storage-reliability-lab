"""Verify two retained Drive objects without materializing a new ZIP on disk."""

import json
import runpy
import sys
from pathlib import Path


HERE = Path(__file__).resolve().parent
WORKSPACE = HERE.parent
PRIOR = runpy.run_path(str(WORKSPACE / "stage27-custody" / "readback.py"))
LOCAL = WORKSPACE / "stage26-custody-local"


def main():
    helpers = runpy.run_path(str(WORKSPACE / "stage26-custody" / "verify-stage3-drive.py"))
    request = json.loads(helpers["receive_reference"]())
    owner = json.loads((LOCAL / "Run-48804195710-attempt1-owner-receipt.json").read_bytes())
    if request["runId"] != owner["fileId"] or request["folderId"] != owner["parentId"]:
        raise SystemExit("Certified folder or saved Run object identity changed")

    definitions = {
        "artifact": ("original-artifact-zip", 3336, "9fc7cede34122a8b90ba9f14274fee870355e3259c57e5ce48588a916719bbaf",
                     "artifact.zip", ["core.tap", "sqlite.json", "checkout.txt", "browser.json",
                                      "stage2.txt", "stage3.txt", "versions.txt"]),
        "run": ("original-run-attempt-log-zip", 10510, "235f2e584963623e7380c9208369ce9f428f707e524dd29f37fc8c686264aa08",
                "run-attempt-logs.zip", ["0_synthetic.txt", "synthetic/system.txt"]),
    }
    report = {"specification": "SRL28-IZ-READBACK/1", "started": PRIOR["now"](), "run": 48804195710,
              "artifactId": 16534685289, "attempt": 1, "head": PRIOR["HEAD"], "tree": PRIOR["TREE"],
              "operator": "/root/custody26", "delegateOrigin": "/root", "host": "Galleria Windows Codex Local",
              "certification": "GPG-DRIVE-LONG-RETENTION-002", "previousRunOwnerReceiptIdentityMatches": True,
              "newArchiveWrites": 0, "driveWrites": 0, "mode": "Drive connector HTTPS in-memory readback",
              "retrieval": [PRIOR["check_archive"](key, request[key], info) for key, info in definitions.items()]}
    report["finished"] = PRIOR["now"]()
    with (HERE / "IZ-Readback.json").open("x", encoding="utf-8") as output:
        json.dump(report, output, indent=2)
    print(json.dumps(report, indent=2))
    return 0 if all(row["status"] == "PASS" for row in report["retrieval"]) else 1


if __name__ == "__main__":
    sys.exit(main())
