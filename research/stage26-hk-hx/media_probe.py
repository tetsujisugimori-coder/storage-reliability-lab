"""Exercise files and SQLite with disposable data on the current Windows volume."""

import argparse
from contextlib import closing
from datetime import datetime, timezone
import errno
import hashlib
import hmac
import json
import os
from pathlib import Path
import secrets
import sqlite3
import subprocess
import sys
import tempfile


def stamp():
    return datetime.now(timezone.utc).isoformat()


def record(generation):
    return json.dumps({"document": "synthetic", "generation": generation,
                       "body": f"test generation {generation}", "attachment": [1, 2, 3]},
                      sort_keys=True).encode()


def write_new(path, data, sync=True):
    with path.open("xb") as handle:
        handle.write(data)
        if sync:
            handle.flush()
            os.fsync(handle.fileno())


def signature(data, key):
    return hmac.digest(key, data, "sha256").hex()


def pointer(data, key):
    witness = json.loads(data)
    body = f"{witness['document']}:{witness['generation']}:{hashlib.sha256(data).hexdigest()}".encode()
    return {"generation": witness["generation"], "fingerprint": hashlib.sha256(data).hexdigest(),
            "authentication": signature(body, key)}


def audit(data, observed, trusted, key):
    if trusted is None:
        return "UNKNOWN_WITNESS"
    if json.loads(data)["generation"] < trusted["generation"]:
        return "HOLD_ROLLBACK"
    if observed != trusted or pointer(data, key) != trusted:
        return "HOLD_CONFLICT"
    return "MATCH"


def child(root, case):
    if case in {"file-flush", "file-buffered"}:
        payload = record(2)
        with (root / case).open("xb") as file:
            file.write(payload)
            if case == "file-flush":
                file.flush()
                os.fsync(file.fileno())
            os._exit(73)
    database = sqlite3.connect(root / "store.db", isolation_level=None)
    database.execute("PRAGMA synchronous=FULL")
    database.execute("BEGIN IMMEDIATE")
    database.execute("UPDATE records SET generation=2, contents=?", (record(2),))
    if case == "sqlite-after":
        database.execute("COMMIT")
    os._exit(73)


def run_case(root, name):
    result = subprocess.run([sys.executable, str(Path(__file__).resolve()), "--child", str(root), name],
                            capture_output=True, timeout=12)
    if result.returncode != 73:
        raise RuntimeError(f"Child {name} stopped outside the injected boundary")
    if name.startswith("file-"):
        return len((root / name).read_bytes())
    with closing(sqlite3.connect(root / "store.db")) as connection:
        healthy = connection.execute("PRAGMA quick_check").fetchone()[0] == "ok"
        generation, data = connection.execute("SELECT generation, contents FROM records").fetchone()
        return {"generation": generation, "match": data == record(generation), "quickCheck": healthy}


def run(root):
    root.mkdir(exist_ok=False)
    with closing(sqlite3.connect(root / "store.db")) as connection, connection:
        connection.execute("CREATE TABLE records(generation, contents)")
        connection.execute("INSERT INTO records VALUES(1, ?)", (record(1),))
    cases = []

    def test(name, observed, expected):
        cases.append({"name": name, "observed": observed, "expected": expected,
                      "status": "PASS" if observed == expected else "FAIL"})

    test("buffered write before abrupt exit", run_case(root, "file-buffered"), 0)
    test("file flush and fsync before abrupt exit", run_case(root, "file-flush"), len(record(2)))
    test("SQLite exit before commit", run_case(root, "sqlite-before"),
         {"generation": 1, "match": True, "quickCheck": True})
    test("SQLite exit after commit", run_case(root, "sqlite-after"),
         {"generation": 2, "match": True, "quickCheck": True})

    archive, ledger = root / "archive", root / "witness"
    archive.mkdir()
    ledger.mkdir()
    key = secrets.token_bytes(32)
    for generation in (1, 2):
        data = record(generation)
        write_new(archive / f"generation-{generation}.json", data)
        write_new(ledger / f"floor-{generation}.json", json.dumps(pointer(data, key)).encode())
    old, current = record(1), record(2)
    floor = json.loads((ledger / "floor-2.json").read_bytes())
    fresh = (archive / "generation-2.json").read_bytes()
    test("known generation authenticated readback", audit(fresh, floor, floor, key), "MATCH")
    test("old synchronized data and local receipt", audit(old, pointer(old, key), floor, key), "HOLD_ROLLBACK")
    test("independent witness unavailable", audit(current, floor, None, key), "UNKNOWN_WITNESS")
    test("same-generation data substitution", audit(current + b" ", floor, floor, key), "HOLD_CONFLICT")
    try:
        limit = len(current) - 1
        if len(current) > limit:
            raise OSError(errno.ENOSPC, "synthetic capacity limit")
        write_new(archive / "capacity-candidate", current)
    except OSError as error:
        test("capacity injection retains prior bytes", (error.errno == errno.ENOSPC and
             not (archive / "capacity-candidate").exists() and fresh == (archive / "generation-2.json").read_bytes()), True)
    restored = root / "isolated-readback.json"
    write_new(restored, fresh)
    test("same-host isolated destination restores bytes", restored.read_bytes() == current, True)
    test("previous generation remains auditable", (archive / "generation-1.json").read_bytes() == old, True)
    return cases


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    started = stamp()
    with tempfile.TemporaryDirectory(prefix="srl26-media-", dir=args.output.parent.resolve()) as temp:
        results = run(Path(temp) / "fixture")
    with args.output.open("x", encoding="utf-8") as out:
        json.dump({"schema": "SRL26-HU/1", "start": started, "end": stamp(), "os": sys.platform,
                   "python": sys.version.split()[0], "sqlite": sqlite3.sqlite_version,
                   "scope": "actual local storage and process exit; same physical fault domain; no power loss",
                   "capacityFault": "injected before write", "witnessKey": "ephemeral test-only HMAC key",
                   "cloudSync": "older bytes and local receipt simulated on disk", "results": results}, out, indent=2)
    print(sum(case["status"] == "PASS" for case in results), "/", len(results))
    return int(any(case["status"] != "PASS" for case in results))


if __name__ == "__main__":
    if len(sys.argv) == 4 and sys.argv[1] == "--child":
        child(Path(sys.argv[2]), sys.argv[3])
    else:
        sys.exit(main())
