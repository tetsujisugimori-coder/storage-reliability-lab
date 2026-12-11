#!/usr/bin/env python3
"""Synthetic SQLite snapshot experiment; writes only to a newly created temporary directory."""
import hashlib, json, os, platform, sqlite3, tempfile
from pathlib import Path

def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def main():
    root = Path(tempfile.mkdtemp(prefix='srl-snapshot-synthetic-'))
    db = root / 'synthetic.sqlite'
    with sqlite3.connect(db) as src:
        mode = src.execute('PRAGMA journal_mode=WAL').fetchone()[0]
        src.execute('PRAGMA synchronous=FULL')
        src.execute('CREATE TABLE sample (generation INTEGER, payload TEXT)')
        src.execute('INSERT INTO sample VALUES (?, ?)', (1, 'synthetic data'))
        src.commit()
        pending = root / 'generation-1.pending'
        with sqlite3.connect(pending) as dest:
            src.backup(dest)
    final = root / 'generation-1.sqlite'
    os.replace(pending, final)
    expected = digest(final)
    with sqlite3.connect(final) as check:
        integrity = check.execute('PRAGMA integrity_check').fetchone()[0]
        row = check.execute('SELECT generation, payload FROM sample').fetchone()
    truncated = root / 'truncated-control.bin'
    truncated.write_bytes(final.read_bytes()[:128])
    result = {'scope':'synthetic local filesystem only; no OneDrive, physical power failure, or independent backup', 'platform':platform.platform(), 'python':platform.python_version(), 'sqlite':sqlite3.sqlite_version, 'journal_mode':mode, 'synchronous_requested':'FULL', 'snapshot_size':final.stat().st_size, 'snapshot_sha256':expected, 'restored_query':row, 'integrity_check':integrity, 'truncated_sha256_differs':digest(truncated)!=expected, 'directory':str(root)}
    (root / 'result.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
    print(json.dumps(result,ensure_ascii=False,indent=2))
    return 0 if integrity == 'ok' and row == (1,'synthetic data') and result['truncated_sha256_differs'] else 1
if __name__ == '__main__': raise SystemExit(main())
