"""Snapshot transfer model only. No OneDrive session or external files."""
from dataclasses import dataclass, replace
from hashlib import sha256
import json

@dataclass(frozen=True)
class Snapshot:
    key: str
    generation: int
    parent: str
    data: bytes
    sha: str
    @classmethod
    def new(cls,key,gen,parent,d):
        return cls(key,gen,parent,d,sha256(d).hexdigest())
    def identity(self):
        return sha256(json.dumps([self.key,self.generation,self.parent,self.sha],separators=(',',':')).encode()).hexdigest()

def receive(current, candidate, witness):
    if candidate.key!=current.key or sha256(candidate.data).hexdigest()!=candidate.sha:
        return 'REJECT_TRANSFER'
    if candidate.identity()==current.identity():
        return 'NO_CHANGE'
    if candidate.generation<=current.generation:
        return 'QUARANTINE_STALE_OR_FORK'
    if candidate.generation!=current.generation+1 or candidate.parent!=current.identity():
        return 'HOLD_PREDECESSOR'
    # The caller must retrieve an authorized independent witness elsewhere.
    if witness is None: return 'HOLD_UNATTESTED'
    if candidate.identity()!=witness: return 'QUARANTINE_WITNESS_MISMATCH'
    return 'PROMOTE_EXACT_NEXT'

def main():
    a=Snapshot.new('test',1,'','baseline'.encode())
    b=Snapshot.new('test',2,a.identity(),b'new choice')
    c=Snapshot.new('test',3,b.identity(),b'later')
    fork=Snapshot.new('test',2,a.identity(),b'offline change')
    tests=[
      ('committed snapshot',a,b,b.identity(),'PROMOTE_EXACT_NEXT'),
      ('same transfer twice',b,b,b.identity(),'NO_CHANGE'),
      ('old endpoint',b,a,a.identity(),'QUARANTINE_STALE_OR_FORK'),
      ('same generation conflicting',b,fork,fork.identity(),'QUARANTINE_STALE_OR_FORK'),
      ('reordered/gap',a,c,c.identity(),'HOLD_PREDECESSOR'),
      ('partial transfer',a,replace(b,data=b.data[:2]),b.identity(),'REJECT_TRANSFER'),
      ('wrong note',a,replace(b,key='other'),b.identity(),'REJECT_TRANSFER'),
      ('witness unavailable',a,b,None,'HOLD_UNATTESTED'),
      ('witness disagreement',a,b,fork.identity(),'QUARANTINE_WITNESS_MISMATCH'),
      ('next after offline match',b,c,c.identity(),'PROMOTE_EXACT_NEXT')]
    rows=[]
    for name,current,incoming,want,expected in tests:
        got=receive(current,incoming,want)
        rows.append(dict(case=name,expected=expected,observed=got,ok=got==expected))
    print(json.dumps({"mode":"SYNTHETIC_ONLY","onedrive":"NOT_TESTED","cases":rows},indent=2))
    return any(not a["ok"] for a in rows)
if __name__=='__main__': raise SystemExit(main())
