import unittest, tempfile, sqlite3
from pathlib import Path
from unittest.mock import patch
import isolated_migration as m
class Independent(unittest.TestCase):
 def setUp(self):
  self.d=tempfile.TemporaryDirectory();self.s=Path(self.d.name)/'s.db';self.t=Path(self.d.name)/'t.db';m.init(self.s);m.init(self.t);m.source_write(self.s,'srl25 synthetic',b'\x00\xff');self.r=m.capture(self.s)
 def tearDown(self):self.d.cleanup()
 def test_source_write_lock(self):
  real_read=m.read; probes=[]
  def read(c):
   if not probes:
    rival=sqlite3.connect(self.s,timeout=0.05,isolation_level=None)
    try:
     with self.assertRaisesRegex(sqlite3.OperationalError,'database is locked'):rival.execute('BEGIN IMMEDIATE')
     probes.append('rival blocked')
    finally:rival.close()
   return real_read(c)
  with patch.object(m,'read',read): self.assertEqual(m.migrate(self.s,self.t,self.r,1),self.r)
  self.assertEqual(probes,['rival blocked']);m.source_write(self.s,'late');self.assertEqual(m.capture(self.t), self.r)
 def test_bool_fingerprint_rejected(self):
  self.r['payload']['generation']=True;self.r['sha256']=m.fingerprint(self.r['payload'])
  with self.assertRaisesRegex(m.Hold,'generation type'):m.migrate(self.s,self.t,self.r,1)
  self.assertEqual(m.capture(self.t)['payload']['generation'],0)
 def test_existing_generation_not_downgraded(self):
  c=m.connect(self.t)
  try:c.execute('UPDATE generation SET n=99')
  finally:c.close()
  with self.assertRaisesRegex(m.Hold,'target not empty'):m.migrate(self.s,self.t,self.r,1)
  self.assertEqual(m.capture(self.t)['payload']['generation'],99)
 def test_rescue_receipt_excluded_scope(self):
  m.migrate(self.s,self.t,self.r,1,rescue=('d','pending synthetic'))
  before=m.capture(self.t);c=m.connect(self.t)
  try:c.execute("UPDATE rescue SET body='changed'");c.execute("UPDATE receipt SET fingerprint='changed'")
  finally:c.close()
  self.assertEqual(m.capture(self.t),before) # limitation: fingerprint only notes, generation, attachments; independent rescue/receipt witness needed
 def test_scope_source_readonly_data_invariant(self):
  before=m.capture(self.s);m.migrate(self.s,self.t,before,1);self.assertEqual(m.capture(self.s),before)
if __name__=='__main__':unittest.main(verbosity=2)
