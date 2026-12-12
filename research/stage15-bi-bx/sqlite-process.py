"""Observe commits when an isolated writer process exits on either side of COMMIT."""
import hashlib
import json
import os
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
import platform
import sqlite3
import subprocess
import sys
import tempfile


def read(path):
    with closing(sqlite3.connect(path)) as connection:
        generation, body, asset = connection.execute("SELECT * FROM sample").fetchone()
        check = connection.execute("PRAGMA quick_check").fetchone()[0]
        return dict(generation=generation, body=body,
                    asset_sha256=hashlib.sha256(asset).hexdigest(), quick_check=check)


def main():
    results = []
    parent = Path(sys.argv[1]).resolve(strict=True)
    with tempfile.TemporaryDirectory(prefix="sqlite-synthetic-", dir=parent) as folder:
        path = Path(folder) / "process.sqlite"
        with closing(sqlite3.connect(path)) as keeper:
            assert keeper.execute("PRAGMA journal_mode=WAL").fetchone() == ("wal",)
            keeper.execute("PRAGMA synchronous=FULL")
            keeper.execute("CREATE TABLE sample (generation INTEGER, body TEXT, attachment BLOB)")
            keeper.execute("INSERT INTO sample VALUES (1, 'srl15-old', X'0102')")
            keeper.commit()
            for commit in (False, True):
                before = read(path)
                child = subprocess.Popen(
                    [sys.executable, "-c", """
import sqlite3, sys, time
db = sqlite3.connect(sys.argv[1], isolation_level=None)
db.execute('PRAGMA synchronous=FULL')
db.execute('BEGIN IMMEDIATE')
db.execute("UPDATE sample SET generation=2, body='srl15-new', attachment=X'0304'")
if sys.argv[2] == 'yes':
    db.execute('COMMIT')
print('ready', flush=True)
time.sleep(15)
""", str(path), "yes" if commit else "no"],
                    stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
                )
                try:
                    assert child.stdout.readline().strip() == "ready"
                finally:
                    child.kill()
                    child.communicate(timeout=5)
                after = read(path)
                assert after["quick_check"] == "ok"
                if commit:
                    assert after == dict(generation=2, body="srl15-new",
                                         asset_sha256=hashlib.sha256(bytes([3, 4])).hexdigest(),
                                         quick_check="ok")
                else:
                    assert after == before
                results.append(dict(case="after-COMMIT" if commit else "before-COMMIT",
                                    child_exit=child.returncode, before=before, after=after))
        assert read(path) == results[-1]["after"]
    print(json.dumps(dict(specification="SRL15-BT-SQLite/1",
                          runId=os.environ.get("SRL15_RUN_ID", "manual"),
                          timestamp=datetime.now(timezone.utc).isoformat(), os=platform.platform(),
                          sqlite=sqlite3.sqlite_version, python=platform.python_version(),
                          data="synthetic", results=results), indent=2))


if __name__ == "__main__":
    main()
