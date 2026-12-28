import hashlib
import json
import unittest
from datetime import date
from custody_contract_v7 import Receipt, assess
import custody_contract as previous

DATA = b'synthetic fixture'
TODAY = date(2026, 12, 26)
ID = 'fixture'


class ContractTests(unittest.TestCase):
    def receipt(self, **changes):
        fields = dict(evidence=ID, generation=4, length=len(DATA), digest=hashlib.sha256(DATA).hexdigest(),
                      private_aliases=('PRIVATE_TEST_LOCATOR',), owner='synthetic', retain_until=date(2028, 1, 1))
        fields.update(changes)
        return Receipt(**fields)

    def check(self, receipt=None, index=None, contents=None, **kwargs):
        contents = {'PRIVATE_TEST_LOCATOR': DATA} if contents is None else contents
        def fetch(alias):
            value = contents.get(alias, FileNotFoundError())
            if isinstance(value, Exception):
                raise value
            return value
        options = dict(minimum_generation=4, latest_generation=4, today=TODAY, required_until=date(2027, 12, 26), saver='writer', reviewer='reader', approved_aliases=('PRIVATE_TEST_LOCATOR',))
        options.update(kwargs)
        return assess(ID, receipt, index or {}, fetch, **options)

    def test_relocation_and_receipt_only(self):
        s = self.check(self.receipt(), {ID: ['new']}, {'new': DATA})
        self.assertEqual((s['saved'], s['location'], s['identity'], s['formal']), ('RECEIPT', 'RESOLVED', 'PASS', 'HOLD'))

    def test_lost_index_receipt_still_resolves(self):
        s = self.check(self.receipt())
        self.assertEqual((s['location'], s['direct_read'], s['identity']), ('RESOLVED', 'PASS', 'PASS'))

    def test_missing_receipt_readable_is_not_identity(self):
        s = self.check(None, {ID: ['new']}, {'new': DATA})
        self.assertEqual((s['saved'], s['direct_read'], s['identity'], s['formal']), ('UNKNOWN', 'PASS', 'UNKNOWN', 'HOLD'))

    def test_multiple_replicas_and_mismatch(self):
        s = self.check(self.receipt(), {ID: ['bad']}, {'PRIVATE_TEST_LOCATOR': DATA, 'bad': b'other'})
        self.assertEqual((s['matches'], s['mismatches'], s['identity']), (1, 1, 'PASS'))

    def test_credential_loss_is_blocked_not_deleted(self):
        s = self.check(self.receipt(), contents={'PRIVATE_TEST_LOCATOR': PermissionError()})
        self.assertEqual((s['location'], s['direct_read'], s['identity']), ('UNKNOWN', 'BLOCKED', 'UNKNOWN'))

    def test_stale_and_unknown_generation_cannot_pass(self):
        for generation, expected in [(5, 'STALE'), (None, 'UNKNOWN')]:
            s = self.check(self.receipt(), minimum_generation=generation, restore=lambda _: DATA)
            self.assertEqual((s['generation_floor'], s['formal']), (expected, 'HOLD'))

    def test_floor_is_not_proof_of_latest(self):
        for latest, expected in [(None, 'UNKNOWN'), (5, 'MISMATCH')]:
            s = self.check(self.receipt(), latest_generation=latest, restore=lambda _: DATA)
            self.assertEqual((s['generation_floor'], s['latest'], s['formal']), ('PASS', expected, 'HOLD'))

    def test_retention_expired_or_missing_cannot_pass(self):
        for end, expected in [(date(2026, 1, 1), 'INSUFFICIENT'), (None, 'UNKNOWN')]:
            s = self.check(self.receipt(retain_until=end), restore=lambda _: DATA)
            self.assertEqual((s['retention'], s['formal']), (expected, 'HOLD'))

    def test_retention_requires_case_deadline_not_just_unexpired(self):
        unexpired = self.receipt(retain_until=date(2027, 1, 1))
        short = self.check(unexpired, restore=lambda _: DATA)
        unknown = self.check(self.receipt(), required_until=None, restore=lambda _: DATA)
        self.assertEqual((short['retention'], short['formal']), ('INSUFFICIENT', 'HOLD'))
        self.assertEqual((unknown['retention'], unknown['formal']), ('UNKNOWN', 'HOLD'))

    def test_handoff_requires_actual_separate_restoration(self):
        same = self.check(self.receipt(), reviewer='writer', restore=lambda _: DATA)
        failed = self.check(self.receipt(), restore=lambda _: b'different')
        good = self.check(self.receipt(), restore=lambda _: DATA)
        self.assertEqual((same['formal'], failed['formal'], good['formal']), ('HOLD', 'HOLD', 'PASS_MODEL_ONLY'))
        self.assertEqual(failed['restored'], 'FAIL')

    def test_public_result_contains_no_private_values(self):
        s = self.check(self.receipt(), restore=lambda _: DATA)
        text = json.dumps(s)
        for private in ('PRIVATE_TEST_LOCATOR', ID, DATA.decode(), self.receipt().digest):
            self.assertNotIn(private, text)

    def test_approval_and_restore_must_refer_to_same_replica(self):
        replicas = {'PRIVATE_TEST_LOCATOR': DATA, 'OTHER': DATA}
        def restore(alias):
            return DATA if alias == 'PRIVATE_TEST_LOCATOR' else b'bad restore'
        result = self.check(self.receipt(), {ID: ['OTHER']}, replicas, restore=restore,
                            approved_aliases=('OTHER',))
        self.assertEqual((result['identity'], result['restored'], result['formal']), ('PASS', 'PARTIAL', 'HOLD'))
        good = self.check(self.receipt(), {ID: ['OTHER']}, replicas, restore=restore,
                          approved_aliases=('PRIVATE_TEST_LOCATOR',))
        # The other replica still failed restoration, so conservatively hold.
        self.assertEqual(good['formal'], 'HOLD')

    def test_restore_denial_cannot_be_hidden_by_replica_order(self):
        def restoration(alias):
            if alias == 'OTHER':
                raise PermissionError()
            return DATA
        replicas = {'PRIVATE_TEST_LOCATOR': DATA, 'OTHER': DATA}
        for aliases in [('PRIVATE_TEST_LOCATOR', 'OTHER'), ('OTHER', 'PRIVATE_TEST_LOCATOR')]:
            with self.subTest(order=aliases):
                receipt = self.receipt(private_aliases=aliases)
                result = self.check(receipt, contents=replicas, restore=restoration)
                self.assertEqual((result['restored'], result['formal']), ('PARTIAL', 'HOLD'))

    def test_mixed_read_denial_and_missing_are_retained(self):
        receipt = self.receipt(private_aliases=('PRIVATE_TEST_LOCATOR', 'OTHER'))
        blocked = self.check(receipt, contents={'PRIVATE_TEST_LOCATOR': DATA, 'OTHER': PermissionError()},
                             restore=lambda _: DATA)
        missing = self.check(receipt, contents={'PRIVATE_TEST_LOCATOR': DATA, 'OTHER': FileNotFoundError()},
                             restore=lambda _: DATA)
        self.assertEqual((blocked['direct_read'], blocked['read_blocked'], blocked['read_missing'], blocked['formal']),
                         ('PARTIAL', 1, 0, 'HOLD'))
        self.assertEqual((missing['direct_read'], missing['read_blocked'], missing['read_missing']), ('PASS', 0, 1))

    def test_v1_only_had_unscoped_approval(self):
        r = self.receipt()
        old = previous.Receipt(r.evidence, r.generation, r.length, r.digest,
                               r.private_aliases, r.owner, r.retain_until)
        observed = previous.assess(ID, old, {ID: ['OTHER']}, lambda _: DATA,
                                   minimum_generation=4, latest_generation=4, today=TODAY,
                                   saver='writer', reviewer='reader',
                                   restore=lambda alias: DATA if alias == 'PRIVATE_TEST_LOCATOR' else b'bad restore',
                                   authorized=True)
        # V1 cannot express that only OTHER was approved while another copy was restored.
        self.assertEqual(observed['formal'], 'PASS_MODEL_ONLY')

    def test_missing_or_blank_actor_cannot_establish_separation(self):
        for saver, reviewer in [(None, 'reader'), ('writer', None), ('', 'reader'),
                                ('writer', ' '), (' writer ', 'writer')]:
            with self.subTest(saver=saver, reviewer=reviewer):
                result = self.check(self.receipt(), saver=saver, reviewer=reviewer,
                                    restore=lambda _: DATA)
                self.assertEqual(result['formal'], 'HOLD')

    def test_scalar_or_malformed_approval_cannot_approve_replica(self):
        for approved in ['xPRIVATE_TEST_LOCATORx', 'PRIVATE_TEST_LOCATOR', None,
                         ['PRIVATE_TEST_LOCATOR', None], {'PRIVATE_TEST_LOCATOR': True}]:
            with self.subTest(approval_type=type(approved).__name__):
                result = self.check(self.receipt(), approved_aliases=approved, restore=lambda _: DATA)
                self.assertEqual(result['formal'], 'HOLD')

    def test_missing_blank_or_invalid_owner_cannot_satisfy_retention(self):
        for owner in [None, '', ' ', 3]:
            with self.subTest(owner=owner):
                result = self.check(self.receipt(owner=owner), restore=lambda _: DATA)
                self.assertEqual((result['retention'], result['formal']), ('UNKNOWN', 'HOLD'))

    def test_invalid_or_boolean_generation_does_not_prove_freshness(self):
        for generation, minimum, latest in [(True, 1, 1), (4, True, 4), (4, 4, True), (-1, 0, 0)]:
            with self.subTest(generation=generation, minimum=minimum, latest=latest):
                result = self.check(self.receipt(generation=generation), minimum_generation=minimum,
                                    latest_generation=latest, restore=lambda _: DATA)
                self.assertEqual(result['formal'], 'HOLD')


if __name__ == '__main__':
    unittest.main(verbosity=2)
