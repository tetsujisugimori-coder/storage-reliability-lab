import errno,io,json,os,sqlite3,subprocess,sys,tempfile,unittest,zipfile
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from pathlib import Path
from store import Store,Rejected,PublishedUnconfirmed,validate_zip,encode,sha
from sync import Collector,assemble

def doc(title):
    return dict(body=title,attachments={"file":"example bytes "+title},meta={"kind":"synthetic"},tombstones=["obsolete"])
def crash(mode, root):
    p=Path(root);s=Store(p/'new',p/'old','private-synthetic','research')
    s.commit(doc("New"),s.inspect(),at=lambda k:os._exit(17) if k==mode else None)
class Proof(unittest.TestCase):
    def setUp(self):
        self.t=tempfile.TemporaryDirectory();self.addCleanup(self.t.cleanup)
        self.p=Path(self.t.name).resolve()
        for n in ["old","new","review"]: (self.p/n).mkdir()
        self.s=Store(self.p/'new',self.p/'old','private-synthetic','research')
        self.a=self.s.commit(doc("First"),self.s.inspect())
    def test_shared_baseline_delayed(self):
        shared=self.p/"old"/"shared.json"
        shared.write_bytes(encode(doc("new")))
        shared.write_bytes(encode(doc("late old synthetic writer")))
        self.assertIn(b"late old",shared.read_bytes())
        self.assertEqual(self.s.inspect(),(1,self.a["sha256"]))
    def test_old_independent_and_rescue(self):
        f=self.p/"old"/"g00000001.json"
        f.write_bytes(encode(doc("old offline")))
        f.write_bytes(encode(doc("old reconnected")))
        x=self.s.hold(f.read_bytes(),self.p/"review","old delayed")
        self.assertEqual(x["sha256"],sha(f.read_bytes()))
        self.assertEqual(self.s.inspect(),(1,self.a["sha256"]))
    def test_alias_misconfig_overlap(self):
        (self.p/"alias").symlink_to(self.p/"old")
        for q in ["old","alias","review"]:
            with self.assertRaises(Rejected): self.s.commit(doc("bad"),self.s.inspect(),configured=self.p/q)
        with self.assertRaises(Rejected): Store(self.p/"alias",self.p/"old","n","w")
        with self.assertRaises(Rejected): self.s.hold(b"foo",self.p/"new","bad")
    def test_format_writer_and_store_binding(self):
        wrong=Store(self.p/"new",self.p/"old","other-store","other-writer")
        with self.assertRaises(Rejected):wrong.inspect()
    def test_destination_replaced(self):
        (self.p/"new").rename(self.p/"away")
        (self.p/"new").mkdir()
        with self.assertRaises(Rejected): self.s.inspect()
    def test_stale_and_automatic_restore_refused(self):
        with self.assertRaises(Rejected):self.s.commit(doc("stale"),(0,None))
        for lane in ["watcher","zip","mirror","backup","sync"]:
            with self.assertRaises(Rejected): self.s.commit(doc(lane),self.s.inspect(),source=lane)
        self.assertEqual(self.s.inspect(),(1,self.a["sha256"]))
    def test_two_writers_same_name(self):
        b=Barrier(2); expected=self.s.inspect()
        def one(n):
            try:return self.s.commit(doc(n),expected,at=lambda k:b.wait(3) if k=="before-publish" else None)["manuscript"]["body"]
            except FileExistsError:return "conflict"
        with ThreadPoolExecutor(max_workers=2) as x: rows=list(x.map(one,["A","B"]))
        self.assertEqual(rows.count("conflict"),1)
        self.assertEqual(self.s.inspect()[0],2)
        self.assertTrue((self.p/"new"/"g00000001.json").exists())
    def test_capacity_permission_replacement_errors(self):
        for code,boundary in [(errno.ENOSPC,"middle"),(errno.EACCES,"middle"),(errno.EIO,"before-publish")]:
            def inject(k):
                if k==boundary:raise OSError(code,"injected")
            with self.assertRaises(OSError):self.s.commit(doc("bad"),self.s.inspect(),at=inject)
            self.assertEqual(self.s.inspect(),(1,self.a["sha256"]))
    def test_abrupt_process_death(self):
        for phase,want in [("middle",1),("before-publish",1),("after-publish",2)]:
            r=subprocess.run([sys.executable,__file__,"child",phase,str(self.p)],timeout=6)
            self.assertEqual(r.returncode,17)
            self.assertEqual(self.s.inspect()[0],want)
    def test_publication_uncertainty_requires_readback(self):
        def e(k):
            if k=="after-publish":raise OSError(errno.EIO,"injected")
        with self.assertRaises(PublishedUnconfirmed):
            self.s.commit(doc("complete"),self.s.inspect(),at=e)
        self.assertEqual(self.s.inspect()[0],2)
        with self.assertRaises(Rejected):self.s.commit(doc("retry wrong"),(1,self.a["sha256"]))
    def test_sync_snapshot_immutability(self):
        p=doc("source")
        pin=sha(encode(doc("base")))
        c=Collector(pin)
        self.assertEqual(c.observe("A",payload=p),"PENDING_INCOMPLETE")
        old=p["body"];p["body"]="new"
        self.assertEqual(c.candidates["A"]["payload"]["body"],old)
    def test_backup_zip_never_promotes(self):
        def a(name,b):
            f=io.BytesIO()
            with zipfile.ZipFile(f,"w") as z:z.writestr(name,b)
            return f.getvalue()
        legal=a("manuscript.json",encode(doc("old")))
        self.assertEqual(validate_zip(legal),doc("old"))
        self.s.hold(legal,self.p/"review","old backup")
        for invalid in [b"not zip",a("unknown.txt",b"{}"),a("manuscript.json",b"{}")]:
            with self.assertRaises(Rejected):validate_zip(invalid)
        self.assertEqual(self.s.inspect(),(1,self.a["sha256"]))
    def test_sqlite_transaction(self):
        p=self.p/"local.db"
        with sqlite3.connect(p) as c:
            c.execute("CREATE TABLE docs(id INT PRIMARY KEY,payload TEXT)")
            c.execute("INSERT INTO docs VALUES (1,?)",(encode(doc("first")),))
        try:
            with sqlite3.connect(p) as c:
                c.execute("UPDATE docs SET payload=?",(encode(doc("new")),))
                raise RuntimeError("injected termination before commit")
        except RuntimeError:pass
        with sqlite3.connect(p) as c:
            self.assertEqual(c.execute("SELECT payload FROM docs").fetchone()[0],encode(doc("first")))
            c.execute("UPDATE docs SET payload=?",(encode(doc("new")),))
        with sqlite3.connect(p) as c:self.assertEqual(c.execute("SELECT payload FROM docs").fetchone()[0],encode(doc("new")))
    def test_sync_reversal_offline_conflicts(self):
        a,b,c=map(doc,["current","offline-B","other C"])
        pin=sha(encode(a));m=Collector(pin)
        self.assertEqual(m.observe("B",payload=b),"PENDING_INCOMPLETE")
        self.assertEqual(m.observe("B",manifest=assemble(pin,b)),"REVIEW_CANDIDATE_ONLY")
        self.assertEqual(m.observe("C",manifest=assemble(pin,c)),"PENDING_INCOMPLETE")
        partial=doc("other C");partial["attachments"]={}
        self.assertEqual(m.observe("C",payload=partial),"HASH_MISMATCH")
        self.assertEqual(m.observe("C",payload=c),"CONFLICT_ISOLATED")
        self.assertEqual(m.observe("rev",manifest=assemble("old-parent",b),payload=b),"PARENT_DIFFERS_RESCUE")
        self.assertEqual(m.observe("copy",manifest=assemble("older",a),payload=a),"ALREADY_KNOWN")
        self.assertEqual(m.observe("B",deleted=True),"DELETION_OBSERVED_CANONICAL_UNCHANGED")
        self.assertEqual(m.trusted,pin)
if __name__=="__main__":
    if len(sys.argv)>1 and sys.argv[1]=="child":crash(*sys.argv[2:4])
    else:unittest.main(verbosity=2)
