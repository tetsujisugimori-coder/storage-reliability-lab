"""Expected observations of earlier unsafe model results, not safety passes."""
import unittest
from dataclasses import replace
from datetime import date
import eam_model_initial as initial
import eam_model_fix1 as first_fix

DATA = b'synthetic bytes'
NOW = date(2026, 12, 28)
REQUIRED = date(2027, 12, 31)


def setup(module):
    ledger = module.SyntheticLedger()
    source = module.SourceReceipt('synthetic', len(DATA), module.digest(DATA), 3)
    replica = module.ReplicaReceipt('synthetic', 'replica-a', 'local', 3, 'owner',
                                    date(2028, 1, 1), 'saver', ('alias-a', 'alias-old'))
    ledger.put_source(source)
    ledger.add_replica(replica)
    return ledger, source, replica


def audit(ledger, **kwargs):
    options = dict(fetch=lambda _: DATA, restore=lambda _: DATA, reviewer='reader',
                   approved={'replica-a'}, latest_generation=3, required_until=REQUIRED, today=NOW)
    options.update(kwargs)
    return ledger.audit('replica-a', **options)


class HistoricalFailures(unittest.TestCase):
    def test_initial_mismatch_is_hidden_by_match(self):
        ledger, _, _ = setup(initial)
        result = audit(ledger, fetch=lambda alias: DATA if alias == 'alias-a' else b'wrong')
        self.assertEqual((result['mismatch'], result['identity'], result['formal']), (1, 'PASS', 'PASS_MODEL_ONLY'))

    def test_initial_unknown_store_can_pass(self):
        ledger, _, replica = setup(initial)
        ledger.replicas['replica-a'] = replace(replica, store_kind=None)
        self.assertEqual(audit(ledger)['formal'], 'PASS_MODEL_ONLY')

    def test_initial_corrupt_index_can_pass(self):
        ledger, _, replica = setup(initial)
        ledger.add_replica(replace(replica, replica_id='replica-b', aliases=('alias-b',)))
        ledger.index['replica-a'] = ('alias-b',)
        self.assertEqual(audit(ledger)['formal'], 'PASS_MODEL_ONLY')

    def test_first_fix_accepts_corrupt_source_identity(self):
        ledger, source, _ = setup(first_fix)
        ledger.sources[(source.evidence_id, source.generation)] = replace(source, evidence_id='other')
        self.assertEqual(audit(ledger)['formal'], 'PASS_MODEL_ONLY')

    def test_first_fix_accepts_orphaned_locator_index(self):
        ledger, _, _ = setup(first_fix)
        ledger.index['orphan'] = ('alias-a',)
        self.assertEqual(audit(ledger)['formal'], 'PASS_MODEL_ONLY')


if __name__ == '__main__':
    unittest.main(verbosity=2)
