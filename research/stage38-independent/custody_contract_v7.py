"""Synthetic-only custody contract; no connector, EAM, or real locator storage."""
from dataclasses import dataclass
from datetime import date
from hashlib import sha256


@dataclass(frozen=True)
class Receipt:
    evidence: str
    generation: int
    length: int
    digest: str
    private_aliases: tuple[str, ...]
    owner: str | None
    retain_until: date | None


def assess(evidence, receipt, index, fetch, *, minimum_generation, today,
           saver, reviewer, restore=None, approved_aliases=(), latest_generation=None,
           required_until=None):
    """Callbacks are synthetic. Never emit an alias, contents, ID, digest, or credential."""
    state = dict(saved='UNKNOWN', location='UNKNOWN', direct_read='NOT_TESTED',
                 identity='UNKNOWN', generation_floor='UNKNOWN', latest='UNKNOWN', retention='UNKNOWN',
                 restored='NOT_TESTED', formal='HOLD', matches=0, mismatches=0,
                 read_blocked=0, read_missing=0)
    if receipt and receipt.evidence != evidence:
        raise ValueError('receipt evidence mismatch')
    aliases = tuple(dict.fromkeys([*index.get(evidence, ()), *(receipt.private_aliases if receipt else ())]))
    if receipt:
        state['saved'] = 'RECEIPT'
        valid_generation = type(receipt.generation) is int and receipt.generation >= 0
        valid_minimum = type(minimum_generation) is int and minimum_generation >= 0
        valid_latest = type(latest_generation) is int and latest_generation >= 0
        state['generation_floor'] = ('UNKNOWN' if not valid_generation or not valid_minimum else
                                     'PASS' if receipt.generation >= minimum_generation else 'STALE')
        state['latest'] = ('UNKNOWN' if not valid_generation or not valid_latest else
                           'PASS' if receipt.generation == latest_generation else 'MISMATCH')
        valid_owner = isinstance(receipt.owner, str) and bool(receipt.owner.strip())
        valid_dates = (type(receipt.retain_until) is date and type(today) is date and
                       type(required_until) is date)
        state['retention'] = ('UNKNOWN' if not valid_owner or not valid_dates else
                              'PASS' if receipt.retain_until >= max(today, required_until) else 'INSUFFICIENT')
    # These are synthetic identities/claims, not proof of real credentials.
    # Missing or blank actor IDs cannot establish separation. A scalar string
    # is not an approval collection: substring membership is unsafe here.
    distinct_actors = (isinstance(saver, str) and bool(saver.strip()) and
                       isinstance(reviewer, str) and bool(reviewer.strip()) and
                       saver.strip() != reviewer.strip())
    valid_approvals = (isinstance(approved_aliases, (tuple, list, set, frozenset)) and
                       all(isinstance(item, str) and bool(item.strip()) for item in approved_aliases))
    approvals = frozenset(approved_aliases) if valid_approvals else frozenset()
    blocked = False
    same_replica_approved_restore = False
    restore_results = set()
    for alias in aliases:
        try:
            data = fetch(alias)
        except (PermissionError, ConnectionError):
            blocked = True
            state['read_blocked'] += 1
            continue
        except FileNotFoundError:
            state['read_missing'] += 1
            continue
        state['location'] = 'RESOLVED'
        state['direct_read'] = 'PASS'
        if receipt is None:
            continue
        if (len(data), sha256(data).hexdigest()) != (receipt.length, receipt.digest):
            state['mismatches'] += 1
            continue
        state['matches'] += 1
        if distinct_actors and restore is not None:
            try:
                restored = restore(alias)
            except (PermissionError, ConnectionError, FileNotFoundError):
                restore_results.add('BLOCKED')
                continue
            if restored == data:
                restore_results.add('PASS')
                if alias in approvals:
                    same_replica_approved_restore = True
            else:
                restore_results.add('FAIL')
    # Do not hide a failure/denial or let iteration order change the result.
    if len(restore_results) > 1:
        state['restored'] = 'PARTIAL'
    elif restore_results:
        state['restored'] = next(iter(restore_results))
    if blocked:
        state['direct_read'] = 'PARTIAL' if state['direct_read'] == 'PASS' else 'BLOCKED'
    if state['matches']:
        state['identity'] = 'PASS'
    elif state['mismatches']:
        state['identity'] = 'FAIL'
    if (same_replica_approved_restore and state['direct_read'] == state['identity'] == state['generation_floor'] == state['latest'] == state['retention'] == state['restored'] == 'PASS'):
        state['formal'] = 'PASS_MODEL_ONLY'
    return state
