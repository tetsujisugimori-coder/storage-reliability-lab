import os, tempfile, unittest
from ledger import open_ledger, commit, verify, digest, Unknown
class Tests(unittest.TestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory(); self.db=open_ledger(os.path.join(self.tmp.name,'ledger.db')); self.p={'body':'synthetic','attachments':[],'collections':[],'tags':[],'metadata':{}}
 def tearDown(self): self.db.close(); self.tmp.cleanup()
 def test_commit_verify(self):
  self.assertEqual(commit(self.db,'x',0,self.p,'test','local'),1); self.assertTrue(verify(self.db,'x',1,digest(self.p)))
 def test_stale_writer(self):
  commit(self.db,'x',0,self.p,'test','local')
  with self.assertRaises(Unknown): commit(self.db,'x',0,self.p,'test','local')
 def test_partial_bundle(self):
  with self.assertRaises(ValueError): commit(self.db,'x',0,{'body':'x'},'test','local')
  self.assertEqual(self.db.execute('select count(*) from entries').fetchone()[0],0)
 def test_corruption(self):
  commit(self.db,'x',0,self.p,'test','local'); self.db.execute("update entries set payload='{}'")
  with self.assertRaises(Unknown): verify(self.db,'x',1,digest(self.p))
 def test_reopen(self):
  commit(self.db,'x',0,self.p,'test','local'); p=self.db.execute('pragma database_list').fetchone()[2]; self.db.close(); self.db=open_ledger(p); self.assertTrue(verify(self.db,'x',1,digest(self.p)))
if __name__=='__main__': unittest.main()
