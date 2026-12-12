"""Independent Windows path-loss controls in a new fixture with no external media."""

from datetime import datetime, timezone
from hashlib import sha256
from pathlib import Path
from uuid import uuid4
import json
import os
import platform
import stat


def fingerprint(path):
    return sha256(path.read_bytes()).hexdigest()


def main():
    if os.name != "nt":
        raise SystemExit("Windows required.")
    base = Path(__file__).resolve().parent.parent
    run = "di-os-" + str(uuid4())
    directory = base / "local-only" / run
    directory.mkdir()
    old = directory / "legacy"
    new = directory / "candidate"
    alternate = directory / "disconnected-candidate"
    old.mkdir()
    new.mkdir()
    old_file = old / "synthetic.md"
    new_file = new / "synthetic.md"
    old_file.write_bytes(b"SRL18 old storage")
    new_file.write_bytes(b"SRL18 synthetic candidate")
    before = fingerprint(new_file)
    started = datetime.now(timezone.utc).isoformat()
    cases = []

    old_file.write_bytes(b"SRL18 late old storage change")
    assert fingerprint(new_file) == before
    cases.append({"case": "distinct physical folders retain candidate", "status": "PASS"})

    new_file.chmod(stat.S_IREAD)
    try:
        with new_file.open("r+b"):
            raise AssertionError("Windows allowed a write handle to the read-only fixture.")
    except PermissionError as error:
        cases.append({"case": "Windows read-only attribute denies a write handle", "status": "PASS", "errno": error.errno})
    finally:
        new_file.chmod(stat.S_IREAD | stat.S_IWRITE)
    assert fingerprint(new_file) == before

    new.rename(alternate)
    try:
        with new_file.open("rb"):
            raise AssertionError("The disconnected path still reaches the archived bytes.")
    except FileNotFoundError as error:
        cases.append({"case": "directory rename makes former capture path unavailable", "status": "PASS",
                      "errno": error.errno})
    assert fingerprint(alternate / "synthetic.md") == before
    assert not new.exists()
    cases.append({"case": "original remains intact at isolated disconnected path", "status": "PASS"})

    # The old writer can still save to its own branch while the destination is unavailable.
    old_file.write_bytes(b"SRL18 delayed synthetic writer")
    alternate.rename(new)
    assert fingerprint(new_file) == before
    assert fingerprint(new_file) != fingerprint(old_file)
    cases.append({"case": "explicit directory reconnection preserves distinct bytes", "status": "PASS"})

    report = {
        "spec": "SRL18-DI-OS-PATH/1", "runId": run, "startedAt": started,
        "finishedAt": datetime.now(timezone.utc).isoformat(), "python": platform.python_version(),
        "windows": platform.version(), "candidateSha256": before,
        "limit": "same Windows principal; dedicated path substitute for SSD disconnection; browser permission separate",
        "cases": cases,
    }
    result = base / "evidence" / (run + ".json")
    with result.open("x", encoding="utf-8") as stream:
        json.dump(report, stream, indent=2)
        stream.write("\n")
    print(run, "PASS", len(cases))


if __name__ == "__main__":
    main()
