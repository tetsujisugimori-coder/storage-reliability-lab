import shutil
import sqlite3
import tempfile
import threading
import unittest
from pathlib import Path
from witness import Lab, Hold, digest

class Tests(unittest.TestCase):
    def setUp(self):
        self.s = tempfile.TemporaryDirectory()
        self.addCleanup(self.s.cleanup)
        self.p = Path(self.s.name)
        self.lab = Lab(self.p/'store.sqlite', self.p/'witness.sqlite')
        self.old = b'old\r\n'
        self.new = '新しい原稿\n'.encode()
        self.t1 = self.lab.save('doc',self.old,'synthetic-agent','')

    def test_normal(self):
        t2 = self.lab.save('doc',self.new,'synthetic-agent',self.t1)
        self.assertEqual(self.lab.verify('doc',t2),t2)
        self.assertEqual(self.lab.candidates('doc',t2)[0]["body"],self.new)

    def test_no_external_tip(self):
        with self.assertRaisesRegex(Hold,'UNKNOWN'):
            self.lab.save('doc',self.new,'agent',None)
        self.assertEqual(self.lab.verify('doc',self.t1),self.t1)

    def test_stale_tip(self):
        self.lab.save('doc',self.new,'agent',self.t1)
        with self.assertRaisesRegex(Hold,'trusted current'):
            self.lab.save('doc',b'stale','agent',self.t1)

    def test_original_only_rollback(self):
        shutil.copyfile(self.lab.store, self.p/'old')
        t2 = self.lab.save('doc',self.new,'agent',self.t1)
        shutil.copyfile(self.p/'old',self.lab.store)
        with self.assertRaisesRegex(Hold,'pending original'):
            self.lab.save('doc',b'rewind','agent',t2)

    def test_corollback(self):
        for p in (self.lab.store, self.lab.witness):
            shutil.copyfile(p,p.with_suffix('.bak'))
        t2 = self.lab.save('doc',self.new,'agent',self.t1)
        for p in (self.lab.store, self.lab.witness):
            shutil.copyfile(p.with_suffix('.bak'),p)
        with self.assertRaisesRegex(Hold,'trusted current'):
            self.lab.save('doc',b'rewind','agent',t2)
        with self.assertRaisesRegex(Hold,'UNKNOWN'):
            self.lab.verify('doc',None)
        # Explicit limitation: a stale external tip presented as current defeats this model.
        self.assertEqual(self.lab.verify('doc',self.t1),self.t1)

    def test_witness_tamper(self):
        with sqlite3.connect(self.lab.witness) as d:
            d.execute("UPDATE journal SET provenance='unverified' WHERE g=1")
        with self.assertRaisesRegex(Hold,'chain invalid'):
            self.lab.verify('doc',self.t1)

    def test_witness_offline(self):
        self.lab.witness.rename(self.p/'offline')
        with self.assertRaisesRegex(Hold,'unavailable'):
            self.lab.save('doc',self.new,'agent',self.t1)
        self.assertEqual(self.lab.candidates('doc',None)[0]['latestness'],'UNKNOWN')

    def test_partial_before_publish(self):
        with self.assertRaisesRegex(Hold,'interrupted after prepare'):
            self.lab.save('doc',self.new,'agent',self.t1,stop='after_prepare')
        self.assertEqual(self.lab.observe('doc')[-1][2],self.t1)
        with self.assertRaisesRegex(Hold,'pending original'):
            self.lab.save('doc',self.new,'agent',self.t1)
        self.assertEqual(self.lab.candidates('doc',self.t1)[0]['latestness'],'UNKNOWN')

    def test_partial_after_publish(self):
        with self.assertRaisesRegex(Hold,'after witness'):
            self.lab.save('doc',self.new,'agent',self.t1,stop='after_publish')
        t2=self.lab.observe('doc')[-1][2]
        with self.assertRaises(Hold):
            self.lab.verify('doc',t2)
        self.lab.reconcile_published('doc',t2)
        self.lab.reconcile_published('doc',t2)
        self.assertEqual(self.lab.verify('doc',t2),t2)

    def test_modified_pending_body(self):
        with self.assertRaises(Hold):
            self.lab.save('doc',self.new,'agent',self.t1,stop='after_publish')
        with sqlite3.connect(self.lab.store) as d:
            d.execute("UPDATE original SET body=? WHERE g=2",(b'other',))
        with self.assertRaisesRegex(Hold,'reconcile pending bytes'):
            self.lab.reconcile_published('doc',self.lab.observe('doc')[-1][2])

    def test_restore_old_and_nooverwrite(self):
        t2=self.lab.save('doc',self.new,'agent',self.t1)
        out=self.p/'quarantine'
        self.assertEqual(self.lab.restore('doc',self.t1,digest(self.old),out,t2)['latestness'],'STALE')
        with self.assertRaisesRegex(Hold,'not overwritten'):
            self.lab.restore('doc',t2,digest(self.new),out,t2)
        self.assertEqual(out.read_bytes(),self.old)
        self.assertEqual(self.lab.verify('doc',t2),t2)

    def test_restore_unconfirmed_and_corrupted(self):
        out=self.p/'quarantine'
        with self.assertRaisesRegex(Hold,'selected preview'):
            self.lab.restore('doc',self.t1,digest(self.new),out,None)
        self.assertFalse(out.exists())
        self.assertEqual(self.lab.restore('doc',self.t1,digest(self.old),out,None)['latestness'],'UNKNOWN')
        with sqlite3.connect(self.lab.store) as d:
            d.execute("UPDATE original SET body=?",(b'old\n',))
        with self.assertRaisesRegex(Hold,'selected preview'):
            self.lab.restore('doc',self.t1,digest(b'old\n'),self.p/'other',self.t1)

    def test_concurrent_writers(self):
        start=threading.Barrier(2)
        outcomes=[]
        def worker(body):
            start.wait()
            try:
                outcomes.append(('success',self.lab.save('doc',body,'agent',self.t1)))
            except Hold:
                outcomes.append(('rejected',''))
        cases=[threading.Thread(target=worker,args=(b,)) for b in (b'a',b'b')]
        for th in cases: th.start()
        for th in cases: th.join()
        self.assertCountEqual([o[0] for o in outcomes],['success','rejected'])
        tip=next(t for k,t in outcomes if k=='success')
        self.assertEqual(self.lab.verify('doc',tip),tip)

    def test_samefile_and_hardlink(self):
        with self.assertRaises(Hold):
            Lab(self.lab.store,self.lab.store)
        import os
        alias=self.p/'same-store'
        os.link(self.lab.store,alias)
        with self.assertRaises(Hold):
            Lab(self.lab.store,alias)

    def test_real_subprocess_exit_after_witness(self):
        import subprocess, sys
        command="""import os,sys
from witness import Lab
lab=Lab(sys.argv[1],sys.argv[2])
def fault(stage):
    if stage=='after_publish': os._exit(77)
lab.save('doc',b'crash', 'child-synthetic',sys.argv[3],fault_hook=fault)
"""
        r=subprocess.run([sys.executable,'-c',command,str(self.lab.store),
                          str(self.lab.witness),self.t1],timeout=5)
        self.assertEqual(r.returncode,77)
        published=self.lab.observe('doc')[-1][2]
        with self.assertRaises(Hold):
            self.lab.verify('doc',published)
        self.lab.reconcile_published('doc',published)
        self.assertEqual(self.lab.candidates('doc',published)[0]['body'],b'crash')

    def test_recovery_permission_failure_keeps_source(self):
        with self.assertRaises(OSError):
            self.lab.restore('doc',self.t1,digest(self.old),self.p/'missing'/'target',self.t1)
        self.assertEqual(self.lab.verify('doc',self.t1),self.t1)

    def test_new_generation_during_recovery_demotes_latestness(self):
        import os
        from unittest.mock import patch
        link = os.link
        new_tip = []
        def interleaved(*args, **kwargs):
            new_tip.append(self.lab.save('doc',self.new,'concurrent',self.t1))
            return link(*args, **kwargs)
        out=self.p/'quarantine'
        with patch('witness.os.link',side_effect=interleaved):
            result=self.lab.restore('doc',self.t1,digest(self.old),out,self.t1)
        self.assertEqual((result['recovery'],result['preview_latestness'],result['latestness'],
                          result['observed_tip']),('PASS','PASS','UNKNOWN',new_tip[0]))
        self.assertEqual(out.read_bytes(),self.old)
