"""Read-only gate: evaluate evidence, never dispatch, change billing or alter CI."""
import json,sys,re
from datetime import datetime,timezone
FIELDS=("actor_permission","workflow_trigger","draft_trigger","push_trigger","budget_cap","usage","artifact_capacity","planned_bytes","retention","custody","independent_readback","head_tree","duplicate_run","stop_rule")
def observed(value):
    if not isinstance(value,str) or not value.endswith("Z"):return False
    try: return datetime.fromisoformat(value[:-1]+"+00:00")<=datetime.now(timezone.utc)
    except ValueError: return False
def decide(d):
    problems=[]
    for f in FIELDS:
        v=d.get(f,{})
        if not isinstance(v,dict) or v.get('state')!='VERIFIED' or not v.get('evidence') or not observed(v.get('observed_utc')):
            problems.append(f)
    # Type/range validation is independent of a self-reported VERIFIED flag.
    pos=lambda x: type(x) is int and x>=0
    val=lambda f: d.get(f,{}).get('value') if isinstance(d.get(f),dict) else None
    for f in ("budget_cap","usage","artifact_capacity","planned_bytes"):
        if not pos(val(f)) and f not in problems: problems.append(f)
    if all(pos(val(f)) for f in ("artifact_capacity","planned_bytes")) and val("planned_bytes")>val("artifact_capacity"):problems.append("capacity insufficient")
    if all(pos(val(f)) for f in ("budget_cap","usage")) and val("usage")>=val("budget_cap"):problems.append("budget exhausted")
    if val("duplicate_run") is not False and "duplicate_run" not in problems: problems.append("duplicate_run")
    c=val("head_tree")
    if not isinstance(c,dict) or any(not isinstance(c.get(f),str) or not re.fullmatch(r"[0-9a-f]{40}",c[f]) for f in ("head","tree")):
        if "head_tree" not in problems:problems.append("head_tree")
    for f in ("custody","independent_readback","stop_rule"):
        if (not isinstance(val(f),str) or not val(f).strip()) and f not in problems: problems.append(f)
    if val("actor_permission") is not True and "actor_permission" not in problems:problems.append("actor_permission")
    for f in ("workflow_trigger","draft_trigger","push_trigger"):
        if type(val(f)) is not bool and f not in problems: problems.append(f)
    if pos(val("retention")):
        if val("retention")==0 and "retention" not in problems: problems.append("retention")
    elif "retention" not in problems: problems.append("retention")
    return {"mode":"receipt-only; no execution","verdict":"HOLD" if problems else "REVIEW_READY_NOT_AUTHORIZED","issues":problems,
            "work":{"local_design":"CONTINUE","local_tests":"CONTINUE","independent_review":"CONTINUE","draft_push":"VERIFY_TRIGGERS_FIRST","formal_ci":"NEVER_AUTO","merge":"OWNER_APPROVAL_REQUIRED"}}
if __name__=='__main__': print(json.dumps(decide(json.load(open(sys.argv[1],encoding='utf8'))),indent=2))
