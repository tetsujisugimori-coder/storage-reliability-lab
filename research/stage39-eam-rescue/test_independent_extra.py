"""Additional safe-boundary checks; all data and aliases are synthetic."""
import unittest
from dataclasses import replace
from datetime import date
from eam_model import CredentialLost, ReplicaReceipt, RouteBlocked, SourceReceipt, SyntheticLedger, digest

DATA=b'synthetic bytes'; NOW=date(2026,12,28); REQUIRED=date(2027,12,31)

class Extra(unittest.TestCase):
    def setUp(self):
        self.ledger=SyntheticLedger()
        self.source=SourceReceipt('evidence-a',len(DATA),digest(DATA),3)
        self.rep=ReplicaReceipt('evidence-a','replica-a','local',3,'owner',date(2028,1,1),'saver',('old',))
        self.ledger.put_source(self.source);self.ledger.add_replica(self.rep)

    def audit(self, **extra):
        opts=dict(fetch=lambda _:DATA,restore=lambda _:DATA,reviewer='reviewer',approved={'replica-a'},latest_generation=3,required_until=REQUIRED,today=NOW)
        opts.update(extra)
        return self.ledger.audit('replica-a',**opts)

    def test_legitimate_move_with_absent_old_alias_is_conservatively_held(self):
        self.ledger.move('replica-a','old','new')
        def fetch(alias):
            if alias=='old': raise FileNotFoundError()
            return DATA
        s=self.audit(fetch=fetch)
        self.assertEqual((s['direct_read'],s['identity'],s['absent'],s['formal']),('PARTIAL','PASS',1,'HOLD'))

    def test_source_id_corruption_stops_before_fetch(self):
        self.ledger.sources[('evidence-a',3)]=SourceReceipt('evidence-b',len(DATA),digest(DATA),3)
        calls=[];s=self.audit(fetch=lambda a:calls.append(a) or DATA)
        self.assertEqual((s['source_integrity'],s['formal'],calls),('CONFLICT','HOLD',[]))

    def test_replica_key_corruption_stops_before_fetch(self):
        self.ledger.replicas['replica-a']=replace(self.rep,replica_id='replica-b')
        calls=[];s=self.audit(fetch=lambda a:calls.append(a) or DATA)
        self.assertEqual((s['locator_integrity'],s['formal'],calls),('CONFLICT','HOLD',[]))

    def test_unknown_required_date_fails_closed(self):
        for value in (None,True,'2027-12-31'):
            with self.subTest(kind=type(value).__name__):
                s=self.audit(required_until=value)
                self.assertEqual((s['retention'],s['formal']),('UNKNOWN','HOLD'))

    def test_distinct_handoff_cannot_equal_saver(self):
        for value in (None,'','  ',' saver '):
            with self.subTest(kind=type(value).__name__):
                self.assertEqual(self.audit(reviewer=value)['formal'],'HOLD')

    def test_two_failure_types_are_counted_separately(self):
        self.ledger.move('replica-a','old','new')
        def fetch(alias):
            if alias=='old': raise CredentialLost()
            raise RouteBlocked()
        s=self.audit(fetch=fetch)
        self.assertEqual((s['direct_read'],s['credential_lost'],s['route_blocked'],s['formal']),('PARTIAL',1,1,'HOLD'))

    def test_orphan_index_blocks_even_if_unrelated(self):
        self.ledger.index['orphan']=('unrelated',)
        calls=[];s=self.audit(fetch=lambda a:calls.append(a) or DATA)
        self.assertEqual((s['locator_integrity'],s['formal'],calls),('CONFLICT','HOLD',[]))

if __name__=='__main__': unittest.main(verbosity=2)
