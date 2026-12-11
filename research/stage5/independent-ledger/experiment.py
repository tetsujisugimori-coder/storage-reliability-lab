"""Synthetic separate-file commit experiment. Not a production ledger."""
import hashlib, json, os, tempfile, re
from pathlib import Path

class Unknown(Exception): pass

def encode(value):
    return json.dumps(value, sort_keys=True, separators=(',', ':')).encode()

def hash_value(value): return hashlib.sha256(encode(value)).hexdigest()

def write(path, value):
    data = encode(value)
    fd, name = tempfile.mkstemp(dir=path.parent, prefix='.stage-')
    try:
        with os.fdopen(fd, 'wb') as f:
            f.write(data); f.flush(); os.fsync(f.fileno())
        os.replace(name, path)
        d = os.open(path.parent, os.O_RDONLY)
        try: os.fsync(d)
        finally: os.close(d)
    finally:
        if os.path.exists(name): os.unlink(name)

def read(path):
    try: return json.loads(path.read_bytes())
    except (OSError, ValueError) as e: raise Unknown('missing or corrupt: '+str(path)) from e

def inspect(root, expected_anchor):
    # Anchor is an external expectation, not derived from either file; None never implies freshness.
    if expected_anchor is None: raise Unknown('freshness anchor absent')
    p, l = read(root/'primary.json'), read(root/'ledger.json')
    try:
        records=l['records']
        if not isinstance(records, list) or not records: raise Unknown('missing history')
        for i, item in enumerate(records, 1):
            if not isinstance(item, dict) or type(item.get('generation')) is not int or type(item.get('parent')) is not int:
                raise Unknown('invalid history record')
            if item['generation'] != i or item['parent'] != i-1:
                raise Unknown('invalid history chain')
            if not isinstance(item.get('hash'), str) or not re.fullmatch(r'[0-9a-f]{64}', item['hash']):
                raise Unknown('invalid history hash')
        record=records[-1]
        if record['status'] != 'committed' or record['revoked']:
            raise Unknown('uncommitted or revoked')
        if p['generation'] != record['generation'] or hash_value(p['payload']) != record['hash']:
            raise Unknown('primary/ledger mismatch')
        if (record['generation'],record['hash']) != expected_anchor:
            raise Unknown('anchor mismatch')
        return p
    except (KeyError,IndexError,TypeError) as e: raise Unknown('bad structure') from e

def new_record(generation,parent,payload):
    return {'generation':generation,'parent':parent,'hash':hash_value(payload),'status':'committed','actor':'synthetic-test','revoked':False,'recovery_history':[]}

def main():
    from tempfile import TemporaryDirectory
    from shutil import copyfile
    with TemporaryDirectory() as tmp:
        root=Path(tmp); primary=root/'primary.json'; ledger=root/'ledger.json'; recovery=root/'recovery.json'
        a={'text':'synthetic one'}; b={'text':'synthetic two'}
        p1={'generation':1,'payload':a}; l1={'records':[new_record(1,0,a)]}; anchor1=(1,hash_value(a)); anchor2=(2,hash_value(b))
        p2={'generation':2,'payload':b}; l2={'records':l1['records']+[new_record(2,1,b)]}
        def put(p,l): write(primary,p); write(ledger,l)
        def check(label,expected,fn):
            try: fn(); actual='accepted'
            except Unknown: actual='UNKNOWN/STOP'
            print(label+': '+actual+' expected='+expected)
            assert actual == expected
        put(p1,l1); write(recovery,p1)
        check('normal','accepted',lambda: inspect(root,anchor1))
        write(primary,p2); check('primary-only','UNKNOWN/STOP',lambda: inspect(root,anchor1))
        put(p1,l2); check('ledger-only','UNKNOWN/STOP',lambda: inspect(root,anchor2))
        put(p2,l2); check('completed','accepted',lambda: inspect(root,anchor2))
        put(p2,{'records':[dict(l2['records'][-1],parent=999)]}); check('invalid parent and missing history','UNKNOWN/STOP',lambda: inspect(root,anchor2))
        put(p2,{'records':[l1['records'][0],dict(l2['records'][-1],parent=999)]}); check('invalid parent','UNKNOWN/STOP',lambda: inspect(root,anchor2))
        put(p2,l2)
        check('replayed old writer/anchor','UNKNOWN/STOP',lambda: inspect(root,anchor1))
        put(p1,l1); check('both rolled back with external anchor','UNKNOWN/STOP',lambda: inspect(root,anchor2))
        check('both rolled back with absent anchor','UNKNOWN/STOP',lambda: inspect(root,None))
        # If the anchor also rolls back, the three local states are indistinguishable.
        check('all states rolled back: detection unavailable','accepted',lambda: inspect(root,anchor1))
        ledger.write_text('{'); check('corrupt ledger','UNKNOWN/STOP',lambda: inspect(root,anchor1))
        put(p1,{'records':[dict(l1['records'][0],revoked=True)]}); check('revoked','UNKNOWN/STOP',lambda: inspect(root,anchor1))
        print('Recovery file readback:',read(recovery)==p1)
        print('Limit: no independent authority, signature, locking, durable external anchor, automatic recovery or real crash test.')

if __name__=='__main__': main()
