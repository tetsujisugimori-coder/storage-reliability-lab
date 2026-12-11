"""Disposable real SQLite files and synthetic sync cases; no account access."""
import sqlite3,os,tempfile,subprocess,sys,json,hashlib
from pathlib import Path
def writer(path):
 c=sqlite3.connect(path);c.execute('BEGIN IMMEDIATE');c.execute("INSERT INTO drafts VALUES('uncommitted')");os._exit(67)
def run():
 with tempfile.TemporaryDirectory(prefix='srl-synthetic-') as d:
  p=Path(d)/'synth.db'; wal=Path(str(p)+'-wal'); c=sqlite3.connect(p,isolation_level=None)
  rows=[]
  def check(n,v):
   rows.append((n,bool(v)));assert v,n
  check('file WAL configured',c.execute('PRAGMA journal_mode=WAL').fetchone()[0]=='wal')
  c.execute('PRAGMA synchronous=FULL'); check('FULL setting',c.execute('PRAGMA synchronous').fetchone()[0]==2)
  c.execute('CREATE TABLE drafts(body TEXT NOT NULL)');c.execute("INSERT INTO drafts VALUES('v1')")
  check('WAL exists with bytes',wal.is_file() and wal.stat().st_size>0)
  x=sqlite3.connect(p,isolation_level=None,timeout=.1)
  c.execute('BEGIN IMMEDIATE');c.execute("INSERT INTO drafts VALUES('not committed')")
  check('other connection reads committed only',x.execute('SELECT * FROM drafts').fetchall()==[('v1',)])
  try: x.execute('BEGIN IMMEDIATE'); locked=False
  except sqlite3.OperationalError as e:locked=e.sqlite_errorcode==sqlite3.SQLITE_BUSY
  check('concurrent second writer busy',locked);c.execute('ROLLBACK')
  check('rollback clears pending row',c.execute('SELECT * FROM drafts').fetchall()==[('v1',)])
  r=subprocess.run([sys.executable,__file__,'child',str(p)],timeout=5)
  check('child terminated before commit',r.returncode==67)
  check('pending row absent after process exit',x.execute('SELECT * FROM drafts').fetchall()==[('v1',)])
  snap=Path(d)/'snapshot.db'; b=sqlite3.connect(snap);c.backup(b);b.close()
  x.close();c.close()
  with sqlite3.connect(p) as z:check('committed row after reopen',z.execute('SELECT * FROM drafts').fetchall()==[('v1',)])
  with sqlite3.connect(snap) as z:
   check('consistent backup db and content',z.execute('PRAGMA integrity_check').fetchone()==('ok',) and z.execute('SELECT * FROM drafts').fetchall()==[('v1',)])
  print(json.dumps({'sqlite':sqlite3.sqlite_version,'scope':'real software, disposable Dot Cloud tmpfs, not SSD/power cut','checks':rows},ensure_ascii=False))
if __name__=='__main__':
 if len(sys.argv)>1 and sys.argv[1]=='child': writer(sys.argv[2])
 else:run()
