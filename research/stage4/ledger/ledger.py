"""Synthetic SQLite ledger experiment; local file is not independently trusted."""
import hashlib, json, sqlite3, datetime

class Unknown(Exception): pass

def canonical(value):
    return json.dumps(value, sort_keys=True, separators=(',', ':'), ensure_ascii=False).encode()

def digest(value): return hashlib.sha256(canonical(value)).hexdigest()

def open_ledger(path):
    db=sqlite3.connect(path, timeout=1, isolation_level=None)
    db.execute('PRAGMA journal_mode=WAL')
    db.execute('PRAGMA synchronous=FULL')
    db.execute('CREATE TABLE IF NOT EXISTS entries (dataset TEXT, generation INTEGER, parent INTEGER, content_hash TEXT, payload TEXT, actor TEXT, destination TEXT, committed_at TEXT, PRIMARY KEY(dataset,generation))')
    return db

def commit(db, dataset, expected, payload, actor, destination):
    if not isinstance(payload, dict) or set(payload) != {'body','attachments','collections','tags','metadata'}:
        raise ValueError('complete bundle required')
    try:
        db.execute('BEGIN IMMEDIATE')
        row=db.execute('SELECT generation FROM entries WHERE dataset=? ORDER BY generation DESC LIMIT 1',(dataset,)).fetchone()
        current=row[0] if row else 0
        if current != expected: raise Unknown('generation mismatch')
        gen=current+1
        db.execute('INSERT INTO entries VALUES (?,?,?,?,?,?,?,?)',(dataset,gen,current,digest(payload),canonical(payload).decode(),actor,destination,datetime.datetime.now(datetime.timezone.utc).isoformat()))
        db.commit()
        return gen
    except Exception:
        if db.in_transaction: db.rollback()
        raise

def verify(db,dataset,generation,expected_hash):
    try:
        row=db.execute('SELECT generation,content_hash,payload FROM entries WHERE dataset=? ORDER BY generation DESC LIMIT 1',(dataset,)).fetchone()
        if not row or row[0]!=generation or row[1]!=expected_hash or digest(json.loads(row[2]))!=row[1]: raise Unknown('mismatch or corruption')
        return True
    except (sqlite3.Error,ValueError,TypeError) as exc: raise Unknown('ledger unavailable or corrupt') from exc
