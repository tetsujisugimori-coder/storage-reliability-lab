"""Synthetic originals only. An injected trusted tip is an assumption, not authority."""
import hashlib
import json
import os
import sqlite3
import tempfile
from contextlib import contextmanager
from pathlib import Path

class Hold(RuntimeError):
    pass

def digest(data):
    return hashlib.sha256(data).hexdigest()

def token(doc, g, body_hash, parent, provenance):
    return digest(json.dumps([doc, g, body_hash, parent, provenance],
                             ensure_ascii=False, separators=(',', ':')).encode())

@contextmanager
def transaction(path):
    db = sqlite3.connect(path, isolation_level=None, timeout=3)
    try:
        db.execute("PRAGMA synchronous=FULL")
        db.execute("BEGIN IMMEDIATE")
        yield db
        db.commit()
    except BaseException:
        db.rollback()
        raise
    finally:
        db.close()

class Lab:
    def __init__(self, store, witness):
        self.store, self.witness = Path(store).absolute(), Path(witness).absolute()
        if (self.store.resolve() == self.witness.resolve() or
                (self.store.exists() and self.witness.exists() and
                 self.store.samefile(self.witness))):
            raise Hold("witness must not share the database file")
        with transaction(self.store) as d:
            d.execute("""CREATE TABLE IF NOT EXISTS original(
                doc TEXT, g INTEGER, body BLOB, token TEXT UNIQUE,
                parent TEXT, provenance TEXT, state TEXT, PRIMARY KEY(doc,g))""")
        with transaction(self.witness) as d:
            d.execute("""CREATE TABLE IF NOT EXISTS journal(
                doc TEXT, g INTEGER, body_hash TEXT, token TEXT UNIQUE,
                parent TEXT, provenance TEXT, PRIMARY KEY(doc,g))""")

    def observe(self, doc):
        if not self.witness.is_file():
            raise Hold("UNKNOWN: witness unavailable")
        try:
            with sqlite3.connect(self.witness.as_uri()+"?mode=ro", uri=True) as d:
                rows = d.execute("""SELECT g,body_hash,token,parent,provenance
                                    FROM journal WHERE doc=? ORDER BY g""",(doc,)).fetchall()
        except sqlite3.Error as e:
            raise Hold("UNKNOWN: witness unreadable") from e
        parent = ""
        for index, (g, bh, t, p, who) in enumerate(rows, 1):
            if g != index or p != parent or t != token(doc,g,bh,p,who):
                raise Hold("FAIL: witness chain invalid")
            parent = t
        return rows

    def verify(self, doc, trusted_tip):
        # Empty string denotes owner/test-harness-pinned genesis, not unknown.
        if trusted_tip is None:
            raise Hold("UNKNOWN: external current observation absent")
        rows = self.observe(doc)
        tip = rows[-1][2] if rows else ""
        if tip != trusted_tip:
            raise Hold("HOLD: witness does not match trusted current tip")
        with sqlite3.connect(self.store) as d:
            local = d.execute("""SELECT g,body,token,parent,provenance,state
                                 FROM original WHERE doc=? ORDER BY g""",(doc,)).fetchall()
        if len(local) != len(rows):
            raise Hold("HOLD: missing or pending original; reconcile")
        for l, w in zip(local, rows):
            g, body, t, p, who, state = l
            if state != 'committed' or (g,digest(body),t,p,who) != w:
                raise Hold("HOLD: local content/metadata mismatch")
        return tip

    def save(self, doc, body, actor, trusted_tip, stop=None, *, fault_hook=None):
        if not isinstance(body, bytes) or not isinstance(doc,str) or not doc or not isinstance(actor,str) or not actor:
            raise ValueError("require bytes, doc ID and provenance")
        parent = self.verify(doc, trusted_tip)
        observed = self.observe(doc)
        if (observed[-1][2] if observed else "") != parent:
            raise Hold("HOLD: witness changed")
        g = len(observed)+1
        bh = digest(body)
        t = token(doc,g,bh,parent,actor)
        try:
            with transaction(self.store) as d:
                d.execute("INSERT INTO original VALUES(?,?,?,?,?,?,?)",
                          (doc,g,body,t,parent,actor,"pending"))
        except sqlite3.IntegrityError as e:
            raise Hold("HOLD: concurrent or pending generation") from e
        if fault_hook is not None:
            fault_hook("after_prepare")
        if stop == "after_prepare":
            raise Hold("HOLD: interrupted after prepare")
        if not self.witness.is_file():
            raise Hold("UNKNOWN: witness not accessible; pending retained")
        with transaction(self.witness) as d:
            current = d.execute("SELECT g,token FROM journal WHERE doc=? ORDER BY g DESC LIMIT 1",(doc,)).fetchone() or (0,"")
            if current != (g-1,parent):
                raise Hold("HOLD: witness changed; pending retained")
            d.execute("INSERT INTO journal VALUES(?,?,?,?,?,?)",(doc,g,bh,t,parent,actor))
        if fault_hook is not None:
            fault_hook("after_publish")
        if stop == "after_publish":
            raise Hold("HOLD: interrupted after witness; pending retained")
        self.reconcile_published(doc,t)
        return t

    def reconcile_published(self, doc, trusted_tip):
        """Accept only an exact pending row already published independently."""
        rows = self.observe(doc)
        if trusted_tip is None or not rows or rows[-1][2] != trusted_tip:
            raise Hold("HOLD: published current tip not verified")
        g,bh,t,p,who = rows[-1]
        with transaction(self.store) as d:
            local = d.execute("SELECT body,token,parent,provenance,state FROM original WHERE doc=? AND g=?",(doc,g)).fetchone()
            if not local or (digest(local[0]),*local[1:4]) != (bh,t,p,who) or local[4] not in ('pending','committed'):
                raise Hold("HOLD: cannot reconcile pending bytes")
            # Verify the rest of the entire chain before a local finalization.
            history = d.execute("SELECT g,body,token,parent,provenance,state FROM original WHERE doc=? AND g<>? ORDER BY g",(doc,g)).fetchall()
            if (len(history)!=len(rows)-1 or any(
                    (x[0],digest(x[1]),*x[2:5]) != y or x[5] != "committed"
                    for x,y in zip(history,rows[:-1]))):
                raise Hold("HOLD: historical local mismatch")
            d.execute("UPDATE original SET state='committed' WHERE doc=? AND g=?",(doc,g))
        # Do not report success if the witness changed after observing it.
        self.verify(doc, trusted_tip)

    def candidates(self, doc, trusted_tip):
        try:
            rows = self.observe(doc)
            tip_confirmed = trusted_tip is not None and bool(rows) and rows[-1][2] == trusted_tip
        except Hold:
            rows = []
            tip_confirmed = False
        with sqlite3.connect(self.store) as d:
            result = d.execute("SELECT g,body,token,parent,provenance,state FROM original WHERE doc=? ORDER BY g DESC",(doc,)).fetchall()
        return [dict(doc=doc,g=g,body=b,size=len(b),sha256=digest(b),token=t,provenance=who,
                     integrity="PASS" if token(doc,g,digest(b),p,who)==t else "FAIL",
                     latestness=("PASS" if t==trusted_tip else "STALE")
                         if tip_confirmed and s=="committed" and (g,digest(b),t,p,who) in rows else "UNKNOWN",
                     state=s)
                for g,b,t,p,who,s in result]

    def restore(self, doc, selected, expected_hash, destination, trusted_tip=None):
        """Explicit exact selection; never restore into the original database."""
        candidate = next((c for c in self.candidates(doc,trusted_tip)
                          if c["token"]==selected), None)
        if not candidate or candidate["integrity"]!="PASS" or candidate["sha256"]!=expected_hash:
            raise Hold("HOLD: candidate differs from selected preview")
        dst = Path(destination)
        # Stage and read back without making an incomplete recovery visible.
        # Atomic visibility requires same-filesystem hard-link support; fail closed otherwise.
        fd, name = tempfile.mkstemp(prefix=".srl7-quarantine-", dir=dst.absolute().parent)
        stage = Path(name)
        try:
            with os.fdopen(fd, "wb") as f:
                f.write(candidate["body"])
                f.flush()
                os.fsync(f.fileno())
            if stage.read_bytes()!=candidate["body"]:
                raise Hold("FAIL: staged recovery mismatch")
            try:
                os.link(stage, dst)
            except FileExistsError as e:
                raise Hold("HOLD: existing recovery target not overwritten") from e
            if dst.read_bytes()!=candidate["body"]:
                raise Hold("FAIL: recovery read-back mismatch; retain quarantined")
        finally:
            stage.unlink(missing_ok=True)
        # Recheck latestness after publishing. This is one last observation, not a lease.
        try:
            rows = self.observe(doc)
            observed_tip = rows[-1][2] if rows else None
            final_latestness = candidate["latestness"] if observed_tip == trusted_tip else "UNKNOWN"
        except Hold:
            observed_tip = None
            final_latestness = "UNKNOWN"
        return dict(recovery="PASS",latestness=final_latestness,
                    preview_latestness=candidate["latestness"],observed_tip=observed_tip,
                    sha256=expected_hash,doc=doc,generation=candidate["g"],size=candidate["size"])
