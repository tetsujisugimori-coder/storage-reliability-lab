"""Research prototype. Use only fresh synthetic directories. Linux local FS only.
An OS-dedicated writer and namespaces are deployment prerequisites, not provided here.
The contract rejects ambiguous/stale cooperative requests; it is not an ACL.
"""
import errno, hashlib, json, os, pathlib, re, stat
from contextlib import contextmanager
from uuid import uuid4

MAX = 1024 * 1024
HEX = re.compile(r"[a-f0-9]{64}")
NAME = re.compile(r"g([0-9]{8})\.json")
FORMAT = "srl20-synthetic/v1"
class Rejected(ValueError): pass
class PublishedUnconfirmed(OSError):
    """Publication may have occurred. Inspect and reconcile before retrying."""
def encode(v):
    return json.dumps(v, ensure_ascii=False, sort_keys=True, separators=(",",":"), allow_nan=False).encode()
def sha(b):
    return hashlib.sha256(b).hexdigest()
def unique(pairs):
    v = dict(pairs)
    if len(pairs)!=len(v): raise Rejected("duplicate JSON key")
    return v
def dossier(v):
    if not isinstance(v,dict) or set(v)!={"body","attachments","meta","tombstones"}:
        raise Rejected("whole manuscript required")
    if not isinstance(v["body"],str) or not isinstance(v["attachments"],dict) or not isinstance(v["meta"],dict) or not isinstance(v["tombstones"],list):
        raise Rejected("invalid dossier")
    if not all(isinstance(x,str) for x in (*v["attachments"].values(),*v["tombstones"])):
        raise Rejected("invalid members")
    return v
def parse(raw):
    if len(raw)>MAX: raise Rejected("size")
    try: return json.loads(raw, object_pairs_hook=unique, parse_constant=lambda x: (_ for _ in ()).throw(Rejected("non-finite")))
    except (ValueError, UnicodeError) as e: raise Rejected("invalid JSON") from e

def rid(path):
    st=path.stat()
    return st.st_dev,st.st_ino
