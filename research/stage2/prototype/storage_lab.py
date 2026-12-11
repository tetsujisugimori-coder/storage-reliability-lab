"""Synthetic storage experiment. Not a production storage adapter or durable witness."""
from __future__ import annotations
import hashlib
import json
import threading
from copy import deepcopy
from dataclasses import dataclass, field
from typing import Any


def digest(value: Any) -> str:
    return hashlib.sha256(json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':')).encode()).hexdigest()


def generation(number: int, content: Any, parent: str | None, tx: str) -> dict:
    body = {'number': number, 'content': content, 'parent': parent, 'tx': tx}
    return {**body, 'hash': digest(body)}


def valid_generation(g: Any) -> bool:
    return (isinstance(g, dict) and set(g) == {'number', 'content', 'parent', 'tx', 'hash'}
            and isinstance(g['number'], int) and g['number'] >= 0
            and isinstance(g['tx'], str) and bool(g['tx'])
            and (g['parent'] is None or isinstance(g['parent'], str))
            and isinstance(g['hash'], str)
            and g['hash'] == digest({k: g[k] for k in ('number', 'content', 'parent', 'tx')}))


def receipt(g: dict) -> dict:
    return {'number': g['number'], 'hash': g['hash'], 'tx': g['tx']}


@dataclass
class Witness:
    """In-memory witness with trusted append-only history and serialized CAS.

    Trust is an assumption. Replacing or rewinding this entire object is invisible
    unless an additional independent authenticated checkpoint is supplied.
    """
    head: dict
    history: list[dict] = field(default_factory=list)
    available: bool = True
    corrupt: bool = False
    transactions: dict[str, str] = field(default_factory=dict)
    _lock: Any = field(default_factory=threading.Lock, repr=False)

    def __post_init__(self):
        self.head = deepcopy(self.head)
        if not self.history:
            self.history = [deepcopy(self.head)]

    def inspect(self) -> dict:
        if not self.available:
            raise ConnectionError('witness unavailable')
        if self.corrupt or not valid_generation(self.head) or not self.history or self.history[-1] != self.head:
            raise ValueError('witness corrupt')
        return deepcopy(self.head)

    def commit(self, g: dict, expected_parent: str) -> str:
        # This lock serializes callers only inside this Python process; it is
        # not a cross-process or distributed fencing mechanism.
        with self._lock:
            current = self.inspect()
            if not valid_generation(g):
                raise ValueError('invalid generation')
            existing = self.transactions.get(g['tx'])
            if existing is not None:
                if existing != g['hash']:
                    raise ValueError('transaction id reused for different content')
                return 'ALREADY_COMMITTED'
            if expected_parent != current['hash'] or g['parent'] != current['hash'] or g['number'] != current['number'] + 1:
                raise RuntimeError('conflict or stale writer')
            self.head = deepcopy(g)
            self.history.append(deepcopy(g))
            self.transactions[g['tx']] = g['hash']
            return 'COMMITTED'


def assess(data: Any, ticket: Any, witness: Witness, prepared: Any = None) -> str:
    """Compare contents, receipt and trusted external head, never trust timestamps."""
    try:
        head = witness.inspect()
    except ConnectionError:
        return 'LEDGER_UNAVAILABLE'
    except (ValueError, TypeError, KeyError):
        return 'LEDGER_CORRUPT'
    if not valid_generation(data):
        return 'UNKNOWN'
    if ticket != receipt(data):
        return 'RECEIPT_MISMATCH'
    if data['hash'] == head['hash']:
        if prepared is not None:
            if not valid_generation(prepared):
                return 'UNKNOWN'
            if prepared['parent'] == head['hash'] and prepared['number'] == head['number'] + 1:
                return 'UNCOMMITTED_NEW_GENERATION'
            # Any other pending record also blocks writes: overwriting it
            # would destroy information necessary for conflict recovery.
            return 'BRANCH_CONFLICT'
        return 'CURRENT'
    if data['number'] == head['number']:
        return 'SAME_GENERATION_DIFFERENT_CONTENT'
    if data['number'] < head['number']:
        if any(data['hash'] == previous['hash'] for previous in witness.history[:-1]):
            return 'ROLLBACK'
        return 'BRANCH_CONFLICT'
    if data['parent'] == head['hash'] and data['number'] == head['number'] + 1:
        return 'UNCOMMITTED_NEW_GENERATION'
    return 'BRANCH_CONFLICT'


@dataclass
class Lab:
    current: dict
    witness: Witness
    ticket: dict = field(init=False)
    pending: dict | None = None
    rescue: list = field(default_factory=list)
    events: list = field(default_factory=list)

    def __post_init__(self):
        self.current = deepcopy(self.current)
        self.ticket = receipt(self.current)

    def save(self, content: Any, tx: str, stop_after: str | None = None) -> str:
        # Restrict writes unless the independently checked head agrees. Draft
        # rescue is distinct from committing and is in memory in this prototype.
        state = assess(self.current, self.ticket, self.witness, self.pending)
        if state != 'CURRENT':
            self.rescue.append(deepcopy(content))
            return 'BLOCKED_DRAFT_RESCUED'
        self.events.append('start')
        self.pending = generation(self.current['number'] + 1, content, self.current['hash'], tx)
        for stage in ('prepare', 'write', 'durability_request', 'readback'):
            self.events.append(stage)
            if stage == 'readback' and not valid_generation(self.pending):
                return 'READBACK_FAILED'
            if stop_after == stage:
                return 'INTERRUPTED_' + stage.upper()
        self.witness.commit(self.pending, self.current['hash'])
        self.events.append('witness_commit')
        if stop_after == 'witness_commit':
            return 'COMMIT_RESPONSE_LOST'
        self.current = deepcopy(self.pending)
        self.ticket = receipt(self.current)
        self.pending = None
        self.events.append('notify')
        return 'SAVED'

    def recover(self) -> str:
        if self.pending is None:
            return 'NO_PENDING'
        try:
            head = self.witness.inspect()
        except (ConnectionError, ValueError):
            return 'UNKNOWN_NO_MUTATION'
        p = self.pending
        if not valid_generation(p):
            return 'CORRUPT_NO_MUTATION'
        if head['hash'] == p['hash']:
            self.current, self.ticket, self.pending = deepcopy(p), receipt(p), None
            return 'FINALIZED_ALREADY_COMMITTED'
        if head['hash'] == self.current['hash'] and p['parent'] == head['hash']:
            return 'UNCOMMITTED_RETAINED'
        return 'CONFLICT_NO_MUTATION'
