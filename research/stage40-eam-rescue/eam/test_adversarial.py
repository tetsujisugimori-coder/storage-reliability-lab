import unittest
from dataclasses import replace
from ledger40 import Location, Observation
from test_ledger40 import fixture, receipt, obs, audit, DATA

class IndependentAdversarial(unittest.TestCase):
    def test_unrelated_attributed_orphan_does_not_block_a(self):
        l=fixture(); l.locations['lost-b']=Location('case-b','missing','lost-b'); l.authority['lost-b']=('case-b','missing')
        self.assertEqual(audit(l)['formal'],'PASS_MODEL_ONLY')
        self.assertEqual(audit(l,'rep-b')['scope']['case'],'HOLD')

    def test_unattributed_orphan_holds_globally(self):
        l=fixture(); l.locations['unknown']=Location('case-b','missing','unknown')
        self.assertEqual(audit(l)['scope']['ledger'],'HOLD')

    def test_directly_forged_retired_without_receipt_holds(self):
        l=fixture(); l.locations['a-old']=replace(l.locations['a-old'],status='RETIRED')
        self.assertEqual(audit(l)['formal'],'HOLD')

    def test_move_with_another_replica_approval_holds(self):
        l=fixture(); self.assertEqual(l.move_and_retire(receipt(approved_replica='rep-b'),obs(),obs()),'HOLD')
        self.assertEqual(l.locations['a-old'].status,'ACTIVE')

    def test_move_with_another_replica_restore_holds(self):
        l=fixture(); self.assertEqual(l.move_and_retire(receipt(),obs(),obs(replica='rep-b')),'HOLD')
        self.assertEqual(l.locations['a-old'].status,'ACTIVE')

    def test_broken_history_container_must_not_partly_retire(self):
        l=fixture(); l.history=()
        try:
            result=l.move_and_retire(receipt(),obs(),obs())
        except Exception:
            result='EXCEPTION'
        self.assertEqual(l.locations['a-old'].status,'ACTIVE',f'partial transition; result={result}')

    def test_corrupt_missing_owner_must_not_pass(self):
        l=fixture(); l.replicas['rep-a']=replace(l.replicas['rep-a'],owner='')
        self.assertEqual(audit(l)['formal'],'HOLD')

    def test_corrupt_missing_saver_must_not_pass(self):
        l=fixture(); l.replicas['rep-a']=replace(l.replicas['rep-a'],saver='')
        self.assertEqual(audit(l)['formal'],'HOLD')

    def test_corrupt_retention_boolean_must_not_pass(self):
        l=fixture(); l.replicas['rep-a']=replace(l.replicas['rep-a'],retained_through=True)
        observed={'a-old':DATA,'a-new':DATA}
        result=l.audit('rep-a',observed,approved={'rep-a'},reviewer='reader',required_through=1,latest_generation=2,restored=obs())
        self.assertEqual(result['formal'],'HOLD')

if __name__=='__main__': unittest.main(verbosity=2)
