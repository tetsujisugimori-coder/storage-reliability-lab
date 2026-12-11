#!/usr/bin/env python3
"""Synthetic process-kill experiment. Never pass paths to existing user data."""
import argparse, datetime, hashlib, json, os, platform, sqlite3, subprocess, sys, uuid
from pathlib import Path

OLD = b'{"generation":105,"text":"synthetic old"}\n'
NEW = b'{"generation":106,"text":"synthetic new"}\n'
METHODS = ('overwrite', 'replace', 'generations', 'journal', 'sqlite-delete', 'sqlite-wal')

def sha(x): return hashlib.sha256(x).hexdigest()
def mark(stage):
    print(stage, flush=True)
    if not sys.stdin.readline(): os._exit(3)
def db(path, method):
    c = sqlite3.connect(path)
    c.execute('PRAGMA journal_mode=' + ('WAL' if method == 'sqlite-wal' else 'DELETE'))
    c.execute('PRAGMA synchronous=FULL')
    return c

def initialize(folder, method):
    folder.mkdir()
    if method.startswith('sqlite-'):
        with db(folder/'data.sqlite', method) as c:
            c.execute('CREATE TABLE records (id INTEGER PRIMARY KEY, payload BLOB NOT NULL)')
            c.execute('INSERT INTO records VALUES (1, ?)', (OLD,))
    elif method == 'generations': (folder/'generation-105.json').write_bytes(OLD)
    else: (folder/'data.json').write_bytes(OLD)

def worker(folder, method):
    mark('before_write')
    if method.startswith('sqlite-'):
        c = db(folder/'data.sqlite', method)
        c.execute('BEGIN IMMEDIATE')
        c.execute('UPDATE records SET payload=? WHERE id=1', (NEW,))
        mark('after_write')
        c.commit()
        mark('after_commit')
        c.close()
    elif method == 'overwrite':
        with open(folder/'data.json', 'wb', buffering=0) as f:
            f.write(NEW)
            mark('after_write')
            os.fsync(f.fileno())
            mark('after_commit')
    else:
        target = {'replace':'pending.tmp', 'generations':'generation-106.json', 'journal':'journal.tmp'}[method]
        with open(folder/target, 'xb', buffering=0) as f:
            f.write(NEW)
            mark('after_write')
            os.fsync(f.fileno())
        if method == 'replace': os.replace(folder/target, folder/'data.json')
        elif method == 'journal': os.replace(folder/target, folder/'journal.committed')
        mark('after_commit')

def inspect(folder, method):
    files = sorted(p.name for p in folder.iterdir() if p.is_file())
    try:
        if method.startswith('sqlite-'):
            c = sqlite3.connect(f'file:{(folder/"data.sqlite").as_posix()}?mode=ro', uri=True)
            result = c.execute('PRAGMA integrity_check').fetchone()[0]
            value = c.execute('SELECT payload FROM records WHERE id=1').fetchone()[0]
            c.close()
            hashes = {'visible': sha(value)}
            return {'integrity_check': result, 'visible': 'old' if value == OLD else 'new' if value == NEW else 'other', 'hashes': hashes, 'files': files}
        hashes = {p.name: sha(p.read_bytes()) for p in sorted(folder.iterdir()) if p.is_file()}
        return {'files': files, 'hashes': hashes}
    except Exception as ex: return {'inspection_error': type(ex).__name__ + ': ' + str(ex), 'files': files}

def run(root):
    result = {'timestamp_utc': datetime.datetime.now(datetime.timezone.utc).isoformat(), 'environment': platform.platform(), 'python': sys.version, 'sqlite': sqlite3.sqlite_version, 'scope': 'synthetic only; process termination, not power loss', 'reference_hashes': {'old':sha(OLD), 'new':sha(NEW)}, 'cases': []}
    for method in METHODS:
        for target in ('before_write','after_write','after_commit'):
            folder = root / (method + '-' + target)
            initialize(folder, method)
            p = subprocess.Popen([sys.executable, __file__, '--worker', str(folder), method], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
            seen = []
            try:
                while True:
                    line = p.stdout.readline().strip()
                    if not line: raise RuntimeError('worker ended before target')
                    seen.append(line)
                    if line == target:
                        p.kill()
                        p.wait(timeout=10)
                        break
                    p.stdin.write('\n'); p.stdin.flush()
                result['cases'].append({'method':method, 'terminated_at':target, 'stages_seen':seen, 'exit_code':p.returncode, 'after_restart_inspection':inspect(folder, method)})
            except Exception as ex:
                p.kill(); p.wait()
                result['cases'].append({'method':method, 'terminated_at':target, 'stages_seen':seen, 'error':str(ex)})
    (root/'results.json').write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding='utf-8')
    print('Results:', root/'results.json')
    print('Cases:', len(result['cases']), '| execution errors:', sum('error' in c for c in result['cases']))
    return 1 if any('error' in c for c in result['cases']) else 0

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--worker', nargs=2, metavar=('DIR','METHOD'), help=argparse.SUPPRESS)
    parser.add_argument('--output-parent', default='.', help='Parent for a newly created unique synthetic test directory')
    a = parser.parse_args()
    if a.worker: worker(Path(a.worker[0]), a.worker[1]); return 0
    parent = Path(a.output_parent).resolve()
    if not parent.is_dir(): parser.error('output parent must already exist')
    root = parent / ('srl-synthetic-' + datetime.datetime.now().strftime('%Y%m%d-%H%M%S') + '-' + uuid.uuid4().hex[:8])
    root.mkdir(exist_ok=False)
    print('New isolated synthetic directory:', root, flush=True)
    return run(root)
if __name__ == '__main__': sys.exit(main())
