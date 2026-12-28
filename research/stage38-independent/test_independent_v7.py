import hashlib
import unittest
from datetime import date
from custody_contract_v7 import Receipt, assess

ID='synthetic'; DATA=b'fixture'; TODAY=date(2026,12,28)

def run(*, aliases=('A','B'), saver='writer', reviewer='reader', approved=('A',), owner='owner', generation=3, minimum=3, latest=3, fetch=None, restore=None):
    receipt=Receipt(ID,generation,len(DATA),hashlib.sha256(DATA).hexdigest(),aliases,owner,date(2028,1,1))
    return assess(ID,receipt,{},fetch or (lambda _: DATA),minimum_generation=minimum,latest_generation=latest,
                  today=TODAY,required_until=date(2027,12,31),saver=saver,reviewer=reviewer,restore=restore or (lambda _: DATA),approved_aliases=approved)

class V7Review(unittest.TestCase):
    def test_missing_or_invalid_roles_and_owner(self):
        for owner in (None,'','  ',1,True,{'x':1}):
            with self.subTest(field='owner',kind=type(owner).__name__):
                s=run(owner=owner);self.assertEqual((s['retention'],s['formal']),('UNKNOWN','HOLD'))
        for saver, reviewer in [(None,'reader'),('writer',None),('','reader'),('writer','\t'),
                                 (' writer ','writer'),(1,'reader'),('writer',True)]:
            with self.subTest(field='actor',kind=type(saver).__name__):
                self.assertEqual(run(saver=saver,reviewer=reviewer)['formal'],'HOLD')

    def test_approval_types(self):
        for approved in [None,'xAx','A',{'A':True},['A',None],('A',' '),1]:
            with self.subTest(kind=type(approved).__name__):
                self.assertEqual(run(approved=approved)['formal'],'HOLD')

    def test_generation_types(self):
        for generation,minimum,latest in [(True,1,1),(3,True,3),(3,3,True),(-1,0,0),('3',3,3),(3,'3',3)]:
            with self.subTest(generation_type=type(generation).__name__):
                self.assertEqual(run(generation=generation,minimum=minimum,latest=latest)['formal'],'HOLD')

    def test_separate_replica_approval_and_restore(self):
        def restore(alias): return DATA if alias=='B' else b'different'
        result=run(approved=('A',),restore=restore)
        self.assertEqual((result['restored'],result['formal']),('PARTIAL','HOLD'))

    def test_mixed_restoration_order_is_stably_partial(self):
        def restore(alias):
            if alias=='B': raise PermissionError('synthetic blocked')
            return DATA
        for aliases in [('A','B'),('B','A')]:
            with self.subTest(order=aliases):
                s=run(aliases=aliases,restore=restore)
                self.assertEqual((s['formal'],s['restored']),('HOLD','PARTIAL'))

    def test_success_does_not_hide_another_replica_read_denial(self):
        def denied(alias):
            if alias=='B': raise PermissionError('synthetic blocked')
            return DATA
        def missing(alias):
            if alias=='B': raise FileNotFoundError('synthetic missing')
            return DATA
        blocked=run(fetch=denied); absent=run(fetch=missing)
        self.assertEqual((blocked['direct_read'],blocked['formal'],blocked['read_blocked'],blocked['read_missing']),('PARTIAL','HOLD',1,0))
        self.assertEqual((absent['direct_read'],absent['read_blocked'],absent['read_missing']),('PASS',0,1))
        self.assertNotEqual(blocked,absent)

    def test_actual_missing_is_not_read_denial(self):
        def missing(_): raise FileNotFoundError('synthetic')
        s=run(fetch=missing)
        self.assertEqual((s['read_missing'],s['read_blocked'],s['formal']),(2,0,'HOLD'))

    def test_retention_required_boundary(self):
        def assess_end(end,required):
            receipt=Receipt(ID,3,len(DATA),hashlib.sha256(DATA).hexdigest(),('A',),'owner',end)
            return assess(ID,receipt,{},lambda _: DATA,minimum_generation=3,latest_generation=3,
                          today=TODAY,required_until=required,saver='writer',reviewer='reader',
                          restore=lambda _: DATA,approved_aliases=('A',))
        for required in (None, '2027-12-31', True):
            with self.subTest(kind=type(required).__name__):
                s=assess_end(date(2028,1,1),required)
                self.assertEqual((s['retention'],s['formal']),('UNKNOWN','HOLD'))
        short=assess_end(date(2027,12,30),date(2027,12,31))
        exact=assess_end(date(2027,12,31),date(2027,12,31))
        self.assertEqual((short['retention'],short['formal']),('INSUFFICIENT','HOLD'))
        self.assertEqual((exact['retention'],exact['formal']),('PASS','PASS_MODEL_ONLY'))

if __name__=='__main__': unittest.main(verbosity=2)
