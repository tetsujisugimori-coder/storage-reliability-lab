"""Synthetic POSIX external folder observations. The fixture owns its own files."""

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Barrier
from uuid import uuid4
import argparse
import json
import os
import platform


def file_hash(path):
    return sha256(path.read_bytes()).hexdigest()


def write_at(path, data):
    with path.open("wb") as stream:
        stream.write(data)
        stream.flush()
        os.fsync(stream.fileno())


def simultaneous_use(old_file, new_file, old_bytes, new_bytes):
    start = Barrier(2)

    def worker(path, payload):
        stage = path.with_name(f".pending-{uuid4()}")
        write_at(stage, payload)
        start.wait(timeout=8)
        stage.replace(path)

    with ThreadPoolExecutor(max_workers=2) as pool:
        old = pool.submit(worker, old_file, old_bytes)
        new = pool.submit(worker, new_file, new_bytes)
        old.result(timeout=10)
        new.result(timeout=10)


def denied(path, mode, expected):
    try:
        with path.open(mode):
            raise AssertionError(f"{expected.__name__} expected")
    except expected as error:
        return error.errno


def observe(root, cases):
    legacy = root / "legacy"
    candidate = root / "candidate"
    alternate = root / "candidate-relocated"
    shared = root / "shared"
    for directory in (legacy, candidate, shared):
        directory.mkdir()
    old_file = legacy / "synthetic.txt"
    new_file = candidate / "synthetic.txt"
    shared_file = shared / "synthetic.txt"
    old_seed = b"synthetic old generation"
    new_seed = b"synthetic new generation"
    old_update = b"synthetic old late write"
    new_update = b"synthetic new independent write"

    def record(case, **details):
        cases.append({"case": case, "status": "PASS", **details})

    write_at(new_file, new_seed)
    same_seed = file_hash(new_file)
    write_at(old_file, old_seed)
    write_at(old_file, old_update)
    assert file_hash(new_file) == same_seed
    assert file_hash(new_file) != file_hash(old_file)
    record("separate-folders-old-writer-still-writes-old-only", candidateSha256=same_seed, legacySha256=file_hash(old_file))

    write_at(shared_file, new_seed)
    assert file_hash(shared_file) == same_seed
    write_at(shared_file, old_update)
    assert file_hash(shared_file) == file_hash(old_file)
    record("shared-folder-late-old-write-overwrites-new", beforeSha256=same_seed, afterSha256=file_hash(shared_file))

    simultaneous_use(old_file, new_file, old_update, new_update)
    old_hash = sha256(old_update).hexdigest()
    new_hash = sha256(new_update).hexdigest()
    assert file_hash(old_file) == old_hash
    assert file_hash(new_file) == new_hash
    record("simultaneous-different-folders-retain-both", oldSha256=old_hash, newSha256=new_hash)

    simultaneous_use(shared_file, shared_file, old_update, new_update)
    assert file_hash(shared_file) in (old_hash, new_hash)
    record("simultaneous-shared-path-one-winner", winnerSha256=file_hash(shared_file), candidateRetained=file_hash(shared_file) == new_hash)

    candidate.rename(alternate)
    missing = denied(new_file, "rb", FileNotFoundError)
    assert file_hash(alternate / new_file.name) == new_hash
    write_at(old_file, b"synthetic old write while new path missing")
    alternate.rename(candidate)
    assert file_hash(new_file) == new_hash
    record("pathname-disconnected-then-explicitly-reconnected", missingPathErrno=missing, candidateSha256=new_hash)

    new_file.chmod(0o400)
    try:
        no_write = denied(new_file, "r+b", PermissionError)
        assert file_hash(new_file) == new_hash
    finally:
        new_file.chmod(0o600)
    with new_file.open("r+b"):
        assert file_hash(new_file) == new_hash
    record("file-mode-readonly-denies-new-write-open-and-restoring-permission-allows-open", deniedErrno=no_write)

    # A delayed folder writer is a timestamp-independent model of a pending update.
    # The OS does not know the intended migration generation.
    delayed = root / "delayed.txt"
    write_at(delayed, old_seed)
    stale_hash = file_hash(delayed)
    write_at(shared_file, new_update)
    delayed.replace(shared_file)
    assert file_hash(shared_file) == stale_hash
    assert file_hash(new_file) == new_hash
    record("delayed-generation-replaces-shared-path-but-spares-distinct-folder", delayedSha256=stale_hash)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="new JSON receipt")
    options = parser.parse_args()
    if os.name != "posix" or os.geteuid() == 0:
        raise SystemExit("Run as a normal POSIX user in a disposable test environment.")
    report = {
        "format": "SRL19-DV-POSIX/1",
        "runId": str(uuid4()),
        "startedAt": datetime.now(timezone.utc).isoformat(),
        "platform": platform.system(),
        "release": platform.release(),
        "python": platform.python_version(),
        "identity": {"kind": "same non-root principal", "effectiveUid": os.geteuid()},
        "scope": "Fresh POSIX fixture; delayed writer model; no cloud sync, browser picker permissions, physical media, or Windows ACL.",
        "cases": [],
    }
    try:
        with TemporaryDirectory(prefix="srl19-folder-fixture-") as root:
            observe(Path(root), report["cases"])
        report["status"] = "PASS"
    except Exception as error:
        report["status"] = "FAIL"
        report["error"] = f"{type(error).__name__}: {error}"
    report["finishedAt"] = datetime.now(timezone.utc).isoformat()
    with options.output.open("x", encoding="utf-8") as file:
        json.dump(report, file, ensure_ascii=False, indent=2)
        file.write("\n")
    print(report["status"], len(report["cases"]))
    if report["status"] != "PASS":
        raise SystemExit(1)


if __name__ == "__main__":
    main()
