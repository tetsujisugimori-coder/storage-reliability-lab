import unittest
from dataclasses import replace
from hashlib import sha256
from ledger40 import Source, Replica, Location, MoveReceipt, Observation, Ledger

DATA = b'synthetic-source'


def fixture():
    ledger = Ledger(authority_verified=True, source_authority_verified=True)
    for eid, rid, alias in [('case-a', 'rep-a', 'a-old'), ('case-b', 'rep-b', 'b-live')]:
        ledger.add_source(Source(eid, 2, len(DATA), sha256(DATA).hexdigest()))
        ledger.add_replica(Replica(eid, rid, 2, 'owner', 2030, 'saver'))
        ledger.add_location(Location(eid, rid, alias))
    ledger.add_location(Location('case-a', 'rep-a', 'a-new'))
    ledger.authority = {alias: (loc.evidence, loc.replica) for alias,loc in ledger.locations.items()}
    ledger.source_authority = dict(ledger.sources)
    return ledger


def receipt(**changes):
    return replace(MoveReceipt('case-a', 'rep-a', 2, 'a-old', 'a-new', 'reader', 'rep-a', True, True, True), **changes)


def obs(data=DATA, **changes):
    return replace(Observation('case-a', 'rep-a', 2, 'a-new', 'reader', data), **changes)


def audit(ledger, rid='rep-a', observed=None):
    if observed is None:
        observed = {'a-old': DATA, 'a-new': DATA, 'b-live': DATA}
    restored = obs() if rid == 'rep-a' else obs(evidence='case-b', replica='rep-b', alias='b-live')
    return ledger.audit(rid, observed, approved={rid}, reviewer='reader', required_through=2027,
                        latest_generation=2, restored=restored)


