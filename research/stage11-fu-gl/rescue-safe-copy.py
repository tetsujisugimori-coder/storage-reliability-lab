"""Verify and copy a rescue packet without replacing an existing destination.
The source must already exist. This does not connect to the product or prove latestness.
"""
import argparse
import hashlib
import json
import os
import re
import stat
import tempfile
from pathlib import Path

LIMIT=4_700_000

def unique_fields(pairs):
    out={}
    for k,v in pairs:
        if k in out: raise ValueError("duplicate field")
        out[k]=v
    return out

def sha(b):
    return hashlib.sha256(b).hexdigest()

def verify(raw):
    if not 0<len(raw)<=LIMIT:raise ValueError("packet length")
    p=json.loads(raw.decode("utf-8"),object_pairs_hook=unique_fields)
    if not isinstance(p,dict) or set(p)!={"type","latestness","entries"} or p["type"]!="SRL11-RECOVERY-NOT-COMMIT" or p["latestness"]!="UNKNOWN" or not isinstance(p["entries"],list) or not 1<=len(p["entries"])<=8:
        raise ValueError("packet is incomplete, unknown or not an SRL11 quarantine packet")
    for r in p["entries"]:
        if not isinstance(r,dict) or set(r)!={"metadata","rawHex"}: raise ValueError("entry shape")
        m,h=r["metadata"],r["rawHex"]
        if not isinstance(m,dict) or m.get("latestness")!="UNKNOWN" or not isinstance(h,str) or len(h)>524288 or len(h)%2 or not re.fullmatch("[a-f0-9]*",h): raise ValueError("entry complete")
        b=bytes.fromhex(h)
        if type(m.get("bytes")) is not int or m["bytes"]!=len(b) or m.get("rawSha256")!=sha(b):
            raise ValueError("entry byte count or digest mismatch")
    return len(p["entries"])

def read(path):
    fd=os.open(path,os.O_RDONLY|getattr(os,'O_BINARY',0)|getattr(os,'O_NONBLOCK',0))
    with os.fdopen(fd,'rb') as f:
        q=os.fstat(f.fileno())
        if not stat.S_ISREG(q.st_mode) or q.st_size>LIMIT: raise ValueError("bounded regular file required")
        raw=f.read(LIMIT+1)
        end=os.fstat(f.fileno())
        if (len(raw)!=q.st_size or (q.st_size,q.st_mtime_ns,q.st_ctime_ns)!=(end.st_size,end.st_mtime_ns,end.st_ctime_ns)):
            raise ValueError("file changed while being read")
        return raw

def copy_exclusive(raw,destination):
    dest=Path(destination)
    if dest.suffix.lower()!=".json" or not dest.parent.is_dir(): raise ValueError("choose a new .json file in a dedicated directory")
    # os.link publishes an already complete staged file without replacing any existing name.
    # Filesystems without hard-link support fail closed instead of using a replacing rename.
    with tempfile.NamedTemporaryFile(mode='wb',prefix=".srl11-",suffix=".partial",dir=dest.parent,delete=False) as f:
        staged=Path(f.name)
        try:f.write(raw);f.flush();os.fsync(f.fileno())
        except BaseException:
            # A sudden process exit may leave .partial; the caller must never adopt it.
            raise
    try:
        if read(staged)!=raw:raise OSError("stage readback mismatch")
        os.link(staged,dest)
        if read(dest)!=raw:raise OSError("destination readback mismatch")
    finally:
        staged.unlink(missing_ok=True)

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("source",type=Path)
    p.add_argument("--new-copy",type=Path)
    p.add_argument("--expected-sha256",help="previously captured packet SHA-256, not metadata embedded in the packet")
    a=p.parse_args()
    try:
        if a.source.suffix.lower()!=".json":raise ValueError("choose a completed .json packet; never adopt .partial")
        raw=read(a.source); count=verify(raw); actual=sha(raw)
        if a.expected_sha256 and a.expected_sha256!=actual: raise ValueError("external digest mismatch")
        if a.new_copy:copy_exclusive(raw,a.new_copy)
    except (ValueError,OSError) as e:p.exit(2,"STOP: "+str(e)+"\n")
    print(json.dumps(dict(entries=count,bytes=len(raw),sha256=actual,external_digest_matched=bool(a.expected_sha256),exclusive_copy_reread=bool(a.new_copy),latestness="UNKNOWN",hardware_durability="NOT_TESTED")))
if __name__=="__main__":main()
