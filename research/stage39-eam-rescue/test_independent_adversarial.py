"""Independent fail-closed expectations over synthetic data only."""
import unittest
from dataclasses import replace
from datetime import date
from eam_model import ReplicaReceipt, SourceReceipt, SyntheticLedger, CredentialLost, RouteBlocked, digest

DATA=b'synthetic bytes'; NOW=date(2026,12,28); REQUIRED=date(2027,12,31)

class Adversarial(unittest.TestCase):
    def setUp(self):
        self.ledger=SyntheticLedger()
        self.source=SourceReceipt('synthetic',len(DATA),digest(DATA),3)
        self.rep=ReplicaReceipt('synthetic','replica-a','local',3,'owner',date(2028,1,1),'saver',('alias-a','alias-old'))
        self.ledger.put_source(self.source); self.ledger.add_replica(self.rep)

    def audit(self, **overrides):
        opts=dict(fetch=lambda _: DATA,restore=lambda _:DATA,reviewer='reviewer',approved={'replica-a'},latest_generation=3,required_until=REQUIRED,today=NOW)
        opts.update(overrides)
        return self.ledger.audit('replica-a', **opts)

    def test_mismatch_must_not_be_hidden_by_another_alias(self):
        result=self.audit(fetch=lambda alias: DATA if alias=='alias-a' else b'bad')
        self.assertEqual(result['mismatch'],1)
        self.assertEqual(result['formal'],'HOLD')

    def test_unknown_medium_must_not_be_treated_as_eligible(self):
        self.ledger.replicas['replica-a']=replace(self.rep,store_kind=None)
        self.assertEqual(self.audit()['formal'],'HOLD')

    def test_corrupt_index_must_not_bind_other_replica(self):
        a=replace(self.rep,aliases=())
        ledger=SyntheticLedger();ledger.put_source(self.source);ledger.add_replica(a)
        ledger.add_replica(replace(self.rep,replica_id='replica-b',aliases=('alias-b',)))
        ledger.index['replica-a']=('alias-b',)
        s=ledger.audit('replica-a',fetch=lambda _:DATA,restore=lambda _:DATA,reviewer='reader',approved={'replica-a'},latest_generation=3,required_until=REQUIRED,today=NOW)
        self.assertEqual(s['formal'],'HOLD')

    def test_approval_of_other_replica_not_transferred(self):
        self.assertEqual(self.audit(approved={'replica-b'})['formal'],'HOLD')

    def test_lost_credential_and_route_are_distinct(self):
        def lost(_): raise CredentialLost()
        def blocked(_): raise RouteBlocked()
        a=self.audit(fetch=lost);b=self.audit(fetch=blocked)
        self.assertEqual((a['credential_lost'],a['formal']),(2,'HOLD'))
        self.assertEqual((b['route_blocked'],b['formal']),(2,'HOLD'))

    def test_missing_required_holding_date_cannot_pass(self):
        self.assertEqual(self.audit(required_until=None)['formal'],'HOLD')

if __name__=='__main__': unittest.main(verbosity=2)
