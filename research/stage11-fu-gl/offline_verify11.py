"""SRL11: read-only identity-safe ZIP verification; optional exclusive copy.

File identity is NOT physical medium, computer, account, or retention evidence.
"""
import argparse, hashlib, io, json, os, stat, zipfile
from contextlib import contextmanager
from pathlib import Path

SIZE=3336
SHA="9fc7cede34122a8b90ba9f14274fee870355e3259c57e5ce48588a916719bbaf"
COUNT=7

def digest(raw):
    return hashlib.sha256(raw).hexdigest()

@contextmanager
def regular(path):
    fd=os.open(path,os.O_RDONLY|getattr(os,"O_BINARY",0)|getattr(os,"O_NONBLOCK",0))
    with os.fdopen(fd,"rb") as f:
        if not stat.S_ISREG(os.fstat(f.fileno()).st_mode):
            raise ValueError("regular file required")
        yield f

def read_fixed(f,n):
    def snapshot():
        q=os.fstat(f.fileno())
        return (q.st_dev,q.st_ino,q.st_size,q.st_mtime_ns,q.st_ctime_ns)
    before=snapshot()
    raw=f.read(n+1)
    if len(raw)!=n or before!=snapshot():
        raise ValueError("wrong length or change during reading")
    return raw

def inspect(a,b=None,size=SIZE,sha=SHA,count=COUNT):
    with regular(a) as f:
        if b is None:
            raw=read_fixed(f,size)
            compare="NOT_REQUESTED"
        else:
            with regular(b) as other:
                if os.path.sameopenfile(f.fileno(),other.fileno()):
                    raise ValueError("reference is the same file object; not an independent copy")
                raw=read_fixed(f,size)
                if raw!=read_fixed(other,size):
                    raise ValueError("separate files differ")
                compare="DISTINCT_FILES_BYTE_EQUAL"
    if digest(raw)!=sha:
        raise ValueError("fixed SHA-256 mismatch")
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        files=z.infolist()
        if len(files)!=count or sum(i.file_size for i in files)>2_000_000:
            raise ValueError("ZIP inventory mismatch")
        items={}
        for i in files:
            n=i.filename
            if (not n or "\\" in n or ":" in n or any(k in ("",".","..") for k in n.split("/"))
                    or n in items or i.is_dir() or stat.S_ISLNK(i.external_attr>>16)):
                raise ValueError("foreign or repeated ZIP member")
            b=z.read(i) # CRC checked by ZIP reader
            items[n]={"size":len(b),"crc32":format(i.CRC,"08x"),"sha256":digest(b)}
    return raw,{"size":size,"sha256":sha,"crc_checks":len(items),"members":items,
                "reference":compare,"physical_independence":"NOT_ASSESSED_BY_TOOL"}

def copy_new(raw,destination):
    p=Path(destination)
    with p.open("xb") as f:
        f.write(raw); f.flush(); os.fsync(f.fileno())
    with regular(p) as f:
        if read_fixed(f,len(raw))!=raw:
            raise ValueError("copy failed readback; do not overwrite")
    return "EXCLUSIVE_CREATE_AND_BYTE_READBACK"

if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("source");p.add_argument("--reference");p.add_argument("--new-copy")
    a=p.parse_args()
    try:
        raw,receipt=inspect(a.source,a.reference)
        if a.new_copy:receipt["copy"]=copy_new(raw,a.new_copy)
    except (OSError,ValueError,zipfile.BadZipFile,NotImplementedError) as e:
        # Same-object check errors never become success.
        raise SystemExit("STOP: "+str(e))
    print(json.dumps(receipt,indent=2,ensure_ascii=False))
