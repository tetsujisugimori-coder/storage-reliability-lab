"""Validate preexisting bytes of SRL CI run 48804195710 artifact 16534685289."""

import argparse
import hashlib
import io
import json
import sys
import zipfile
from datetime import datetime, timezone
from pathlib import Path


EXPECTED_SIZE = 3336
EXPECTED_SHA256 = "9fc7cede34122a8b90ba9f14274fee870355e3259c57e5ce48588a916719bbaf"
EXPECTED_ENTRIES = {
    "browser.json", "checkout.txt", "core.tap", "sqlite.json",
    "stage2.txt", "stage3.txt", "versions.txt",
}
EXPECTED_CHECKOUT = (
    "c2daa1c8b7fea04b6aac23e1e03d99225345b0aa",
    "721df9b0bf74a12f4829a7cedb4efb0a8d3cbad9",
)


def inspect(path):
    with path.open("rb") as file:
        raw = file.read(EXPECTED_SIZE + 1)
    if len(raw) != EXPECTED_SIZE:
        raise ValueError("size mismatch")
    if hashlib.sha256(raw).hexdigest() != EXPECTED_SHA256:
        raise ValueError("SHA-256 mismatch")
    with zipfile.ZipFile(io.BytesIO(raw)) as archive:
        if len(archive.infolist()) != len(EXPECTED_ENTRIES) or set(archive.namelist()) != EXPECTED_ENTRIES:
            raise ValueError("ZIP member inventory mismatch")
        if archive.testzip() is not None:
            raise ValueError("ZIP CRC mismatch")
        if tuple(archive.read("checkout.txt").decode("utf-8").splitlines()) != EXPECTED_CHECKOUT:
            raise ValueError("checkout HEAD or tree mismatch")
    return raw


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("direct", type=Path)
    parser.add_argument("baseline", type=Path)
    arguments = parser.parse_args()

    report = {
        "checked_at_utc": datetime.now(timezone.utc).isoformat(),
        "run": 48804195710,
        "artifact_id": 16534685289,
    }
    try:
        first = inspect(arguments.direct)
        previous = inspect(arguments.baseline)
        if first != previous:
            raise ValueError("all-byte comparison failed")
        report.update({
            "verification": "PASS", "size": len(first), "sha256": EXPECTED_SHA256,
            "zip_crc": len(EXPECTED_ENTRIES), "bytes_equal": True,
        })
    except ValueError as error:
        report.update({"verification": "FAIL", "reason": str(error) if type(error) is ValueError else type(error).__name__})
    except OSError:
        report.update({"verification": "HOLD", "reason": "one or both approved inputs could not be read"})
    except zipfile.BadZipFile:
        report.update({"verification": "FAIL", "reason": "ZIP structure could not be verified"})
    print(json.dumps(report, indent=2))
    return report["verification"] != "PASS"


if __name__ == "__main__":
    sys.exit(main())
