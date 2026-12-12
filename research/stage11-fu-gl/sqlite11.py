"""SRL11 isolated synthetic SQLite test, no electrical or physical power-cut tests."""
import contextlib, json, os, platform, sqlite3, subprocess, sys, tempfile
from pathlib import Path

@contextlib.contextmanager
def db(path):
    handle=sqlite3.connect(path, timeout=0.1, isolation_level=None)
    try: yield handle
    finally: handle.close()

def value(x):
    return x.execute("SELECT body FROM sample WHERE id=1").fetchone()[0]

def main():
    result=[]
    def ck(case, yes):
        if not yes: raise AssertionError(case)
        result.append(dict(case=case,status="PASS"))
    with tempfile.TemporaryDirectory(prefix="srl11-synthetic-") as tmp:
        p=Path(tmp)/"sample.sqlite";wal=Path(str(p)+"-wal")
        with db(p) as a:
            ck("SQLite WAL actual",a.execute("PRAGMA journal_mode=WAL").fetchone()[0]=="wal")
            a.execute("PRAGMA wal_autocheckpoint=0")
            a.execute("PRAGMA synchronous=FULL")
            a.execute("CREATE TABLE sample(id integer primary key, body text not null)")
            a.execute("INSERT INTO sample values(1, 'synthetic old')")
            a.execute("PRAGMA wal_checkpoint(TRUNCATE)")
            ck("base rows",value(a)=="synthetic old")
            with db(p) as reader:
                reader.execute("BEGIN");before=value(reader)
                a.execute("BEGIN IMMEDIATE")
                a.execute("UPDATE sample SET body='synthetic new'")
                ck("old read with writer active",value(reader)==before)
                with db(p) as second_writer:
                    try:second_writer.execute("BEGIN IMMEDIATE")
                    except sqlite3.OperationalError as err: ck("parallel write refused", "locked" in str(err))
                    else: raise AssertionError("unexpected second writer")
                a.execute("COMMIT")
                ck("committed WAL bytes exist",wal.is_file() and wal.stat().st_size>32)
                ck("old reader after commit",value(reader)==before)
                ck("new read after commit",value(a)=="synthetic new")
                status=a.execute("PRAGMA wal_checkpoint(TRUNCATE)").fetchone()
                ck("checkpoint busy while old reader",status[0]==1)
                reader.execute("ROLLBACK")
            status=a.execute("PRAGMA wal_checkpoint(TRUNCATE)").fetchone()
            ck("checkpoint after release",status[0]==0 and wal.stat().st_size==0)
            a.execute("BEGIN IMMEDIATE");a.execute("UPDATE sample SET body='uncommitted'");a.execute("ROLLBACK")
            ck("rollback restores committed row",value(a)=="synthetic new")
            code="""import os,sqlite3,sys
c=sqlite3.connect(sys.argv[1],isolation_level=None)
c.execute('BEGIN IMMEDIATE');c.execute("UPDATE sample SET body='child not committed'")
os._exit(42)
"""
            child=subprocess.run([sys.executable,"-c",code,str(p)],capture_output=True,timeout=5)
            ck("child abrupt process exit",child.returncode==42)
        with db(p) as b:
            ck("reopen confirmed data after child exit",value(b)=="synthetic new")
            ck("integrity after process exit",b.execute("PRAGMA quick_check").fetchone()==("ok",))
            ck("actual rollback journal mode",b.execute("PRAGMA journal_mode=DELETE").fetchone()[0]=="delete")
            b.execute("BEGIN IMMEDIATE");b.execute("UPDATE sample SET body='rollback journal interval'")
            j=Path(str(p)+"-journal")
            ck("rollback journal bytes exist",j.is_file() and j.stat().st_size>0)
            b.execute("ROLLBACK")
            ck("rollback journal settled",not j.exists() and value(b)=="synthetic new")
    print(json.dumps({"model":"ACTUAL SQLite API, synthetic data only","os":platform.platform(),"python":platform.python_version(),"sqlite":sqlite3.sqlite_version,"hardware_power_loss":"NOT_TESTED","media_identity":"UNKNOWN","operator":"local script","checks":result},indent=2))
if __name__=="__main__":main()
