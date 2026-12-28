"""Fault-model contrasts only: no browser, actual product, PWA, or real filesystem."""
from dataclasses import dataclass
import unittest


@dataclass
class Domain:
    holder: str | None = None


class Fixture:
    def __init__(self, shared=True):
        self.new = Domain()
        self.old = self.new if shared else Domain()
        self.a = 'baseline'
        self.b = None
        self.active = 'A'
        self.outcome = 'IDLE'
        self.old_pending = False

    def old_begin(self):
        if self.old.holder is not None:
            return 'BLOCKED'
        self.old.holder = 'old'
        self.old_pending = True
        return 'STARTED'

    def old_finish(self):
        if not self.old_pending:
            return 'NO_PENDING'
        self.a = 'old-write'
        self.old_pending = False
        self.old.holder = None
        return 'WROTE'

    def new_switch(self):
        if self.new.holder is not None:
            return 'BLOCKED'
        self.new.holder = 'new'
        self.active = 'B'
        return 'SWITCHED'

    def new_output_then_lose_ack(self):
        if self.active != 'B' or self.new.holder != 'new':
            raise ValueError('fixture precondition')
        self.b = 'new-write'
        self.outcome = 'UNKNOWN'

    def recover(self, observed, same_target, generation_confirmed):
        if self.outcome != 'UNKNOWN':
            return 'NO_UNKNOWN'
        if not (same_target and generation_confirmed and observed == self.b):
            return 'HOLD'
        self.outcome = 'CONFIRMED_MODEL_ONLY'
        return self.outcome


class MixedIsolationTests(unittest.TestCase):
    def test_old_first_shared_domain_blocks_switch(self):
        f = Fixture(shared=True)
        self.assertEqual(f.old_begin(), 'STARTED')
        self.assertEqual(f.new_switch(), 'BLOCKED')
        self.assertEqual((f.active, f.b), ('A', None))
        self.assertEqual(f.old_finish(), 'WROTE')

    def test_new_first_shared_domain_blocks_old(self):
        f = Fixture(shared=True)
        self.assertEqual(f.new_switch(), 'SWITCHED')
        self.assertEqual(f.old_begin(), 'BLOCKED')
        self.assertEqual((f.a, f.active), ('baseline', 'B'))

    def test_separate_domain_cannot_block_old_inflight_write(self):
        f = Fixture(shared=False)
        self.assertEqual(f.old_begin(), 'STARTED')
        self.assertEqual(f.new_switch(), 'SWITCHED')
        self.assertEqual(f.old_finish(), 'WROTE')
        self.assertEqual((f.a, f.active), ('old-write', 'B'))

    def test_separate_domain_offline_rejoin_is_not_fenced(self):
        f = Fixture(shared=False)
        self.assertEqual(f.new_switch(), 'SWITCHED')
        self.assertEqual(f.old_begin(), 'STARTED')
        self.assertEqual(f.old_finish(), 'WROTE')
        self.assertEqual(f.a, 'old-write')

    def test_unknown_after_output_requires_target_generation_and_bytes(self):
        f = Fixture()
        f.new_switch()
        f.new_output_then_lose_ack()
        for observed, target, generation in [('new-write', False, True),
                                             ('new-write', True, False),
                                             ('wrong', True, True)]:
            with self.subTest(target=target, generation=generation):
                self.assertEqual(f.recover(observed, target, generation), 'HOLD')
                self.assertEqual(f.outcome, 'UNKNOWN')
        self.assertEqual(f.recover('new-write', True, True), 'CONFIRMED_MODEL_ONLY')

    def test_unknown_does_not_retrigger_output(self):
        f = Fixture()
        f.new_switch()
        f.new_output_then_lose_ack()
        before = f.b
        self.assertEqual(f.recover('wrong', True, True), 'HOLD')
        self.assertEqual(f.b, before)


if __name__ == '__main__':
    unittest.main(verbosity=2)
