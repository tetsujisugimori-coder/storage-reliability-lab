"""Synthetic SQLite migration controls only. Never accepts a product path.
Distinct source/target SQLite files. Independent floor is a caller-supplied
known value, not a co-located guarantee. No real backup is read."""
import hashlib, json, sqlite3, base64
from pathlib import Path
class Hold(Exception): pass
def fingerprint(snapshot):
    raw=json.dumps(snapshot,sort_keys=True,separators=(',',':'),ensure_ascii=False).encode()
    return hashlib.sha256(raw).hexdigest()
def connect(path, mode='rw'):
    return sqlite3.connect(Path(path).resolve().as_uri()+'?mode='+mode,uri=True,isolation_level=None)
def init(path):
    path=Path(path)
    if path.exists(): raise Hold('existing destination')
    with path.open('xb'): pass
    with connect(path) as c:
        c.executescript("""PRAGMA journal_mode=WAL;
        CREATE TABLE generation (n INTEGER NOT NULL);
        INSERT INTO generation VALUES(0);
        CREATE TABLE notes(id TEXT PRIMARY KEY,revision INTEGER,body TEXT,deleted INTEGER);
        CREATE TABLE attachments(id TEXT PRIMARY KEY,note TEXT,revision INTEGER,data BLOB);
        CREATE TABLE rescue(id TEXT PRIMARY KEY,body TEXT);
        CREATE TABLE receipt(fingerprint TEXT,generation INTEGER);
        """)
def read(c):
    gens=c.execute('SELECT n FROM generation').fetchall()
    if len(gens)!=1 or type(gens[0][0]) is not int or gens[0][0]<0: raise Hold('invalid generation row')
    gen=gens[0][0]
    notes=c.execute('SELECT id,revision,body,deleted FROM notes ORDER BY id').fetchall()
    attachments=[(i,n,r,base64.b64encode(b).decode()) for i,n,r,b in
        c.execute('SELECT id,note,revision,data FROM attachments ORDER BY id')]
    return {'generation':gen,'notes':[list(n) for n in notes],'attachments':[list(a) for a in attachments]}
def capture(path):
    c=connect(path,'ro')
    try:
        c.execute('BEGIN'); payload=read(c);c.execute('COMMIT')
        return {'payload':payload,'sha256':fingerprint(payload)}
    finally: c.close()
def source_write(path,body,attachment=None,deleted=False):
    c=connect(path)
    try:
        c.execute('BEGIN IMMEDIATE')
        revision=c.execute('SELECT n FROM generation').fetchone()[0]+1
        c.execute('UPDATE generation SET n=?',(revision,))
        c.execute('INSERT OR REPLACE INTO notes VALUES(?,?,?,?)',('n1',revision,body,int(deleted)))
        if attachment is not None:
            c.execute('INSERT OR REPLACE INTO attachments VALUES(?,?,?,?)',('a1','n1',revision,attachment))
        elif deleted:
            c.execute("DELETE FROM attachments WHERE note='n1'")
        else:
            c.execute("UPDATE attachments SET revision=? WHERE note='n1'",(revision,))
        c.execute('COMMIT')
    finally: c.close()
def validate(receipt,floor):
    if not isinstance(receipt,dict) or set(receipt)!={'payload','sha256'}: raise Hold('invalid receipt')
    p=receipt['payload']
    if type(p) is not dict or set(p)!={'generation','notes','attachments'}: raise Hold('invalid snapshot schema')
    if type(floor) is not int or floor<0 or type(p['generation']) is not int: raise Hold('invalid independent floor or generation type')
    if p['generation']<floor: raise Hold('below independent floor')
    if type(receipt['sha256']) is not str or fingerprint(p)!=receipt['sha256']: raise Hold('fingerprint mismatch')
    if type(p['notes']) is not list or type(p['attachments']) is not list: raise Hold('invalid rows')
    for row in p['notes']:
        if type(row) is not list or len(row)!=4: raise Hold('invalid note row')
        i,r,b,d=row
        if type(i) is not str or not i or type(r) is not int or not 1<=r<=p['generation'] or type(b) is not str or type(d) is not int or d not in (0,1): raise Hold('invalid note type')
    for row in p['attachments']:
        if type(row) is not list or len(row)!=4: raise Hold('invalid attachment row')
        i,n,r,b=row
        if type(i) is not str or not i or type(n) is not str or type(r) is not int or not 1<=r<=p['generation'] or type(b) is not str: raise Hold('invalid attachment type')
    notes={r[0]:r for r in p['notes']}
    if len(notes)!=len(p['notes']) or len({a[0] for a in p['attachments']})!=len(p['attachments']):
        raise Hold('duplicate ID')
    for i,n,r,b in p['attachments']:
        if n not in notes or notes[n][3] or notes[n][1]!=r: raise Hold('attachment generation inconsistency')
        try:
            if base64.b64encode(base64.b64decode(b,validate=True)).decode()!=b: raise ValueError('noncanonical')
        except Exception: raise Hold('invalid attachment bytes') from None
    return p
def migrate(source,target,receipt,known_floor,rescue=None,fault=None):
    if Path(source).resolve()==Path(target).resolve() or Path(source).samefile(target): raise Hold('shared source target')
    payload=validate(receipt,known_floor)
    src=connect(source);dst=connect(target)
    try:
        # A lock prevents concurrent source writes between final generation check
        # and destination commit; old writes AFTER release remain possible but
        # cannot modify a distinct destination. This is not a distributed commit.
        src.execute('BEGIN IMMEDIATE')
        if fingerprint(read(src))!=receipt['sha256']: raise Hold('source changed since capture')
        dst.execute('BEGIN IMMEDIATE')
        if dst.execute('SELECT COUNT(*) FROM receipt').fetchone()[0]: raise Hold('target already has a receipt')
        if (read(dst)!={'generation':0,'notes':[],'attachments':[]} or dst.execute('SELECT COUNT(*) FROM rescue').fetchone()[0]):
            raise Hold('target not empty')
        dst.executemany('INSERT INTO notes VALUES(?,?,?,?)',payload['notes'])
        if fault=='after-notes': raise Hold('injected interruption')
        dst.executemany('INSERT INTO attachments VALUES(?,?,?,?)',
            [(i,n,r,base64.b64decode(b,validate=True)) for i,n,r,b in payload['attachments']])
        dst.execute('UPDATE generation SET n=?',(payload['generation'],))
        if rescue: dst.execute('INSERT INTO rescue VALUES(?,?)',rescue)
        if fingerprint(read(dst))!=receipt['sha256']: raise Hold('destination readback mismatch')
        dst.execute('INSERT INTO receipt VALUES(?,?)',(receipt['sha256'],payload['generation']))
        if fault=='before-commit': raise Hold('injected interruption')
        dst.execute('COMMIT')
        if fault=='after-commit': raise Hold('acknowledgement lost; inspect receipt before retry')
    finally:
        if dst.in_transaction: dst.execute('ROLLBACK')
        if src.in_transaction: src.execute('ROLLBACK')
        src.close();dst.close()
    return capture(target)
