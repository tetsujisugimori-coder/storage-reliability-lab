#!/usr/bin/env python3
"""Process-kill fixture for SQLite on a temporary, synthetic database."""
import argparse
import json
import platform
import sqlite3
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory


def state(path):
    with sqlite3.connect(path) as db:
        return db.execute("SELECT generation, body, attachment FROM document").fetchone()


def writer(path, mode):
    db = sqlite3.connect(path, isolation_level=None)
    db.execute("PRAGMA synchronous=FULL")
    if mode in ("atomic", "complete"):
        db.execute("BEGIN IMMEDIATE")
    db.execute("UPDATE document SET generation=1, body='new'")
    if mode == "complete":
        db.execute("UPDATE document SET attachment='new bytes'")
        db.commit()
        return
    print("first-write", flush=True)
    sys.stdin.readline()
    db.execute("UPDATE document SET attachment='new bytes'")
    if mode == "atomic":
        db.commit()


def fixture(mode):
    with TemporaryDirectory(prefix="srl-fault-") as tmp:
        path = Path(tmp, "fixture.db")
        with sqlite3.connect(path) as db:
            journal = db.execute("PRAGMA journal_mode=WAL").fetchone()[0]
            db.execute("CREATE TABLE document(generation INTEGER, body TEXT, attachment TEXT)")
            db.execute("INSERT INTO document VALUES (0, 'old', 'old bytes')")
        command = [sys.executable, __file__, "--writer", str(path), mode]
        if mode == "complete":
            subprocess.run(command, check=True, timeout=10)
        else:
            with subprocess.Popen(command, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True) as child:
                try:
                    import selectors
                    with selectors.DefaultSelector() as probe:
                        probe.register(child.stdout, selectors.EVENT_READ)
                        assert probe.select(timeout=10), "child reached no injection point"
                    assert child.stdout.readline().strip() == "first-write"
                finally:
                    child.kill()
                    child.wait(timeout=10)
        reopened = state(path)
        expected = {"atomic": (0, "old", "old bytes"), "split": (1, "new", "old bytes"),
                    "complete": (1, "new", "new bytes")}[mode]
        assert reopened == expected, (mode, reopened)
        return {"control": mode, "reopened": reopened, "expected": expected, "journal": journal, "result": "PASS"}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--writer", nargs=2)
    options = parser.parse_args()
    if options.writer:
        writer(*options.writer)
    else:
        print(json.dumps({"python": platform.python_version(), "sqlite": sqlite3.sqlite_version,
                          "fault": "OS process kill only", "results": [fixture(mode) for mode in ("complete", "atomic", "split")]}, indent=2))
