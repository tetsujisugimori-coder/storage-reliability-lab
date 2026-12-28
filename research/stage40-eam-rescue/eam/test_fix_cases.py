import unittest
from dataclasses import replace
from hashlib import sha256
from ledger40 import Source
from test_ledger40 import fixture, audit, obs


class AdditionalReviewCases(unittest.TestCase):
    def test_substituted_original_does_not_match_external_anchor(self):
        ledger = fixture()
        fake = b'not-the-original'
        ledger.sources[('case-a',2)] = Source('case-a',2,len(fake),sha256(fake).hexdigest())
        result=ledger.audit('rep-a', {'a-old':fake,'a-new':fake}, approved={'rep-a'}, reviewer='reader',
                            required_through=2027, latest_generation=2, restored=obs(fake))
        self.assertEqual(result['formal'], 'HOLD')
        self.assertEqual(result['scope']['case'], 'HOLD')

    def test_both_failure_causes_survive_partial(self):
        result=audit(fixture(), observed={'a-old':'DENIED','a-new':'CREDENTIAL_LOST'})
        self.assertEqual(result['direct'], 'PARTIAL')
        self.assertEqual(result['observation_counts'], {'CREDENTIAL_LOST':1,'DENIED':1})
        self.assertEqual(result['formal'], 'HOLD')

    def test_missing_source_anchor_is_global_hold(self):
        ledger=fixture(); ledger.source_authority_verified=False
        self.assertEqual(audit(ledger)['scope']['ledger'], 'HOLD')


if __name__ == '__main__':
    unittest.main(verbosity=2)
