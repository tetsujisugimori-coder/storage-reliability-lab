"""Additional fail-closed checks for corrupt synthetic in-memory ledgers."""
import unittest
from datetime import date
from eam_model import ReplicaReceipt, SourceReceipt, SyntheticLedger, digest

DATA=b'synthetic bytes'; NOW=date(2026,12,28); REQUIRED=date(2027,12,31)

class CorruptLedger(unittest.TestCase):
    def setUp(self):
        self.ledger=SyntheticLedger()
        self.source=SourceReceipt('evidence-a',len(DATA),digest(DATA),3)
        self.rep=ReplicaReceipt('evidence-a','replica-a','local',3,'owner',date(2028,1,1),'saver',('alias-a',))
        self.ledger.put_source(self.source);self.ledger.add_replica(self.rep)

    def audit(self):
        return self.ledger.audit('replica-a',fetch=lambda _:DATA,restore=lambda _:DATA,reviewer='reviewer',approved={'replica-a'},latest_generation=3,required_until=REQUIRED,today=NOW)

    def test_source_receipt_identity_corruption_is_not_accepted(self):
        self.ledger.sources[('evidence-a',3)]=SourceReceipt('evidence-b',len(DATA),digest(DATA),3)
        self.assertEqual(self.audit()['formal'],'HOLD')

    def test_orphan_index_reusing_known_alias_is_not_accepted(self):
        self.ledger.index['orphan-replica']=('alias-a',)
        self.assertEqual(self.audit()['formal'],'HOLD')

if __name__=='__main__': unittest.main(verbosity=2)
