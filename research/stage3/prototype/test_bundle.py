import unittest
from bundle import BundleLab, prepare, valid

class BundleTest(unittest.TestCase):
    def setUp(self):
        self.old = prepare(b'old', {'a': b'file'}, {'tags': ['x']})
        self.new = prepare(b'new', {'b': b'file2'}, {'tags': ['y']})
        self.lab = BundleLab(self.old)

    def test_commit_and_retry(self):
        self.assertEqual(self.lab.commit(self.new, 0, 't'), 'COMMITTED_SIMULATED')
        self.assertEqual(self.lab.commit(self.new, 0, 't'), 'ALREADY_COMMITTED')
        self.assertEqual(self.lab.commit(self.old, 1, 't'), 'TX_CONFLICT_NO_CHANGE')
        self.assertEqual(self.lab.revision, 1)

    def test_corruption_each_component(self):
        for key in ('body', 'attachments', 'metadata'):
            bad = prepare(b'new', {'b': b'file2'}, {'tags': ['y']})
            bad[key] = {'body': b'bad', 'attachments': {}, 'metadata': {}}[key]
            self.assertFalse(valid(bad))
            self.assertEqual(self.lab.commit(bad, 0, key), 'INVALID_NO_CHANGE')
        self.assertEqual(self.lab.current, self.old)

    def test_faults_block_without_publish(self):
        self.assertEqual(self.lab.commit(self.new, 1, 'stale'), 'STALE_NO_CHANGE')
        self.assertEqual(self.lab.commit(self.new, 0, 'stop', True), 'INTERRUPTED_NO_CHANGE')
        self.lab.ledger_available = False
        self.assertEqual(self.lab.commit(self.new, 0, 'lost'), 'UNKNOWN_NO_CHANGE')
        self.lab.ledger_available = True
        self.lab.ledger_revision = 1
        self.assertEqual(self.lab.commit(self.new, 0, 'rewind'), 'LEDGER_MISMATCH_NO_CHANGE')
        self.assertEqual(self.lab.current, self.old)

    def test_current_corruption_and_same_revision_replacement_block(self):
        self.lab.current['body'] = b'corrupt'
        self.assertEqual(self.lab.commit(self.new, 0, 'broken'), 'LEDGER_MISMATCH_NO_CHANGE')
        self.assertEqual(self.lab.revision, 0)
        self.lab.current = self.new
        self.assertEqual(self.lab.commit(self.old, 0, 'replaced'), 'LEDGER_MISMATCH_NO_CHANGE')
        self.assertEqual(self.lab.revision, 0)

    def test_invalid_input(self):
        self.assertEqual(self.lab.commit(self.new, 0, []), 'INVALID_NO_CHANGE')
        self.assertEqual(self.lab.commit(self.new, True, 't'), 'INVALID_NO_CHANGE')

    def test_drafts_do_not_overwrite(self):
        self.lab.rescue('a', {'text': 'one'})
        self.assertEqual(self.lab.rescue('a', {'text': 'two'}), 'DRAFT_ID_CONFLICT')
        self.lab.rescue('b', {'text': 'two'})
        self.assertEqual(len(self.lab.drafts), 2)
        self.assertEqual(self.lab.drafts['a']['text'], 'one')

if __name__ == '__main__': unittest.main()
