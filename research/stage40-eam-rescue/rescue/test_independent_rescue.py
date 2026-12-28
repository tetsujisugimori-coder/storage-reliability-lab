import unittest
from rescue_model import Coordinator


class AdversarialRescue(unittest.TestCase):
    def test_foreign_candidate_same_bytes_must_not_satisfy_new_request(self):
        stores={'A': {'candidate-1': {'text':'same'}}}
        c=Coordinator()
        status,_=c.send('new-request', {'text':'same'}, 'A', stores)
        self.assertNotEqual(status, 'COMMITTED', 'foreign receipt provenance is not verified')

    def test_separate_coordinators_candidate_id_collision(self):
        stores={'A':{}}
        a,b=Coordinator(),Coordinator()
        self.assertEqual(a.send('request-a', {'text':'same'}, 'A', stores)[0], 'COMMITTED')
        status,_=b.send('request-b', {'text':'same'}, 'A', stores)
        self.assertNotEqual(status, 'COMMITTED', 'different authorities collide on same candidate ID')

    def test_absence_query_cannot_prove_no_delayed_write(self):
        stores={'A':{},'B':{}}
        c=Coordinator()
        self.assertEqual(c.send('req', {'text':'x'}, 'A', stores, failure='before_write')[0],'UNKNOWN')
        self.assertEqual(c.query('req',stores)[0],'READY')
        self.assertEqual(c.send('req', {'text':'x'}, 'B', stores)[0],'COMMITTED')
        stores['A']['candidate-1']={'text':'x'}  # simulated delayed original write
        self.assertEqual(sum('candidate-1' in x for x in stores.values()),1,
                         'delayed write violates explicit precondition')

    def test_unavailable_destination_blocks_retry(self):
        stores={'A':{},'B':{}}
        c=Coordinator()
        c.send('req',{'text':'x'},'A',stores,failure='before_write')
        self.assertEqual(c.query('req',stores,inaccessible=('A',))[0],'UNKNOWN')
        self.assertEqual(c.send('req',{'text':'x'},'B',stores)[0],'UNKNOWN')
        self.assertEqual(stores['B'],{})


if __name__ == '__main__': unittest.main(verbosity=2)
