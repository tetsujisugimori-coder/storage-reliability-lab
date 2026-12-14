import unittest,json,zipfile
from io import BytesIO
from hashlib import sha256
from snapshot_zip import package,verify,FORMAT

def initial():
    # ZIP-layer synthetic object, not full capture fixture; JS layer independently tests sample digests.
    raw=json.dumps({'format':FORMAT,'kind':'STABLE_SAMPLES_ONLY','scope':{'latest':False,'migrationReady':False}}).encode()
    return raw,{'format':FORMAT,'size':len(raw),'sha256':sha256(raw).hexdigest(),'status':'STABLE_SAMPLES_ONLY'}

def reseal(z):return {'format':'srl25-isolated-acquisition-zip-v1','size':len(z),'sha256':sha256(z).hexdigest()}

class Check(unittest.TestCase):
    def test_good(self):
        raw,r=package(*initial());self.assertTrue(verify(raw,r)['verified']);self.assertFalse(verify(raw,r)['restoreVerified'])
    def test_truncated_receipt_mismatch(self):
        raw,r=package(*initial());self.assertRaises(ValueError,verify,raw[:-8],r)
    def test_truncated_resealed(self):
        raw,r=package(*initial());bad=raw[:-8];self.assertRaises(zipfile.BadZipFile,verify,bad,reseal(bad))
    def test_bitflip(self):
        raw,r=package(*initial());bad=bytearray(raw);bad[80]^=1;self.assertRaises(ValueError,verify,bytes(bad),r)
    def test_missing_entry_with_reseal(self):
        buf=BytesIO();src,r=initial()
        with zipfile.ZipFile(buf,'w') as z:z.writestr('snapshot.json',src)
        bad=buf.getvalue();self.assertRaises(ValueError,verify,bad,reseal(bad))
    def test_duplicate_entry(self):
        buf=BytesIO();src,r=initial()
        with zipfile.ZipFile(buf,'w') as z:
            z.writestr('snapshot.json',src);z.writestr('snapshot-receipt.json',json.dumps(r));z.writestr('snapshot.json',src)
        bad=buf.getvalue();self.assertRaises(ValueError,verify,bad,reseal(bad))
    def test_wrong_payload(self):
        src,r=initial();self.assertRaises(ValueError,package,src+b' ',r)
    def test_resealed_outer_payload_changed(self):
        src,r=initial();buf=BytesIO()
        with zipfile.ZipFile(buf,'w') as z:z.writestr('snapshot.json',src+b' ');z.writestr('snapshot-receipt.json',json.dumps(r))
        bad=buf.getvalue();self.assertRaises(ValueError,verify,bad,reseal(bad))
if __name__=='__main__':unittest.main(verbosity=2)
