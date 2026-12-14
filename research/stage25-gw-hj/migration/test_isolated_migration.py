import copy, tempfile, unittest, sqlite3, os
from pathlib import Path
from isolated_migration import *
class TestMigration(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.s=Path(self.temp.name)/'source.db';self.t=Path(self.temp.name)/'target.db'
        init(self.s);init(self.t);source_write(self.s,'合成原稿',b'\x00\xff\x01')
        self.r=capture(self.s)
    def tearDown(self):self.temp.cleanup()
    def runm(self,**kw):return migrate(self.s,self.t,self.r,1,**kw)
    def test_normal_attachment_and_note(self):self.assertEqual(self.runm(),self.r)
    def test_capture_nonmutation(self):self.assertEqual(capture(self.s),self.r)
    def test_rescue_separate(self):
        self.runm(rescue=('draft1','未確定'))
        with connect(self.t) as c:self.assertEqual(c.execute('SELECT * FROM rescue').fetchall(),[('draft1','未確定')])
        self.assertEqual(capture(self.t),self.r)
    def test_late_source_write(self):
        self.runm();source_write(self.s,'旧版遅延',b'old')
        self.assertEqual(capture(self.t),self.r);self.assertNotEqual(capture(self.s),self.r)
    def test_stale_after_capture(self):
        source_write(self.s,'新しい世代')
        with self.assertRaisesRegex(Hold,'source changed'):self.runm()
        self.assertEqual(capture(self.t)['payload']['generation'],0)
    def test_old_zip_floor(self):
        with self.assertRaisesRegex(Hold,'below independent floor'):migrate(self.s,self.t,self.r,2)
    def test_same_path(self):
        with self.assertRaisesRegex(Hold,'shared'):migrate(self.s,self.s,self.r,1)
    def test_shared_hardlink(self):
        alias=self.t.parent/'alias.db';os.link(self.s,alias)
        with self.assertRaisesRegex(Hold,'shared'):migrate(self.s,alias,self.r,1)
    def test_tamper(self):
        self.r['payload']['notes'][0][2]='別本文'
        with self.assertRaisesRegex(Hold,'fingerprint'):self.runm()
    def test_mixed(self):
        self.r['payload']['attachments'][0][2]=0;self.r['sha256']=fingerprint(self.r['payload'])
        with self.assertRaisesRegex(Hold,'generation inconsistency|invalid attachment type'):self.runm()
    def test_interrupt_then_retry(self):
        with self.assertRaisesRegex(Hold,'interruption'):self.runm(fault='after-notes')
        self.assertEqual(capture(self.t)['payload']['notes'],[]);self.assertEqual(self.runm(),self.r)
    def test_before_commit(self):
        with self.assertRaisesRegex(Hold,'interruption'):self.runm(fault='before-commit')
        self.assertEqual(capture(self.t)['payload']['generation'],0)
    def test_ack_lost(self):
        with self.assertRaisesRegex(Hold,'acknowledgement'):self.runm(fault='after-commit')
        self.assertEqual(capture(self.t),self.r)
        with self.assertRaisesRegex(Hold,'already has'):self.runm()
    def test_deleted(self):
        source_write(self.s,'削除',deleted=True);self.r=capture(self.s)
        self.assertEqual(self.runm(),self.r);self.assertEqual(self.r['payload']['attachments'],[])
    def test_nonempty_target(self):
        source_write(self.t,'別原稿')
        with self.assertRaisesRegex(Hold,'not empty'):self.runm()
        self.assertEqual(capture(self.t)['payload']['notes'][0][2],'別原稿')
    def test_bool_generation(self):
        self.r['payload']['generation']=True;self.r['sha256']=fingerprint(self.r['payload'])
        with self.assertRaisesRegex(Hold,'invalid independent floor'):self.runm()
    def test_empty_target_high_generation(self):
        with connect(self.t) as c:c.execute('UPDATE generation SET n=99')
        with self.assertRaisesRegex(Hold,'not empty'):self.runm()
        self.assertEqual(capture(self.t)['payload']['generation'],99)
    def test_existing_rescue(self):
        with connect(self.t) as c:c.execute("INSERT INTO rescue VALUES ('other','keep')")
        with self.assertRaisesRegex(Hold,'not empty'):self.runm()
        with connect(self.t) as c:self.assertEqual(c.execute('SELECT * FROM rescue').fetchall(),[('other','keep')])
if __name__=='__main__':unittest.main(verbosity=2)
