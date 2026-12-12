"""Real SQLite on a synthetic temporary database, not an SSD or power-loss test."""
import json, sqlite3, tempfile
from pathlib import Path
from contextlib import closing

def experiment():
    items=[]
    def k(name,ok,**details):
        items.append({"case":name,"status":"PASS" if ok else "FAIL","details":details})
    with tempfile.TemporaryDirectory(prefix="srl11-wal-") as t:
        p=Path(t)/"fixture.sqlite"
        with closing(sqlite3.connect(p,isolation_level=None,timeout=.08)) as a,closing(sqlite3.connect(p,isolation_level=None,timeout=.08)) as b:
            k("WAL mode",a.execute("pragma journal_mode=wal").fetchone()==("wal",))
            a.execute("pragma wal_autocheckpoint=0")
            a.execute("pragma synchronous=full")
            a.execute("create table records(id integer primary key, text text)")
            a.execute("insert into records values(1,'v1')")
            a.execute("pragma wal_checkpoint(TRUNCATE)")
            wal=Path(str(p)+"-wal")
            header=p.read_bytes()[:100]
            want=int.from_bytes(header[16:18],"big") or 65536
            want=65536 if want==1 else want
            k("database header",header.startswith(b"SQLite format 3\x00") and want==a.execute("pragma page_size").fetchone()[0],page_size=want)
            b.execute("begin")
            k("old read snapshot",b.execute("select text from records").fetchone()==("v1",))
            a.execute("begin immediate");a.execute("update records set text='discard'");a.rollback()
            k("abort does not publish",a.execute("select text from records").fetchone()==("v1",))
            a.execute("begin immediate");a.execute("update records set text='v2'");a.commit()
            data=wal.read_bytes()
            framebytes=want+24
            k("real WAL frame(s)",len(data)>=32+framebytes and (len(data)-32)%framebytes==0,wal_bytes=len(data),header=32,frame_bytes=framebytes,frames=(len(data)-32)//framebytes)
            k("reader still sees committed v1",b.execute("select text from records").fetchone()==("v1",))
            b.commit()
            k("new read sees committed v2",b.execute("select text from records").fetchone()==("v2",))
            k("checkpoint",a.execute("pragma wal_checkpoint(TRUNCATE)").fetchone()[0]==0 and wal.stat().st_size==0)
        with closing(sqlite3.connect(p)) as a:
            k("close/reopen",a.execute("select text from records").fetchone()==("v2",) and a.execute("pragma integrity_check").fetchone()==("ok",))
    return items
if __name__=="__main__":
    r=experiment()
    print(json.dumps({"source":"real SQLite temporary filesystem/process only","sqlite":sqlite3.sqlite_version,"checks":r},indent=2))
    raise SystemExit(any(i["status"]=="FAIL" for i in r))
