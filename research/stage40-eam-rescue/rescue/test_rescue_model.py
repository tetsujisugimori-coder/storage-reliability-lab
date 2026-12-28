import copy
from concurrent.futures import ThreadPoolExecutor
import unittest
from rescue_model import Coordinator, restore_isolated

DOC = {'body': 'synthetic text', 'attachments': ['synthetic bytes'], 'tombstones': ['deleted-id']}


class SyntheticRescueTests(unittest.TestCase):
    def setUp(self):
        self.c = Coordinator()
        self.stores = {'a': {}, 'b': {}}

    def send(self, req='request-1', doc=DOC, dest='a', failure=None):
        return self.c.send(req, doc, dest, self.stores, failure)

    def test_same_request_resend_no_duplicate(self):
        a = self.send(); b = self.send()
        self.assertEqual(a, b); self.assertEqual(len(self.stores['a']), 1)

    def test_after_commit_lost_response_remains_unknown_until_direct_query(self):
        a = self.send(failure='after_write')
        self.assertEqual(a[0], 'UNKNOWN')
        self.assertEqual(self.send(dest='b'), a)
        self.assertFalse(self.stores['b'])
        self.assertEqual(self.c.query('request-1', self.stores), ('COMMITTED', a[1]))
        self.assertEqual(self.send(dest='b'), ('COMMITTED', a[1]))
        self.assertFalse(self.stores['b'])

    def test_before_commit_interruption_then_verified_absence_and_switch(self):
        a = self.send(failure='before_write')
        self.assertEqual(self.send(dest='b'), a)
        self.assertEqual(self.c.query('request-1', self.stores), ('READY', a[1]))
        self.assertEqual(self.send(dest='b'), ('COMMITTED', a[1]))
        self.assertFalse(self.stores['a']); self.assertEqual(len(self.stores['b']), 1)

    def test_unavailable_prior_destination_cannot_be_treated_as_absent(self):
        a = self.send(failure='after_write')
        self.assertEqual(self.c.query('request-1', self.stores, inaccessible={'a'}), a)
        self.assertEqual(self.send(dest='b'), a); self.assertFalse(self.stores['b'])

    def test_same_request_id_different_content_conflicts_preserves_data(self):
        self.send(); saved = copy.deepcopy(self.stores)
        changed = copy.deepcopy(DOC); changed['body'] = 'different'
        self.assertEqual(self.send(doc=changed)[0], 'CONFLICT'); self.assertEqual(self.stores, saved)

    def test_different_request_ids_same_content_stay_distinct(self):
        a = self.send(); b = self.send(req='request-2')
        self.assertNotEqual(a[1], b[1]); self.assertEqual(len(self.stores['a']), 2)

    def test_competing_destinations_one_shared_authority(self):
        with ThreadPoolExecutor(max_workers=2) as pool:
            out = list(pool.map(lambda d: self.send(dest=d), ['a', 'b']))
        self.assertEqual(out[0], out[1]); self.assertEqual(sum(map(len, self.stores.values())), 1)

    def test_restart_snapshot_requeries_unknown(self):
        a = self.send(failure='after_write')
        restarted = Coordinator(self.c.snapshot())
        self.assertEqual(restarted.send('request-1', DOC, 'b', self.stores), a)
        self.assertEqual(restarted.query('request-1', self.stores), ('COMMITTED', a[1]))
        self.assertFalse(self.stores['b'])

    def test_recovery_interrupted_preserves_original_and_existing(self):
        source = {'new': DOC}; target = {'old': {'body': 'existing', 'attachments': ['old'], 'tombstones': ['x']}}
        before_source, before_target = copy.deepcopy(source), copy.deepcopy(target)
        status, result = restore_isolated(source, target, interrupt=True)
        self.assertEqual(status, 'UNKNOWN'); self.assertEqual(result, before_target)
        self.assertEqual(source, before_source); self.assertEqual(target, before_target)
        status, result = restore_isolated(source, target)
        self.assertEqual(status, 'COMMITTED'); self.assertEqual(result['new'], DOC)
        self.assertEqual(target, before_target)

    def test_restore_collision_does_not_overwrite(self):
        source = {'id': DOC}; target = {'id': {'body': 'prior'}}
        before = copy.deepcopy(target)
        self.assertEqual(restore_isolated(source, target), ('CONFLICT', before))
        self.assertEqual(target, before)

    def test_independent_uncoordinated_authorities_have_no_global_guarantee(self):
        # Identical local IDs can still describe two independent outputs; ID equality is not atomicity.
        first = Coordinator(); second = Coordinator()
        first.send('request-1', DOC, 'a', self.stores)
        second.send('request-1', DOC, 'b', self.stores)
        self.assertEqual(sum(map(len, self.stores.values())), 2)

    def test_corrupted_candidate_contents_cannot_reconcile(self):
        a = self.send(failure='after_write')
        self.stores['a'][a[1]]['body'] = 'corrupt'
        self.assertEqual(self.c.query('request-1', self.stores), ('CONFLICT', a[1]))
        self.assertEqual(self.send(dest='b')[0], 'CONFLICT')

    def test_request_id_blank_rejected(self):
        self.assertEqual(self.send(req='  '), ('REJECTED', None)); self.assertFalse(self.c.requests)


if __name__ == '__main__':
    unittest.main(verbosity=2)
