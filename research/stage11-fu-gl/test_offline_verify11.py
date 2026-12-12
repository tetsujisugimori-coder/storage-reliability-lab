from offline_verify11 import inspect,copy_new,digest
import os,tempfile,zipfile,unittest
from pathlib import Path
class Test(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup);self.root=Path(self.tmp.name)
        self.a=self.root/'a.zip'
        with zipfile.ZipFile(self.a,'w') as z:z.writestr('one.txt',b'sample')
        self.raw=self.a.read_bytes();self.args=(len(self.raw),digest(self.raw),1)
    def test_fixed(self):self.assertEqual(inspect(self.a,None,*self.args)[1]['reference'],'NOT_REQUESTED')
    def test_same(self):
        with self.assertRaisesRegex(ValueError,'same file object'):inspect(self.a,self.a,*self.args)
    def test_hardlink(self):
        b=self.root/'hard'
        try:os.link(self.a,b)
        except OSError:self.skipTest('hard links unavailable')
        with self.assertRaisesRegex(ValueError,'same file object'):inspect(self.a,b,*self.args)
    def test_symlink(self):
        b=self.root/'sym'
        try:b.symlink_to(self.a)
        except OSError:self.skipTest('symbolic links unavailable')
        with self.assertRaisesRegex(ValueError,'same file object'):inspect(self.a,b,*self.args)
    def test_distinct(self):
        b=self.root/'b';copy_new(self.raw,b)
        self.assertEqual(inspect(self.a,b,*self.args)[1]['reference'],'DISTINCT_FILES_BYTE_EQUAL')
    def test_diff(self):
        b=self.root/'b'; b.write_bytes(b'X'+self.raw[1:])
        with self.assertRaisesRegex(ValueError,'differ'):inspect(self.a,b,*self.args)
    def test_collision(self):
        with self.assertRaises(FileExistsError):copy_new(b'wrong',self.a)
        self.assertEqual(self.a.read_bytes(),self.raw)
    def test_fixed_digest(self):
        with self.assertRaisesRegex(ValueError,'SHA-256'):inspect(self.a,None,len(self.raw),'0'*64,1)
    def test_ref_missing(self):
        with self.assertRaises(FileNotFoundError):inspect(self.a,self.root/'missing',*self.args)
if __name__=="__main__":unittest.main()
