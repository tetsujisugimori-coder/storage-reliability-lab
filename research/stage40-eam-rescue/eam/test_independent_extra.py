import sys
import unittest
from dataclasses import replace
from hashlib import sha256
from ledger40 import Source, Location
from test_ledger40 import fixture, receipt, obs, audit, DATA

class IndependentFixExtra(unittest.TestCase):
    def test_unrelated_owned_orphan_is_scoped(self):
        l=fixture(); l.locations['b-lost']=Location('case-b','missing','b-lost'); l.authority['b-lost']=('case-b','missing')
        self.assertEqual(audit(l)['formal'],'PASS_MODEL_ONLY')
        self.assertEqual(audit(l,'rep-b')['scope']['case'],'HOLD')

    def test_unattributed_orphan_stops_ledger(self):
        l=fixture(); l.locations['unknown']=Location('case-b','missing','unknown')
        self.assertEqual(audit(l)['scope']['ledger'],'HOLD')

    def test_source_changed_without_anchor_holds(self):
        l=fixture(); l.sources[('case-a',2)]=Source('case-a',2,3,sha256(b'bad').hexdigest())
        self.assertEqual(audit(l)['formal'],'HOLD')

    def test_independent_source_anchor_unverified_holds_global(self):
        l=fixture(); l.source_authority_verified=False
        self.assertEqual(audit(l)['scope']['ledger'],'HOLD')

    def test_forged_retired_holds(self):
        l=fixture(); l.locations['a-old']=replace(l.locations['a-old'],status='RETIRED')
        self.assertEqual(audit(l)['formal'],'HOLD')

    def test_invalid_replica_container_returns_hold(self):
        l=fixture(); l.replicas=None
        try:
            r=audit(l)['formal']
        except Exception as e:
            r='EXCEPTION:'+type(e).__name__
        self.assertEqual(r,'HOLD')

    def test_interrupted_commit_never_exposes_half_retirement(self):
        l=fixture()
        fired=[]
        def trace(frame,event,arg):
            if frame.f_code.co_name=='move_and_retire' and event=='line':
                import linecache
                if 'self._state = State(locations, history)' in linecache.getline(frame.f_code.co_filename,frame.f_lineno):
                    fired.append(True)
                    raise RuntimeError('injected interruption before state publish')
            return trace
        try:
            sys.settrace(trace)
            try: l.move_and_retire(receipt(),obs(),obs())
            except RuntimeError: pass
        finally:
            sys.settrace(None)
        self.assertTrue(fired)
        self.assertEqual((l.locations['a-old'].status,len(l.history)),('ACTIVE',0))

if __name__=='__main__': unittest.main(verbosity=2)
