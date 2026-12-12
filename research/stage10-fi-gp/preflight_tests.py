from preflight import decide,FIELDS
from copy import deepcopy
def item(v): return dict(value=v,state='VERIFIED',observed_utc='2026-10-01T00:00:00Z',evidence='synthetic receipt')
vals=dict(actor_permission=True,workflow_trigger=True,draft_trigger=True,push_trigger=False,budget_cap=100,usage=5,artifact_capacity=10000,planned_bytes=4000,retention=365,custody='candidate test location',independent_readback='candidate independent lane',head_tree=dict(head='a'*40,tree='a'*40),duplicate_run=False,stop_rule='Stop on uncertainty')
d={k:item(vals[k]) for k in FIELDS}
assert decide(d)['verdict']=='REVIEW_READY_NOT_AUTHORIZED'
for field,v in [('planned_bytes',19999),('usage',100),('duplicate_run',True),('custody',''),('stop_rule',''),('head_tree',{}),('actor_permission',False),('push_trigger',None)]:
 x=deepcopy(d);x[field]['value']=v
 assert decide(x)['verdict']=='HOLD',field
for t in ('', 'tomorrow','9999-12-12T00:00:00Z'):
 x=deepcopy(d);x['retention']['observed_utc']=t
 assert decide(x)['verdict']=='HOLD'
assert decide({})['verdict']=='HOLD'
print('13/13 synthetic receipt controls; no externally authenticated fields or dispatch')
