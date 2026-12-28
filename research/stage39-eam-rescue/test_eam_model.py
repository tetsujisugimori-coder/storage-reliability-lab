import json
import unittest
from dataclasses import replace
from datetime import date
from eam_model import CredentialLost, ReplicaReceipt, RouteBlocked, SourceReceipt, SyntheticLedger, digest

NOW = date(2026, 12, 28)
DEADLINE = date(2027, 12, 31)
PAYLOAD = b'synthetic evidence generation 3'


class EamModelTests(unittest.TestCase):
    def setUp(self):
        self.ledger = SyntheticLedger()
        self.source = SourceReceipt('evidence-synthetic', len(PAYLOAD), digest(PAYLOAD), 3)
        self.rep = ReplicaReceipt('evidence-synthetic', 'replica-synthetic', 'local', 3,
                                  'owner', date(2028, 1, 1), 'writer', ('private-locator-old',))
        self.ledger.put_source(self.source)
        self.ledger.add_replica(self.rep)

    def audit(self, **options):
        args = dict(fetch=lambda _: PAYLOAD, restore=lambda _: PAYLOAD, reviewer='reader',
                    approved={'replica-synthetic'}, latest_generation=3, required_until=DEADLINE,
                    today=NOW)
        args.update(options)
        return self.ledger.audit('replica-synthetic', **args)

    def test_formal_and_registration_are_separate_model_only(self):
        before = self.audit()
        self.assertEqual((before['formal'], before['intake'], before['registration']),
                         ('PASS_MODEL_ONLY', 'READY_MODEL_ONLY', 'HOLD'))
        self.assertEqual(self.audit(commit_requested=True)['registration'], 'PASS_MODEL_ONLY')

    def test_missing_proof_never_promotes_formal_or_registration(self):
        for options in ({'reviewer': None}, {'reviewer': 'writer'}, {'restore': None},
                        {'approved': set()}, {'latest_generation': None}, {'required_until': None}):
            with self.subTest(case=tuple(options)):
                s = self.audit(commit_requested=True, **options)
                self.assertEqual((s['formal'], s['registration']), ('HOLD', 'HOLD'))

    def test_location_move_preserves_stable_identity_and_history(self):
        self.ledger.move(self.rep.replica_id, 'private-locator-old', 'private-locator-new')
        s = self.audit()
        self.assertEqual((s['matched'], s['formal']), (2, 'PASS_MODEL_ONLY'))
        self.assertEqual(self.ledger.replicas[self.rep.replica_id].evidence_id, self.source.evidence_id)
        self.assertEqual(len(self.ledger.movements), 1)

    def test_receipt_fallback_when_index_missing(self):
        self.ledger.index.clear()
        self.assertEqual((self.audit()['location'], self.audit()['identity']), ('RESOLVED', 'PASS'))

    def test_receipt_only_does_not_imply_location_or_read(self):
        self.ledger.index.clear()
        def missing(_):
            raise FileNotFoundError()
        s = self.audit(fetch=missing)
        self.assertEqual((s['prior_save'], s['location'], s['direct_read'], s['formal']),
                         ('RECEIPT', 'UNKNOWN', 'ABSENT', 'HOLD'))

    def test_missing_source_anchor_never_becomes_identity_pass(self):
        self.ledger.sources.clear()
        s = self.audit(commit_requested=True)
        self.assertEqual((s['prior_save'], s['direct_read'], s['identity'], s['formal'], s['registration']),
                         ('RECEIPT', 'PASS', 'UNKNOWN', 'HOLD', 'HOLD'))

    def test_multiple_stores_and_replicas_preserve_one_evidence_identity(self):
        for store in ('library', 'drive', 'local', 'ssd', 'github'):
            replica_id = 'replica-' + store
            self.ledger.add_replica(replace(self.rep, replica_id=replica_id, store_kind=store,
                                            aliases=('alias-' + store,)))
            s = self.ledger.audit(replica_id, fetch=lambda _: PAYLOAD, restore=lambda _: PAYLOAD,
                                  reviewer='reader', approved={replica_id}, latest_generation=3,
                                  required_until=DEADLINE, today=NOW)
            self.assertEqual(s['formal'], 'PASS_MODEL_ONLY')
            self.assertEqual(self.ledger.replicas[replica_id].evidence_id, self.source.evidence_id)

    def test_same_name_or_same_bytes_do_not_transfer_approval(self):
        self.ledger.add_replica(replace(self.rep, replica_id='replica-other', aliases=('same-filename',)))
        s = self.ledger.audit('replica-other', fetch=lambda _: PAYLOAD, restore=lambda _: PAYLOAD,
                              reviewer='reader', approved={'replica-synthetic'}, latest_generation=3,
                              required_until=DEADLINE, today=NOW)
        self.assertEqual((s['identity'], s['approval'], s['formal']), ('PASS', 'UNKNOWN', 'HOLD'))

    def test_identity_mismatch_does_not_mean_absence(self):
        s = self.audit(fetch=lambda _: b'synthetic wrong bytes')
        self.assertEqual((s['location'], s['direct_read'], s['identity'], s['formal']),
                         ('RESOLVED', 'PASS', 'FAIL', 'HOLD'))

    def test_distinct_failure_kinds(self):
        for error, status, key in ((FileNotFoundError(), 'ABSENT', 'absent'),
                                   (PermissionError(), 'READ_DENIED', 'read_denied'),
                                   (CredentialLost(), 'CREDENTIAL_LOST', 'credential_lost'),
                                   (RouteBlocked(), 'ROUTE_BLOCKED', 'route_blocked')):
            def raise_error(_, err=error):
                raise err
            with self.subTest(kind=status):
                s = self.audit(fetch=raise_error)
                self.assertEqual((s['direct_read'], s[key], s['formal']), (status, 1, 'HOLD'))

    def test_lost_access_of_one_alias_is_not_hidden_by_another(self):
        self.ledger.move(self.rep.replica_id, 'private-locator-old', 'private-locator-new')
        def fetch(alias):
            if alias.endswith('old'):
                raise CredentialLost()
            return PAYLOAD
        s = self.audit(fetch=fetch)
        self.assertEqual((s['direct_read'], s['credential_lost'], s['formal']), ('PARTIAL', 1, 'HOLD'))

    def test_stale_generation_and_unknown_latest_are_separate(self):
        self.assertEqual(self.audit(latest_generation=4)['latest'], 'STALE')
        self.assertEqual(self.audit(latest_generation=None)['latest'], 'UNKNOWN')
        self.assertEqual(self.audit(latest_generation=True)['latest'], 'UNKNOWN')

    def test_new_generation_retains_identity_but_changes_content_anchor(self):
        new_payload = b'synthetic evidence generation 4'
        new_source = SourceReceipt(self.source.evidence_id, len(new_payload), digest(new_payload), 4)
        self.ledger.put_source(new_source)
        self.ledger.add_replica(replace(self.rep, replica_id='replica-new', generation=4, aliases=('new',)))
        s = self.ledger.audit('replica-new', fetch=lambda _: new_payload, restore=lambda _: new_payload,
                              reviewer='reader', approved={'replica-new'}, latest_generation=4,
                              required_until=DEADLINE, today=NOW)
        self.assertEqual((s['identity'], s['latest'], s['formal']), ('PASS', 'PASS', 'PASS_MODEL_ONLY'))
        self.assertEqual(self.audit(latest_generation=4)['formal'], 'HOLD')

    def test_conflicting_receipt_same_generation_or_replica_is_rejected(self):
        with self.assertRaises(ValueError):
            self.ledger.put_source(replace(self.source, length=self.source.length + 1))
        with self.assertRaises(ValueError):
            self.ledger.add_replica(replace(self.rep, evidence_id='another-evidence'))

    def test_locator_rebinding_between_replicas_is_rejected(self):
        with self.assertRaises(ValueError):
            self.ledger.add_replica(replace(self.rep, replica_id='replica-other'))
        self.ledger.add_replica(replace(self.rep, replica_id='replica-other', aliases=('other-alias',)))
        with self.assertRaises(ValueError):
            self.ledger.move('replica-other', 'other-alias', 'private-locator-old')

    def test_handoff_has_no_shared_mutable_ledger(self):
        receiver = self.ledger.handoff()
        receiver.move(self.rep.replica_id, 'private-locator-old', 'handoff-new')
        self.assertEqual(self.ledger.index[self.rep.replica_id], ('private-locator-old',))
        self.assertEqual(len(receiver.movements), 1)
        self.assertEqual(len(self.ledger.movements), 0)

    def test_public_output_does_not_contain_ids_locations_hash_or_bytes(self):
        public = json.dumps(self.audit())
        for hidden in (self.rep.evidence_id, self.rep.replica_id, self.rep.aliases[0],
                       self.source.sha256, PAYLOAD.decode()):
            self.assertNotIn(hidden, public)

    def test_same_replica_matching_and_mismatching_aliases_hold(self):
        self.ledger.move(self.rep.replica_id, 'private-locator-old', 'private-locator-new')
        def fetch(alias):
            return b'wrong bytes' if alias.endswith('old') else PAYLOAD
        s = self.audit(fetch=fetch, commit_requested=True)
        self.assertEqual((s['matched'], s['mismatch'], s['identity'], s['formal'], s['registration']),
                         (1, 1, 'PARTIAL', 'HOLD', 'HOLD'))

    def test_missing_or_unrecognized_store_kind_never_passes(self):
        for kind in (None, '', 'unknown'):
            with self.subTest(kind=kind):
                self.ledger.replicas[self.rep.replica_id] = replace(self.rep, store_kind=kind)
                s = self.audit(commit_requested=True)
                self.assertEqual((s['store_type'], s['formal'], s['registration']), ('UNKNOWN', 'HOLD', 'HOLD'))

    def test_corrupted_index_cross_replica_rebinding_holds_without_read(self):
        self.ledger.add_replica(replace(self.rep, replica_id='replica-other', aliases=('other-alias',)))
        self.ledger.index[self.rep.replica_id] = ('other-alias',)
        calls = []
        s = self.audit(fetch=lambda alias: calls.append(alias) or PAYLOAD, commit_requested=True)
        self.assertEqual((s['locator_integrity'], s['formal'], s['registration']), ('CONFLICT', 'HOLD', 'HOLD'))
        self.assertEqual(calls, [])

    def test_malformed_other_index_holds_without_read(self):
        self.ledger.add_replica(replace(self.rep, replica_id='replica-other', aliases=('other-alias',)))
        self.ledger.index['replica-other'] = 'private-locator-old'
        calls = []
        s = self.audit(fetch=lambda alias: calls.append(alias) or PAYLOAD, commit_requested=True)
        self.assertEqual((s['locator_integrity'], s['formal']), ('UNKNOWN', 'HOLD'))
        self.assertEqual(calls, [])

    def test_corrupted_source_identity_holds_without_read(self):
        key = (self.source.evidence_id, self.source.generation)
        self.ledger.sources[key] = replace(self.source, evidence_id='different-evidence')
        calls = []
        s = self.audit(fetch=lambda alias: calls.append(alias) or PAYLOAD, commit_requested=True)
        self.assertEqual((s['source_integrity'], s['formal'], s['registration']), ('CONFLICT', 'HOLD', 'HOLD'))
        self.assertEqual(calls, [])

    def test_orphan_index_holds_without_read(self):
        self.ledger.index['unknown-replica'] = ('private-locator-old',)
        calls = []
        s = self.audit(fetch=lambda alias: calls.append(alias) or PAYLOAD, commit_requested=True)
        self.assertEqual((s['locator_integrity'], s['formal'], s['registration']), ('CONFLICT', 'HOLD', 'HOLD'))
        self.assertEqual(calls, [])

    def test_corrupted_replica_identity_holds_without_read(self):
        self.ledger.replicas[self.rep.replica_id] = replace(self.rep, replica_id='wrong-replica')
        calls = []
        s = self.audit(fetch=lambda alias: calls.append(alias) or PAYLOAD, commit_requested=True)
        self.assertEqual((s['locator_integrity'], s['formal']), ('CONFLICT', 'HOLD'))
        self.assertEqual(calls, [])


if __name__ == '__main__':
    unittest.main(verbosity=2)