class Ledger40Tests(unittest.TestCase):
    def test_evidenced_move_keeps_identity_and_history_without_reading_retired(self):
        ledger = fixture()
        self.assertEqual(ledger.move_and_retire(receipt(), obs(), obs()), 'MOVE_RECORDED_MODEL_ONLY')
        result = audit(ledger, observed={'a-old': 'ABSENT', 'a-new': DATA})
        self.assertEqual((result['direct'], result['identity'], result['formal']), ('PASS', 'PASS', 'PASS_MODEL_ONLY'))
        self.assertEqual((ledger.locations['a-old'].status, len(ledger.history)), ('RETIRED', 1))

    def test_absence_without_move_receipt_never_means_retired(self):
        ledger = fixture()
        result = audit(ledger, observed={'a-old': 'ABSENT', 'a-new': DATA})
        self.assertEqual((ledger.locations['a-old'].status, result['direct'], result['formal']), ('ACTIVE', 'PARTIAL', 'HOLD'))

    def test_move_requires_same_replica_and_generation(self):
        for changes in ({'replica':'rep-b'}, {'evidence':'case-b'}, {'generation':3}, {'approved_replica':'rep-b'}, {'new':'b-live'}):
            with self.subTest(changes=changes):
                ledger=fixture()
                self.assertEqual(ledger.move_and_retire(receipt(**changes), obs(), obs()), 'HOLD')
                self.assertEqual(ledger.locations['a-old'].status, 'ACTIVE')

    def test_move_requires_all_claims_and_different_reviewer(self):
        for changes in ({'approved':False}, {'direct':False}, {'restored_in_isolation':False}, {'reviewer':'saver'}, {'reviewer':''}):
            with self.subTest(changes=changes):
                ledger=fixture()
                self.assertEqual(ledger.move_and_retire(receipt(**changes), obs(), obs()), 'HOLD')
                self.assertEqual(ledger.history, [])

    def test_move_requires_same_data_for_source_and_restoration(self):
        for direct, restored in [(b'wrong', DATA), (DATA, b'wrong'), ('bad', DATA)]:
            ledger=fixture()
            self.assertEqual(ledger.move_and_retire(receipt(), obs(direct), obs(restored)), 'HOLD')
            self.assertEqual(ledger.locations['a-old'].status, 'ACTIVE')

    def test_second_retirement_is_not_recommitted(self):
        ledger=fixture()
        self.assertEqual(ledger.move_and_retire(receipt(), obs(), obs()), 'MOVE_RECORDED_MODEL_ONLY')
        self.assertEqual(ledger.move_and_retire(receipt(), obs(), obs()), 'HOLD')
        self.assertEqual(len(ledger.history), 1)

    def test_unrelated_attributed_orphan_does_not_block_healthy_case(self):
        ledger=fixture()
        ledger.locations['b-orphan'] = Location('case-b', 'missing-b', 'b-orphan')
        ledger.authority['b-orphan'] = ('case-b', 'missing-b')
        self.assertEqual(audit(ledger)['formal'], 'PASS_MODEL_ONLY')
        self.assertEqual(audit(ledger, 'rep-b')['scope']['case'], 'HOLD')

    def test_unknown_or_unverified_orphan_stops_whole_ledger(self):
        for condition in ('unknown', 'unverified', 'misbound', 'extra'):
            with self.subTest(condition=condition):
                ledger=fixture()
                if condition == 'unknown': ledger.locations['x'] = Location('case-b', 'missing', 'x')
                if condition == 'unverified': ledger.authority_verified = False
                if condition == 'misbound': ledger.authority['a-old'] = ('case-b','rep-b')
                if condition == 'extra': ledger.authority['x'] = ('case-b','missing')
                self.assertEqual(audit(ledger)['scope']['ledger'], 'HOLD')

    def test_orphan_in_same_case_blocks_other_replica_in_same_case(self):
        ledger=fixture()
        ledger.locations['bad'] = Location('case-a', 'missing-a', 'bad')
        ledger.authority['bad'] = ('case-a','missing-a')
        self.assertEqual(audit(ledger)['scope']['case'], 'HOLD')

    def test_credential_loss_route_denied_and_absence_are_distinct(self):
        ledger=fixture()
        for value in ('ABSENT','DENIED','CREDENTIAL_LOST','ROUTE_BLOCKED','TEMPORARY','UNKNOWN'):
            with self.subTest(value=value):
                r = audit(ledger, 'rep-b', {'b-live':value})
                self.assertEqual((r['direct'], r['formal']), (value,'HOLD'))

    def test_alias_cannot_rebind_another_replica(self):
        ledger=fixture()
        with self.assertRaises(ValueError):
            ledger.add_location(Location('case-a','rep-a','b-live'))

    def test_partial_mismatch_denies_formal(self):
        self.assertEqual(audit(fixture(), observed={'a-old':DATA,'a-new':b'bad'})['formal'], 'HOLD')

    def test_stale_unknown_approvals_and_retention_hold(self):
        ledger=fixture()
        common=dict(observed={'a-old':DATA,'a-new':DATA}, approved={'rep-a'}, reviewer='reader',
                    required_through=2027, latest_generation=2, restored=obs())
        for change in ({'latest_generation':None}, {'latest_generation':3}, {'approved':{'rep-b'}},
                       {'required_through':None}, {'reviewer':'saver'}, {'restored':obs(b'bad')}):
            with self.subTest(change=change):
                self.assertEqual(ledger.audit('rep-a', **(common | change))['formal'], 'HOLD')

    def test_changed_source_key_is_rejected(self):
        ledger=fixture()
        with self.assertRaises(ValueError):
            ledger.add_source(Source('case-a',2,1,sha256(b'x').hexdigest()))

    def test_observation_must_bind_new_alias_replica_generation_reviewer(self):
        for changes in ({'alias':'a-old'}, {'replica':'rep-b'}, {'generation':3}, {'reader':'saver'}, {'evidence':'case-b'}):
            with self.subTest(changes=changes):
                ledger=fixture()
                self.assertEqual(ledger.move_and_retire(receipt(), obs(**changes), obs()), 'HOLD')
                self.assertEqual(ledger.move_and_retire(receipt(), obs(), obs(**changes)), 'HOLD')

    def test_restore_must_be_bound_to_active_alias_and_reviewer(self):
        ledger=fixture()
        opts=dict(observed={'a-old':DATA,'a-new':DATA}, approved={'rep-a'}, reviewer='reader',
                  required_through=2027, latest_generation=2)
        for changes in ({'alias':'b-live'}, {'replica':'rep-b'}, {'reader':'saver'}, {'generation':3}):
            self.assertEqual(ledger.audit('rep-a', **opts, restored=obs(**changes))['formal'], 'HOLD')

    def test_retired_status_without_verified_move_is_not_trusted(self):
        ledger=fixture()
        ledger.locations['a-old'] = replace(ledger.locations['a-old'], status='RETIRED')
        self.assertEqual(audit(ledger)['formal'], 'HOLD')

    def test_forged_history_missing_binding_or_observation_holds(self):
        ledger=fixture()
        self.assertEqual(ledger.move_and_retire(receipt(), obs(), obs()), 'MOVE_RECORDED_MODEL_ONLY')
        ledger.history[0]=(receipt(),obs(alias='a-old'),obs())
        self.assertEqual(audit(ledger)['formal'], 'HOLD')

    def test_rediscovered_alias_requires_matching_bytes_without_changing_history(self):
        ledger=fixture()
        self.assertEqual(ledger.move_and_retire(receipt(), obs(), obs()), 'MOVE_RECORDED_MODEL_ONLY')
        ledger.add_location(Location('case-a','rep-a','a-found'))
        self.assertEqual(audit(ledger)['scope']['ledger'], 'HOLD')
        ledger.authority['a-found'] = ('case-a','rep-a')
        good={'a-new':DATA, 'a-found':DATA}
        self.assertEqual(audit(ledger, observed=good)['formal'], 'PASS_MODEL_ONLY')
        good['a-found']=b'wrong'
        self.assertEqual(audit(ledger, observed=good)['formal'], 'HOLD')
        self.assertEqual(len(ledger.history),1)


if __name__ == '__main__':
    unittest.main(verbosity=2)
