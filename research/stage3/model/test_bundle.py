import unittest
from bundle import Store, digest

class Tests(unittest.TestCase):
    def setUp(self):
        self.old = {'body': 'old', 'attachments': [], 'metadata': {}}
        self.s = Store(self.old)
    def test_missing_component_and_no_partial_publication(self):
        with self.assertRaises(ValueError): self.s.prepare('x', self.s.head, 'new', None, {})
        self.assertEqual(self.s.current, self.old)
        self.s.prepare('x', self.s.head, 'new', ['image'], {'tag':'a'})
        self.assertEqual(self.s.current, self.old)
    def test_unavailable_ledger_stops(self):
        self.s.prepare('x', self.s.head, 'new', [], {})
        self.assertEqual(self.s.commit('x', None), 'UNKNOWN_OR_CONFLICT')
        self.assertEqual(self.s.current, self.old)
    def test_conflict_stops(self):
        self.s.prepare('x', self.s.head, 'new', [], {})
        self.assertEqual(self.s.commit('x', 'older-ledger'), 'UNKNOWN_OR_CONFLICT')
        self.assertEqual(self.s.current, self.old)
    def test_retry_and_reuse(self):
        old = self.s.head
        self.s.prepare('x', old, 'new', ['a'], {'tag':'a'})
        result = self.s.commit('x', old)
        self.assertEqual(result, digest(self.s.current))
        self.assertEqual(self.s.commit('x', None), result)
        with self.assertRaises(ValueError): self.s.prepare('x', old, 'different', [], {})
    def test_stale_parent_stops(self):
        self.s.prepare('x', 'old-parent', 'new', [], {})
        self.assertEqual(self.s.commit('x', self.s.head), 'STALE')
        self.assertEqual(self.s.current, self.old)

if __name__ == '__main__': unittest.main()