class Store:
    def __init__(self,new,old,store_id,writer):
        new,old=map(pathlib.Path,(new,old))
        if not all(p.is_absolute() and p.is_dir() and p.resolve()==p for p in [new,old]):
            raise Rejected("noncanonical directory")
        if new==old or new in old.parents or old in new.parents or rid(new)==rid(old):
            raise Rejected("overlap")
        self.path,self.old,self.identity,self.old_identity=new,old,rid(new),rid(old)
        self.store_id,self.writer=store_id,writer
    @contextmanager
    def directory(self,configured=None):
        if configured is not None and pathlib.Path(configured)!=self.path: raise Rejected("configured path changed")
        if self.path.resolve()!=self.path or self.old.resolve()!=self.old: raise Rejected("canonical path changed")
        if rid(self.path)!=self.identity or rid(self.old)!=self.old_identity: raise Rejected("root identity changed")
        d=os.open(self.path,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW)
        try:
            st=os.fstat(d)
            if (st.st_dev,st.st_ino)!=self.identity: raise Rejected("opened root differs")
            yield d
        finally:
            os.close(d)
    def read_file(self,d,n):
        fd=os.open(n,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK,dir_fd=d)
        with os.fdopen(fd,"rb") as f:
            st=os.fstat(f.fileno())
            if not stat.S_ISREG(st.st_mode): raise Rejected("invalid generation file")
            b=f.read(MAX+1)
        return parse(b)
    def sequence(self,d):
        names=sorted(n for n in os.listdir(d) if NAME.fullmatch(n))
        prev=None
        for i,n in enumerate(names,1):
            if n!=f"g{i:08d}.json": raise Rejected("missing generation")
            r=self.read_file(d,n)
            if not isinstance(r,dict) or set(r)!={"schema","store","writer","revision","parent","manuscript","sha256"}: raise Rejected("manifest")
            b={k:v for k,v in r.items() if k!="sha256"}
            if (r["schema"],r["store"],r["writer"],type(r["revision"]),r["revision"],r["parent"])!=(FORMAT,self.store_id,self.writer,int,i,prev) or r["sha256"]!=sha(encode(b)):
                raise Rejected("unbound generation")
            dossier(r["manuscript"]); prev=r["sha256"]
        return len(names),prev
    def hold(self,raw,quarantine,label):
        q=pathlib.Path(quarantine)
        if q.resolve()!=q or not q.is_dir(): raise Rejected("quarantine path")
        for path in [self.path,self.old]:
            if q==path or q in path.parents or path in q.parents or rid(q)==rid(path): raise Rejected("quarantine overlap")
        return rescue(raw,q,label)
    def inspect(self):
        with self.directory() as d: return self.sequence(d)
    def commit(self,v,expected,*,source="interactive",configured=None,at=lambda _:None):
        if source!="interactive": raise Rejected("external data must be held as rescue")
        with self.directory(configured) as d:
            revision,parent=self.sequence(d)
            if expected!=(revision,parent): raise Rejected("stale selection")
            rec=dict(schema=FORMAT,store=self.store_id,writer=self.writer,revision=revision+1,parent=parent,manuscript=dossier(v))
            rec["sha256"]=sha(encode(rec)); payload=encode(rec)
            if len(payload)>MAX: raise Rejected("size")
            tmp=".scratch-"+uuid4().hex
            name=f"g{revision+1:08d}.json"
            fd=os.open(tmp,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW,0o600,dir_fd=d)
            published=False
            try:
                with os.fdopen(fd,"wb") as f:
                    f.write(payload[:len(payload)//2]); f.flush(); at("middle")
                    f.write(payload[len(payload)//2:]); f.flush(); os.fsync(f.fileno()); at("before-publish")
                os.link(tmp,name,src_dir_fd=d,dst_dir_fd=d,follow_symlinks=False)
                published=True
                at("after-publish")
            except Exception as e:
                if published: raise PublishedUnconfirmed("read back committed name before retry") from e
                raise
            finally:
                try:
                    os.unlink(tmp,dir_fd=d)
                    if published: os.fsync(d)
                except OSError as e:
                    if published: raise PublishedUnconfirmed("read back committed name before retry") from e
                    raise
            return rec
def rescue(raw, quarantine, label):
    # The caller anchors an exclusive location; no OS ACL is created here.
    d=pathlib.Path(quarantine)
    if d.resolve()!=d or not d.is_dir(): raise Rejected("quarantine")
    if len(raw)>MAX: raise Rejected("oversize; keep original outside this prototype")
    before=rid(d)
    info=dict(label=str(label),sha256=sha(raw),size=len(raw))
    fd=os.open(d,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW)
    try:
        st=os.fstat(fd)
        if (st.st_dev,st.st_ino)!=before: raise Rejected("quarantine identity changed")
        name="rescue-"+uuid4().hex+".bin"
        temp=".scratch-"+uuid4().hex
        with os.fdopen(os.open(temp,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW,0o600,dir_fd=fd),"wb") as f:
            try:
                f.write(raw)
                f.flush()
                os.fsync(f.fileno())
                os.link(temp,name,src_dir_fd=fd,dst_dir_fd=fd,follow_symlinks=False)
            finally:
                os.unlink(temp,dir_fd=fd)
        os.fsync(fd)
    finally:
        os.close(fd)
    return info | {"candidate":name}

def validate_zip(raw):
    import io, zipfile
    if len(raw)>MAX: raise Rejected("zip limit")
    try:
        with zipfile.ZipFile(io.BytesIO(raw)) as z:
            ls=z.infolist()
            if len(ls)!=1 or ls[0].filename!="manuscript.json" or ls[0].file_size>MAX or ls[0].flag_bits&1: raise Rejected("zip manifest")
            with z.open(ls[0]) as inp: return dossier(parse(inp.read(MAX+1)))
    except (zipfile.BadZipFile, OSError, RuntimeError) as e: raise Rejected("invalid zip") from e
