"""In-memory synthetic custody research only; no real EAM, paths or credentials."""
from dataclasses import dataclass, field
from datetime import date
from hashlib import sha256
from typing import Callable


class CredentialLost(Exception):
    """Synthetic adapter reports that required authorization is unavailable."""


class RouteBlocked(Exception):
    """Synthetic adapter reports transport or endpoint is unreachable."""


def digest(data: bytes) -> str:
    return sha256(data).hexdigest()


def valid_id(value) -> bool:
    return isinstance(value, str) and bool(value.strip())


@dataclass(frozen=True)
class SourceReceipt:
    evidence_id: str
    length: int
    sha256: str
    generation: int


@dataclass(frozen=True)
class ReplicaReceipt:
    evidence_id: str
    replica_id: str
    store_kind: str
    generation: int
    owner: str
    retain_until: date
    saver: str
    aliases: tuple[str, ...]


@dataclass
class SyntheticLedger:
    """Aliases are private synthetic tokens; never export records to a public log."""
    sources: dict[tuple[str, int], SourceReceipt] = field(default_factory=dict)
    replicas: dict[str, ReplicaReceipt] = field(default_factory=dict)
    index: dict[str, tuple[str, ...]] = field(default_factory=dict)
    movements: list[tuple[str, str, str]] = field(default_factory=list)

    def _alias_bound_elsewhere(self, alias: str, replica_id: str) -> bool:
        return any(alias in (*other.aliases, *self.index.get(other_id, ()))
                   for other_id, other in self.replicas.items() if other_id != replica_id)

    def put_source(self, receipt: SourceReceipt):
        if not valid_id(receipt.evidence_id) or type(receipt.length) is not int or receipt.length < 0:
            raise ValueError('invalid source receipt')
        if type(receipt.generation) is not int or receipt.generation < 0:
            raise ValueError('invalid generation')
        if not isinstance(receipt.sha256, str) or len(receipt.sha256) != 64 or any(x not in '0123456789abcdef' for x in receipt.sha256):
            raise ValueError('invalid digest')
        key = (receipt.evidence_id, receipt.generation)
        existing = self.sources.get(key)
        if existing is not None and existing != receipt:
            raise ValueError('evidence generation already anchored to another source')
        self.sources[key] = receipt

    def add_replica(self, receipt: ReplicaReceipt):
        if not valid_id(receipt.replica_id) or not valid_id(receipt.evidence_id):
            raise ValueError('invalid replica identity')
        if type(receipt.generation) is not int or receipt.generation < 0:
            raise ValueError('invalid replica generation')
        if not isinstance(receipt.aliases, tuple) or not all(valid_id(a) for a in receipt.aliases):
            raise ValueError('invalid private aliases')
        if any(self._alias_bound_elsewhere(alias, receipt.replica_id) for alias in receipt.aliases):
            raise ValueError('ambiguous locator alias')
        existing = self.replicas.get(receipt.replica_id)
        if existing and existing != receipt:
            raise ValueError('replica id already bound to another receipt')
        self.replicas[receipt.replica_id] = receipt
        self.index.setdefault(receipt.replica_id, receipt.aliases)

    def move(self, replica_id: str, old_alias: str, new_alias: str):
        """Synthetic locator revision; not evidence of a completed move or deletion."""
        if replica_id not in self.replicas or not valid_id(new_alias):
            raise ValueError('unknown replica or invalid locator')
        existing = self.index.get(replica_id, ())
        if old_alias not in existing:
            raise ValueError('old locator not registered')
        if self._alias_bound_elsewhere(new_alias, replica_id):
            raise ValueError('ambiguous locator alias')
        self.index[replica_id] = (new_alias,) + tuple(a for a in existing if a != new_alias)
        self.movements.append((replica_id, old_alias, new_alias))

    def handoff(self):
        """Separate synthetic copy; real secure transfer and authentication are out of scope."""
        return SyntheticLedger(dict(self.sources), dict(self.replicas), dict(self.index), list(self.movements))

    def audit(self, replica_id: str, *, fetch: Callable[[str], bytes],
              restore: Callable[[str], bytes] | None, reviewer: str | None,
              approved: set[str], latest_generation: int | None, required_until: date | None,
              today: date, commit_requested: bool = False):
        """Read-only synthetic audit. Output is anonymous and carries no locator or raw bytes."""
        out = {'prior_save': 'UNKNOWN', 'location': 'UNKNOWN', 'direct_read': 'NOT_TESTED',
               'identity': 'UNKNOWN', 'latest': 'UNKNOWN', 'retention': 'UNKNOWN',
               'restoration': 'NOT_TESTED', 'approval': 'UNKNOWN', 'formal': 'HOLD',
               'store_type': 'UNKNOWN', 'locator_integrity': 'UNKNOWN', 'source_integrity': 'UNKNOWN',
               'intake': 'PROVISIONAL', 'registration': 'HOLD',
               'matched': 0, 'mismatch': 0, 'absent': 0, 'read_denied': 0,
               'credential_lost': 0, 'route_blocked': 0}
        rep = self.replicas.get(replica_id)
        if rep is None:
            return out
        out['prior_save'] = 'RECEIPT'
        if (not isinstance(rep, ReplicaReceipt) or rep.replica_id != replica_id or
                not valid_id(rep.evidence_id) or type(rep.generation) is not int or rep.generation < 0):
            out['locator_integrity'] = 'CONFLICT'
            return out
        if rep.store_kind in ('library', 'drive', 'local', 'ssd', 'github'):
            out['store_type'] = 'PASS'
        source = self.sources.get((rep.evidence_id, rep.generation))
        if source is not None:
            if (not isinstance(source, SourceReceipt) or source.evidence_id != rep.evidence_id or
                    type(source.generation) is not int or source.generation != rep.generation or
                    type(source.length) is not int or source.length < 0 or
                    not isinstance(source.sha256, str) or len(source.sha256) != 64 or
                    any(x not in '0123456789abcdef' for x in source.sha256)):
                out['source_integrity'] = 'CONFLICT'
                return out
            out['source_integrity'] = 'PASS'
        if source and type(latest_generation) is int and latest_generation >= 0:
            out['latest'] = ('PASS' if rep.generation == source.generation == latest_generation else 'STALE')
        if (valid_id(rep.owner) and type(rep.retain_until) is date and type(required_until) is date
                and type(today) is date):
            out['retention'] = ('PASS' if rep.retain_until >= max(required_until, today) else 'INSUFFICIENT')
        valid_approvals = isinstance(approved, (set, frozenset)) and all(valid_id(x) for x in approved)
        out['approval'] = 'PASS' if valid_approvals and replica_id in approved else 'UNKNOWN'
        index_aliases = self.index.get(replica_id, ())
        if not isinstance(index_aliases, tuple) or not all(valid_id(a) for a in index_aliases):
            return out
        if any(key not in self.replicas for key in self.index):
            out['locator_integrity'] = 'CONFLICT'
            return out
        for other_id, other in self.replicas.items():
            other_index = self.index.get(other_id, ())
            if (not isinstance(other, ReplicaReceipt) or other.replica_id != other_id or
                    not isinstance(other.aliases, tuple) or not all(valid_id(a) for a in other.aliases) or
                    not isinstance(other_index, tuple) or not all(valid_id(a) for a in other_index)):
                return out
        aliases = tuple(dict.fromkeys((*index_aliases, *rep.aliases)))
        if any(self._alias_bound_elsewhere(alias, replica_id) for alias in aliases):
            out['locator_integrity'] = 'CONFLICT'
            return out
        out['locator_integrity'] = 'PASS'
        states = set()
        restore_states = set()
        separate = valid_id(reviewer) and valid_id(rep.saver) and reviewer.strip() != rep.saver.strip()
        for alias in aliases:
            try:
                data = fetch(alias)
            except CredentialLost:
                out['credential_lost'] += 1
                states.add('CREDENTIAL_LOST')
                continue
            except RouteBlocked:
                out['route_blocked'] += 1
                states.add('ROUTE_BLOCKED')
                continue
            except PermissionError:
                out['read_denied'] += 1
                states.add('READ_DENIED')
                continue
            except FileNotFoundError:
                out['absent'] += 1
                states.add('ABSENT')
                continue
            out['location'] = 'RESOLVED'
            states.add('PASS')
            if source is None:
                continue
            if not isinstance(data, bytes) or (len(data), digest(data)) != (source.length, source.sha256):
                out['mismatch'] += 1
                continue
            out['matched'] += 1
            if separate and restore is not None:
                try:
                    restored = restore(alias)
                except (CredentialLost, RouteBlocked, PermissionError, FileNotFoundError):
                    restore_states.add('BLOCKED')
                    continue
                restore_states.add('PASS' if restored == data else 'FAIL')
        out['direct_read'] = ('NOT_TESTED' if not states else next(iter(states)) if len(states) == 1 else 'PARTIAL')
        if out['matched'] and out['mismatch']:
            out['identity'] = 'PARTIAL'
        elif out['matched']:
            out['identity'] = 'PASS'
        elif out['mismatch']:
            out['identity'] = 'FAIL'
        if restore_states:
            out['restoration'] = next(iter(restore_states)) if len(restore_states) == 1 else 'PARTIAL'
        if (out['direct_read'] == out['identity'] == out['latest'] == out['retention'] ==
                out['restoration'] == out['approval'] == out['store_type'] ==
                out['locator_integrity'] == out['source_integrity'] == 'PASS'):
            out['formal'] = 'PASS_MODEL_ONLY'
            out['intake'] = 'READY_MODEL_ONLY'
        if out['formal'] == 'PASS_MODEL_ONLY' and commit_requested is True:
            out['registration'] = 'PASS_MODEL_ONLY'
        return out
