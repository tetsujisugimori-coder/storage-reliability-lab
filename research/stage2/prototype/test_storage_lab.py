import copy
import unittest
import threading
from storage_lab import Lab, Witness, assess, generation, receipt


class Experiments(unittest.TestCase):
    def setUp(self):
        self.g105 = generation(105, {'memo': 'old'}, None, 'tx105')
        self.g106 = generation(106, {'memo': 'new'}, self.g105['hash'], 'tx106')
        self.w = Witness(self.g105)
        self.w.commit(self.g106, self.g105['hash'])

    def test_baseline(self):
        self.assertEqual(assess(self.g106, receipt(self.g106), self.w), 'CURRENT')

    def test_rollback_data_only(self):
        self.assertEqual(assess(self.g105, receipt(self.g106), self.w), 'RECEIPT_MISMATCH')

    def test_rollback_receipt_only(self):
        self.assertEqual(assess(self.g106, receipt(self.g105), self.w), 'RECEIPT_MISMATCH')

    def test_rollback_data_and_receipt(self):
        self.assertEqual(receipt(self.g105)['hash'], self.g105['hash'])  # naive hash-only check passes
        self.assertEqual(assess(self.g105, receipt(self.g105), self.w), 'ROLLBACK')

    def test_forged_generation_number(self):
        forged = copy.deepcopy(self.g105)
        forged['number'] = 106
        self.assertEqual(assess(forged, receipt(forged), self.w), 'UNKNOWN')

    def test_same_generation_different_content(self):
        other = generation(106, {'memo': 'different'}, self.g105['hash'], 'tx-other')
        self.assertEqual(assess(other, receipt(other), self.w), 'SAME_GENERATION_DIFFERENT_CONTENT')

    def test_timestamps_do_not_determine_order(self):
        old = generation(105, {'memo': 'old', 'timestamp': '2099'}, None, 'a')
        new = generation(106, {'memo': 'new', 'timestamp': '2000'}, old['hash'], 'b')
        w = Witness(old)
        w.commit(new, old['hash'])
        self.assertEqual(assess(old, receipt(old), w), 'ROLLBACK')

    def test_prepared_generation(self):
        p = generation(107, 'draft', self.g106['hash'], 'tx107')
        self.assertEqual(assess(self.g106, receipt(self.g106), self.w, p), 'UNCOMMITTED_NEW_GENERATION')

    def test_unrelated_pending_cannot_be_overwritten(self):
        lab = Lab(self.g106, Witness(self.g106))
        lab.pending = generation(107, 'protected draft', self.g105['hash'], 'other')
        before = copy.deepcopy(lab.pending)
        self.assertEqual(assess(lab.current, lab.ticket, lab.witness, lab.pending), 'BRANCH_CONFLICT')
        self.assertEqual(lab.save('new draft', 'later'), 'BLOCKED_DRAFT_RESCUED')
        self.assertEqual(lab.pending, before)
        self.assertEqual(lab.rescue, ['new draft'])

    def test_invalid_pending_blocks_write(self):
        lab = Lab(self.g106, Witness(self.g106))
        lab.pending = {'bad': 'unreadable'}
        self.assertEqual(lab.save('draft', 'new'), 'BLOCKED_DRAFT_RESCUED')
        self.assertEqual(lab.pending, {'bad': 'unreadable'})

    def test_branch(self):
        branch = generation(107, 'other', self.g105['hash'], 'branch')
        self.assertEqual(assess(branch, receipt(branch), self.w), 'BRANCH_CONFLICT')

    def test_unavailable_corrupt_and_deleted_ledger(self):
        self.w.available = False
        self.assertEqual(assess(self.g106, receipt(self.g106), self.w), 'LEDGER_UNAVAILABLE')
        self.w.available, self.w.corrupt = True, True
        self.assertEqual(assess(self.g106, receipt(self.g106), self.w), 'LEDGER_CORRUPT')
        # Deletion is modeled as unavailability, not a separate recoverable state.
        self.w.corrupt, self.w.available = False, False
        self.assertEqual(assess(self.g106, receipt(self.g106), self.w), 'LEDGER_UNAVAILABLE')

    def test_all_state_rolled_back_is_indistinguishable(self):
        rewound = Witness(self.g105)
        # A naive local assessment reports CURRENT; independent checkpoint needed.
        self.assertEqual(assess(self.g105, receipt(self.g105), rewound), 'CURRENT')
        self.assertNotEqual(rewound.head['hash'], self.g106['hash'])

    def test_each_precommit_stop_keeps_old_and_retains_draft(self):
        for stage in ('prepare', 'write', 'durability_request', 'readback'):
            with self.subTest(stage=stage):
                w = Witness(self.g106)
                lab = Lab(self.g106, w)
                self.assertTrue(lab.save('new draft', 't107', stage).startswith('INTERRUPTED_'))
                self.assertEqual(w.head['hash'], self.g106['hash'])
                self.assertEqual(lab.recover(), 'UNCOMMITTED_RETAINED')
                self.assertEqual(lab.save('another draft', 't108'), 'BLOCKED_DRAFT_RESCUED')
                self.assertEqual(lab.rescue, ['another draft'])

    def test_lost_commit_response_recover_idempotently(self):
        lab = Lab(self.g106, Witness(self.g106))
        self.assertEqual(lab.save('draft', 't107', 'witness_commit'), 'COMMIT_RESPONSE_LOST')
        pending = copy.deepcopy(lab.pending)
        self.assertEqual(lab.witness.commit(pending, self.g106['hash']), 'ALREADY_COMMITTED')
        self.assertEqual(lab.recover(), 'FINALIZED_ALREADY_COMMITTED')
        self.assertEqual(lab.recover(), 'NO_PENDING')
        self.assertEqual(assess(lab.current, lab.ticket, lab.witness), 'CURRENT')

    def test_idempotency_conflicting_reuse(self):
        w = Witness(self.g105)
        w.commit(self.g106, self.g105['hash'])
        different = generation(106, 'different', self.g105['hash'], 'tx106')
        with self.assertRaises(ValueError):
            w.commit(different, self.g105['hash'])

    def test_stale_writer_rejected(self):
        stale = generation(106, 'stale', self.g105['hash'], 'stale')
        with self.assertRaises(RuntimeError):
            self.w.commit(stale, self.g105['hash'])

    def test_concurrent_same_parent_only_one_commit(self):
        witness = Witness(self.g105)
        barrier = threading.Barrier(2)
        outcomes = []
        def run(tx):
            candidate = generation(106, tx, self.g105['hash'], tx)
            barrier.wait()
            try:
                witness.commit(candidate, self.g105['hash'])
                outcomes.append('committed')
            except RuntimeError:
                outcomes.append('conflict')
        threads = [threading.Thread(target=run, args=(tx,)) for tx in ('t1', 't2')]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()
        self.assertCountEqual(outcomes, ['committed', 'conflict'])

    def test_conflict_during_recovery_does_not_mutate_current(self):
        lab = Lab(self.g105, Witness(self.g105))
        lab.save('draft', 'a', 'prepare')
        competing = generation(106, 'other', self.g105['hash'], 'b')
        lab.witness.commit(competing, self.g105['hash'])
        self.assertEqual(lab.recover(), 'CONFLICT_NO_MUTATION')
        self.assertEqual(lab.current, self.g105)
        self.assertEqual(lab.pending['content'], 'draft')

    def test_unavailable_blocks_write_and_rescues(self):
        lab = Lab(self.g106, self.w)
        self.w.available = False
        self.assertEqual(lab.save('new draft', 't107'), 'BLOCKED_DRAFT_RESCUED')
        self.assertEqual(lab.current, self.g106)
        self.assertEqual(lab.rescue, ['new draft'])

if __name__ == '__main__':
    unittest.main(verbosity=2)
