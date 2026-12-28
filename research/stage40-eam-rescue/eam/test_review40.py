import linecache
import sys
import unittest
from dataclasses import replace
from ledger40 import Location, Source
from test_ledger40 import fixture,receipt,obs,audit

class IndependentReview40(unittest.TestCase):
    def test_exception_before_publish_is_observed_and_preserves_both(self):
        l=fixture(); fired=[]
        def trace(frame,event,arg):
            if frame.f_code.co_name=='move_and_retire' and event=='line' and 'self._state = State(locations, history)' in linecache.getline(frame.f_code.co_filename,frame.f_lineno):
                fired.append(True); raise RuntimeError('injected before publish')
            return trace
        try:
            sys.settrace(trace); result=l.move_and_retire(receipt(),obs(),obs())
        finally: sys.settrace(None)
        self.assertTrue(fired); self.assertEqual(result,'HOLD')
        self.assertEqual((l.locations['a-old'].status,len(l.history)),('ACTIVE',0))

    def test_exception_after_publish_keeps_both_and_requires_requery(self):
        l=fixture(); fired=[]
        def trace(frame,event,arg):
            if frame.f_code.co_name=='move_and_retire' and event=='line' and "return 'MOVE_RECORDED_MODEL_ONLY'" in linecache.getline(frame.f_code.co_filename,frame.f_lineno):
                fired.append(True); raise RuntimeError('injected after publish')
            return trace
        try:
            sys.settrace(trace)
            with self.assertRaises(RuntimeError): l.move_and_retire(receipt(),obs(),obs())
        finally: sys.settrace(None)
        self.assertTrue(fired); self.assertEqual((l.locations['a-old'].status,len(l.history)),('RETIRED',1))
        self.assertEqual(audit(l)['formal'],'PASS_MODEL_ONLY')

    def test_same_case_orphan_blocks_case(self):
        l=fixture(); l.locations['lost']=Location('case-a','missing','lost'); l.authority['lost']=('case-a','missing')
        self.assertEqual(audit(l)['scope']['case'],'HOLD')

    def test_no_replica_or_anchor_never_passes(self):
        l=fixture(); l.replicas=None; self.assertEqual(audit(l)['formal'],'HOLD')
        l=fixture(); l.source_authority_verified=False; self.assertEqual(audit(l)['formal'],'HOLD')

if __name__=='__main__': unittest.main(verbosity=2)
