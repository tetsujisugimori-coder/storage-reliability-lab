import unittest
from copy import deepcopy
from rescue_model import Coordinator, fingerprint


class BoundaryExtra(unittest.TestCase):
    def test_injected_valid_looking_envelope_has_no_authenticity(self):
        stores={'A':{}}; c=Coordinator(); document={'text':'x'}
        stores['A']['candidate-1']={'authority':c.authority,'request':'req',
            'candidate':'candidate-1','digest':fingerprint(document),'document':deepcopy(document)}
        self.assertNotEqual(c.send('req',document,'A',stores)[0], 'COMMITTED',
                            'synthetic envelope has no authenticated provenance')

    def test_reconciliation_matching_envelope_and_bad_other_stops(self):
        stores={'A':{},'B':{}}; c=Coordinator()
        c.send('req',{'text':'x'},'A',stores,failure='after_write')
        # Fault injection: same request previously attempted a second store with mismatching content.
        record=c.requests['req']; record['attempts'].append('B')
        stores['B'][record['candidate']]={'forged':'wrong'}
        self.assertEqual(c.query('req',stores)[0],'CONFLICT')

    def test_snapshot_recovery_preserves_envelope_binding(self):
        stores={'A':{}}; c=Coordinator()
        c.send('req',{'text':'x'},'A',stores,failure='after_write')
        restored=Coordinator(c.snapshot())
        self.assertEqual(restored.query('req',stores)[0],'COMMITTED')

if __name__=='__main__': unittest.main(verbosity=2)
