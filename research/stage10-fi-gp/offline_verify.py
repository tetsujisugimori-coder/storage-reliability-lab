"""Safe 3,336-byte archive comparison. Never deletes, mutates or unpacks the input."""
import argparse,hashlib,io,os,stat,zipfile,json
from pathlib import Path,PurePosixPath
ORIGINAL_EXPECTED="9fc7cede34122a8b90ba9f14274fee870355e3259c57e5ce48588a916719bbaf"
def inspect(p,digest=ORIGINAL_EXPECTED,size=3336,count=7):
    with open(p,'rb') as file: raw=file.read(size+1)
    if len(raw)!=size or hashlib.sha256(raw).hexdigest()!=digest: raise ValueError("size or SHA-256 mismatch")
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        entries=z.infolist()
        if len(entries)!=count or sum(e.file_size for e in entries)>2_000_000:raise ValueError("unexpected ZIP inventory")
        out={}
        for i in entries:
            n=i.filename; parts=PurePosixPath(n).parts
            if (not parts or n.startswith('/') or '\\' in n or ':' in n or '..' in parts or '.' in parts or
                any(x in ("",".","..") for x in n.split('/')) or i.is_dir() or stat.S_ISLNK(i.external_attr>>16) or n in out):
                raise ValueError("unsafe ZIP member")
            content=z.read(i)
            out[n]=(len(content),f"{i.CRC:08x}",hashlib.sha256(content).hexdigest())
    return raw,out
def copy_new(raw,destination):
    p=Path(destination)
    if not p.parent.is_dir():raise ValueError("create an explicit dedicated directory first")
    with p.open('xb') as out:out.write(raw);out.flush();os.fsync(out.fileno())
    if p.read_bytes()!=raw:raise OSError("new copy readback differs; do not overwrite")
if __name__=='__main__':
    p=argparse.ArgumentParser(description="No network use; separate physical host and account independence require operator evidence.")
    p.add_argument("source");p.add_argument("--reference");p.add_argument("--new-copy");a=p.parse_args()
    data,manifest=inspect(a.source)
    if a.reference and inspect(a.reference)[0]!=data:raise SystemExit("FAIL: byte mismatch")
    if a.new_copy:copy_new(data,a.new_copy)
    print(json.dumps({"size":len(data),"sha256":hashlib.sha256(data).hexdigest(),"crc_ok":len(manifest),"manifest":manifest,
       "reference_full_compare":bool(a.reference),"new_copy_readback":bool(a.new_copy),"independent_physical_restore":"requires operator record"},indent=2))
