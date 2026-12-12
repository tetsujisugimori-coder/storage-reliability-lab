"""Isolated SQLite file observation; does not establish power-loss durability."""
import json, os, sqlite3, subprocess, sys, tempfile
from pathlib import Path

def child(path):
    db = sqlite3.connect(path, isolation_level=None)
    db.execute('BEGIN IMMEDIATE')
    db.execute("INSERT INTO samples VALUES ('unfinished')")
    os._exit(67)

def main():
    observations = []
    with tempfile.TemporaryDirectory(prefix='srl8-sqlite-') as d:
        path = Path(d) / 'synthetic.sqlite'
        db = sqlite3.connect(path, isolation_level=None)
        def record(label):
            files = {}
            for name, p in [('db', path), ('wal', Path(str(path)+'-wal')), ('shm', Path(str(path)+'-shm')), ('journal', Path(str(path)+'-journal'))]:
                files[name] = p.stat().st_size if p.exists() else None
            observations.append({'step': label, 'bytes': files, 'rows': [r[0] for r in db.execute('SELECT value FROM samples')]})
        mode = db.execute('PRAGMA journal_mode=WAL').fetchone()[0]
        if mode.lower() != 'wal':
            raise RuntimeError('WAL unavailable: '+mode)
        db.execute('PRAGMA synchronous=FULL')
        db.execute('PRAGMA wal_autocheckpoint=0')
        db.execute('CREATE TABLE samples(value TEXT NOT NULL)')
        record('表作成')
        db.execute('BEGIN IMMEDIATE')
        db.execute("INSERT INTO samples VALUES ('synthetic-v1')")
        record('書込み・未コミット')
        db.execute('COMMIT')
        record('論理コミット')
        other = sqlite3.connect(path, isolation_level=None, timeout=0.1)
        db.execute('BEGIN IMMEDIATE')
        try:
            other.execute('BEGIN IMMEDIATE')
            raise AssertionError('second writer unexpectedly acquired lock')
        except sqlite3.OperationalError as e:
            if e.sqlite_errorcode != sqlite3.SQLITE_BUSY:
                raise
        finally:
            db.execute('ROLLBACK'); other.close()
        result = subprocess.run([sys.executable, __file__, '--child', str(path)], timeout=10)
        assert result.returncode == 67
        assert db.execute('SELECT value FROM samples').fetchall() == [('synthetic-v1',)]
        record('子プロセス途中終了後')
        checkpoint = db.execute('PRAGMA wal_checkpoint(TRUNCATE)').fetchone()
        record('チェックポイント後')
        db.close()
    print(json.dumps({'schema':'srl8-sqlite-observation-v1','scope':'隔離一時ディレクトリでの実SQLiteファイル試験。物理電源断・媒体永続化は未試験。','sqlite':sqlite3.sqlite_version,'page_size_note':'SQLiteページは論理単位。記録はファイル長でありページ単位の物理書込みではない。','lock':'2番目の書込み開始は SQLITE_BUSY','child_exit':result.returncode,'checkpoint':checkpoint,'observations':observations},ensure_ascii=False,indent=2))

if __name__ == '__main__':
    if len(sys.argv)==3 and sys.argv[1]=='--child':
        child(sys.argv[2])
    else:
        main()
