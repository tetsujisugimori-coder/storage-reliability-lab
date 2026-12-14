"""Offline isolated packaging only. Never imports ZIP into Memo-Nexus or extracts arbitrary entries."""
from hashlib import sha256
from io import BytesIO
from pathlib import Path
import json, sys, zipfile

MAX = 256*1024*1024
FORMAT = 'memo-nexus-srl-readonly-snapshot-v1'

def read_json(raw):
    if len(raw) > MAX:
        raise ValueError('size limit')
    return json.loads(raw.decode('utf-8'))

def validate_payload(payload, receipt):
    if receipt.get('format') != FORMAT or receipt.get('size') != len(payload) or receipt.get('sha256') != sha256(payload).hexdigest():
        raise ValueError('payload receipt mismatch')
    document = read_json(payload)
    if document.get('format') != FORMAT or document.get('kind') != receipt.get('status') or document.get('scope',{}).get('latest') is not False or document.get('scope',{}).get('migrationReady') is not False:
        raise ValueError('unsupported acquisition status')
    return document

def package(payload, receipt):
    validate_payload(payload, receipt)
    target = BytesIO()
    with zipfile.ZipFile(target, 'w', compression=zipfile.ZIP_STORED) as z:
        z.writestr('snapshot.json', payload)
        z.writestr('snapshot-receipt.json', json.dumps(receipt, ensure_ascii=False).encode())
    raw = target.getvalue()
    return raw, {'format':'srl25-isolated-acquisition-zip-v1','size':len(raw),'sha256':sha256(raw).hexdigest(),'latest':False,'migrationReady':False}

def verify(raw, expected):
    if expected.get('format') != 'srl25-isolated-acquisition-zip-v1' or expected.get('size') != len(raw) or expected.get('sha256') != sha256(raw).hexdigest():
        raise ValueError('ZIP receipt mismatch')
    if len(raw) > MAX + 1024*1024: raise ValueError('ZIP size limit')
    with zipfile.ZipFile(BytesIO(raw)) as z:
        if sorted(z.namelist()) != ['snapshot-receipt.json', 'snapshot.json']:
            raise ValueError('ZIP entries incomplete or unexpected')
        if any(i.file_size > MAX or i.compress_type != zipfile.ZIP_STORED or i.flag_bits & 1 for i in z.infolist()):
            raise ValueError('unsafe ZIP entry')
        if z.testzip() is not None: raise ValueError('ZIP CRC mismatch')
        result=validate_payload(z.read('snapshot.json'), read_json(z.read('snapshot-receipt.json')))
    return {'verified':True, 'status':result['kind'],'latest':False,'migrationReady':False,'restoreVerified':False}

if __name__ == '__main__':
    # Use explicit filenames; don't replace existing files.
    action,*args=sys.argv[1:]
    if action=='pack' and len(args)==4:
        src,receipt,zip_path,outer_receipt=map(Path,args)
        if zip_path.exists() or outer_receipt.exists(): raise FileExistsError('output already exists')
        raw,outer=package(src.read_bytes(),read_json(receipt.read_bytes()))
        with zip_path.open('xb') as f: f.write(raw)
        with outer_receipt.open('x', encoding='utf-8') as f: json.dump(outer,f,indent=2)
    elif action=='verify' and len(args)==2:
        src,receipt=map(Path,args)
        print(json.dumps(verify(src.read_bytes(),read_json(receipt.read_bytes())),indent=2))
    else:
        raise SystemExit('usage: snapshot_zip.py pack snapshot.json snapshot-receipt.json result.zip result-receipt.json OR verify result.zip result-receipt.json')
