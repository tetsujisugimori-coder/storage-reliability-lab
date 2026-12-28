import sys
import unittest
from test_ledger40 import fixture, receipt, obs


class AtomicStateTests(unittest.TestCase):
    def test_exception_before_state_publish_keeps_original(self):
        ledger=fixture()
        fired=[]
        def trace(frame,event,arg):
            if frame.f_code.co_name == 'move_and_retire' and event == 'line':
                import linecache
                if 'self._state = State(locations, history)' in linecache.getline(frame.f_code.co_filename,frame.f_lineno):
                    fired.append(True)
                    raise RuntimeError('synthetic interruption before state publish')
            return trace
        try:
            sys.settrace(trace)
            result=ledger.move_and_retire(receipt(),obs(),obs())
        finally:
            sys.settrace(None)
        self.assertTrue(fired)
        self.assertEqual(result,'HOLD')
        self.assertEqual((ledger.locations['a-old'].status,len(ledger.history)),('ACTIVE',0))

    def test_state_publish_replaces_both_together(self):
        ledger=fixture()
        old=ledger._state
        self.assertEqual(ledger.move_and_retire(receipt(),obs(),obs()),'MOVE_RECORDED_MODEL_ONLY')
        self.assertEqual((old.locations['a-old'].status,len(old.history)),('ACTIVE',0))
        self.assertEqual((ledger.locations['a-old'].status,len(ledger.history)),('RETIRED',1))

    def test_invalid_replicas_is_hold_for_move(self):
        ledger=fixture();ledger.replicas=None
        self.assertEqual(ledger.move_and_retire(receipt(),obs(),obs()),'HOLD')
        self.assertEqual((ledger.locations['a-old'].status,len(ledger.history)),('ACTIVE',0))


if __name__ == '__main__': unittest.main(verbosity=2)
