"""Process-level tests on temporary synthetic files only. Not a power-cut test."""
import hashlib, json, os, platform, sqlite3, subprocess, sys, tempfile
from pathlib import Path
from contextlib import contextmanager

def sha(b): return hashlib.sha256(b).hexdigest()

@contextmanager
def db(p):
    connection=sqlite3.connect(p, isolation_level=None, timeout=.05)
    try: yield connection
    finally: connection.close()

def child(p, mode):
    with db(p) as c:
        c.execute("PRAGMA synchronous=FULL")
        c.execute("BEGIN IMMEDIATE")
        c.execute("UPDATE notes SET payload='changed'")
        if mode == "commit": c.commit()
        print("READY",flush=True)
        sys.stdin.read()

def main():
    rows=[]
    def ck(name, value):
        rows.append({"test":name,"status":"PASS" if value else "FAIL"})
    with tempfile.TemporaryDirectory(prefix="srl9-synthetic-") as x:
        p=Path(x)/"study.sqlite"
        with db(p) as c:
            ck("wal",c.execute("PRAGMA journal_mode=WAL").fetchone()[0]=="wal")
            c.execute("PRAGMA synchronous=FULL")
            c.execute("CREATE TABLE notes (id INTEGER PRIMARY KEY,payload TEXT NOT NULL)")
            c.execute("INSERT INTO notes VALUES(1,'original')")
            c.execute("BEGIN IMMEDIATE")
            c.execute("UPDATE notes SET payload='temporary'")
            c.rollback()
            ck("rollback",c.execute("SELECT payload FROM notes").fetchone()==("original",))
            c.execute("BEGIN IMMEDIATE")
            try:
                with db(p) as conn2:
                    conn2.execute("UPDATE notes SET payload='conflict'")
            except sqlite3.OperationalError as e: ck("write lock","locked" in str(e))
            else: ck("write lock",False)
            finally: c.rollback()
        for mode, expected in [("open","original"),("commit","changed")]:
            proc=subprocess.Popen([sys.executable,__file__,"--child",str(p),mode],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
            try:
                import threading
                result=[]
                worker=threading.Thread(target=lambda:result.append(proc.stdout.readline()), daemon=True)
                worker.start();worker.join(5)
                ck("child ready "+mode, result==[b"READY\n"] or result==[b"READY\r\n"])
            finally:
                proc.kill()
                proc.communicate(timeout=5)
            with db(p) as c:
                ck("reopen after process kill "+mode,c.execute("SELECT payload FROM notes").fetchone()==(expected,))
                ck("integrity "+mode,c.execute("PRAGMA quick_check").fetchone()==("ok",))
        with db(p) as source,db(Path(x)/"snapshot.sqlite") as dest:
            source.backup(dest)
            ck("backup consistency",dest.execute("SELECT payload FROM notes").fetchone()==("changed",))
            ck("wal checkpoint",source.execute("PRAGMA wal_checkpoint(TRUNCATE)").fetchone()[0]==0)
        content=b"SRL9 NEW SNAPSHOT\x00\r\n"
        target=Path(x)/"stable.dat"; target.write_bytes(b"old")
        temp=Path(x)/"temp.dat"
        with temp.open("xb") as f: f.write(content);f.flush();os.fsync(f.fileno())
        ck("before same-directory replace",target.read_bytes()==b"old")
        os.replace(temp,target)
        ck("re-read all bytes",target.read_bytes()==content and sha(target.read_bytes())==sha(content))
        if os.name=="posix":
            fd=os.open(x,os.O_RDONLY)
            try: os.fsync(fd); ck("directory fsync requested",True)
            except OSError: rows.append({"test":"directory fsync","status":"NOT_TESTED"})
            finally: os.close(fd)
        else: rows.append({"test":"directory fsync","status":"NOT_TESTED"})
    print(json.dumps({"type":"real local file/process, not physical power loss","run_utc":__import__('datetime').datetime.now(__import__('datetime').timezone.utc).isoformat(),"os":platform.platform(),"python":platform.python_version(),"sqlite":sqlite3.sqlite_version,"layers":{"physicalDurability":"NOT_TESTED","accountIndependentRecovery":"NOT_TESTED"},"checks":rows}, indent=2))
    return any(r["status"]=="FAIL" for r in rows)
if __name__=="__main__":
    if len(sys.argv)==4 and sys.argv[1]=="--child": child(*sys.argv[2:])
    else: raise SystemExit(main())
