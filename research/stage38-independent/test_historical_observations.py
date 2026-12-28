"""Reproduce historical unsafe results; a passing test confirms the old FAIL."""
import hashlib
import unittest
from datetime import date
import custody_contract_v2 as v2
import custody_contract_v3 as v3
import custody_contract_v4 as v4
import custody_contract_v5 as v5
import custody_contract_v6 as v6

DATA = b'synthetic only'
TODAY = date(2026, 12, 28)


def run(module, *, saver='writer', reviewer='reader', approvals=('A',), owner='owner',
        aliases=('A',), fetch=lambda _: DATA, restore=lambda _: DATA):
    receipt = module.Receipt('fixture', 3, len(DATA), hashlib.sha256(DATA).hexdigest(),
                             aliases, owner, date(2028, 1, 1))
    return module.assess('fixture', receipt, {}, fetch, minimum_generation=3,
                         latest_generation=3, today=TODAY, saver=saver, reviewer=reviewer,
                         restore=restore, approved_aliases=approvals)


class HistoricalFailures(unittest.TestCase):
    def test_v2_missing_actor_and_scalar_approval_can_pass(self):
        self.assertEqual(run(v2, reviewer=None)['formal'], 'PASS_MODEL_ONLY')
        self.assertEqual(run(v2, saver=None)['formal'], 'PASS_MODEL_ONLY')
        self.assertEqual(run(v2, approvals='prefix-A-suffix')['formal'], 'PASS_MODEL_ONLY')

    def test_v3_blank_owner_can_pass(self):
        result = run(v3, owner='  ')
        self.assertEqual((result['retention'], result['formal']), ('PASS', 'PASS_MODEL_ONLY'))

    def test_v4_restoration_depends_on_replica_order(self):
        def restore(alias):
            if alias == 'B':
                raise PermissionError()
            return DATA
        ab = run(v4, aliases=('A', 'B'), restore=restore)
        ba = run(v4, aliases=('B', 'A'), restore=restore)
        self.assertEqual((ab['restored'], ab['formal']), ('BLOCKED', 'HOLD'))
        self.assertEqual((ba['restored'], ba['formal']), ('PASS', 'PASS_MODEL_ONLY'))

    def test_v5_hides_denied_replica(self):
        def denied(alias):
            if alias == 'B':
                raise PermissionError()
            return DATA
        def absent(alias):
            if alias == 'B':
                raise FileNotFoundError()
            return DATA
        self.assertEqual(run(v5, aliases=('A', 'B'), fetch=denied),
                         run(v5, aliases=('A', 'B'), fetch=absent))

    def test_v6_checks_expiration_not_case_required_deadline(self):
        receipt = v6.Receipt('fixture', 3, len(DATA), hashlib.sha256(DATA).hexdigest(),
                             ('A',), 'owner', date(2027, 1, 1))
        result = v6.assess('fixture', receipt, {}, lambda _: DATA, minimum_generation=3,
                           latest_generation=3, today=TODAY, saver='writer', reviewer='reader',
                           restore=lambda _: DATA, approved_aliases=('A',))
        # This previously looked like PASS even if a case required retention through 2028.
        self.assertEqual((result['retention'], result['formal']), ('PASS', 'PASS_MODEL_ONLY'))


if __name__ == '__main__':
    unittest.main(verbosity=2)
