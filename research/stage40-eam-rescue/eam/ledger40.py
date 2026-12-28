"""Synthetic, in-memory transfer and fault scope model. Never connect to real EAM."""
from dataclasses import dataclass, field
from hashlib import sha256


def _id(x):
    return isinstance(x, str) and bool(x.strip()) and x == x.strip()


def _hash(data):
    return sha256(data).hexdigest()


@dataclass(frozen=True)
class Source:
    evidence: str
    generation: int
    size: int
    digest: str


@dataclass(frozen=True)
class Replica:
    evidence: str
    replica: str
    generation: int
    owner: str
    retained_through: int
    saver: str


@dataclass(frozen=True)
class Location:
    evidence: str
    replica: str
    alias: str
    status: str = 'ACTIVE'


@dataclass(frozen=True)
class MoveReceipt:
    evidence: str
    replica: str
    generation: int
    old: str
    new: str
    reviewer: str
    approved_replica: str
    # These are *synthetic claims*, not proof of real-world authorization.
    approved: bool
    direct: bool
    restored_in_isolation: bool


@dataclass(frozen=True)
class Observation:
    evidence: str
    replica: str
    generation: int
    alias: str
    reader: str
    data: bytes


@dataclass(frozen=True)
class State:
    locations: object = field(default_factory=dict)
    history: object = field(default_factory=list)


@dataclass
class Ledger:
    sources: dict = field(default_factory=dict)
    replicas: dict = field(default_factory=dict)
    _state: State = field(default_factory=State)
    # An independently verified mapping is a precondition in this model.
    # It is only injected synthetic data here and provides no real authenticity.
    authority: dict = field(default_factory=dict)
    authority_verified: bool = False
    source_authority: dict = field(default_factory=dict)
    source_authority_verified: bool = False

    @property
    def locations(self):
        return self._state.locations

    @locations.setter
    def locations(self, value):
        self._state = State(value, self._state.history)

    @property
    def history(self):
        return self._state.history

    @history.setter
    def history(self, value):
        self._state = State(self._state.locations, value)

    def add_source(self, source):
        if (not isinstance(source, Source) or not _id(source.evidence)
            or type(source.generation) is not int or source.generation < 0
            or type(source.size) is not int or source.size < 0
            or not isinstance(source.digest, str) or len(source.digest) != 64
            or any(c not in '0123456789abcdef' for c in source.digest)):
            raise ValueError('invalid source')
        key = (source.evidence, source.generation)
        if key in self.sources and self.sources[key] != source:
            raise ValueError('source conflict')
        self.sources[key] = source

    def add_replica(self, replica):
        if (not isinstance(replica, Replica) or not all(_id(x) for x in (replica.evidence, replica.replica, replica.owner, replica.saver))
            or type(replica.generation) is not int or replica.generation < 0
            or type(replica.retained_through) is not int):
            raise ValueError('invalid replica')
        if (replica.evidence, replica.generation) not in self.sources:
            raise ValueError('source missing')
        if replica.replica in self.replicas and self.replicas[replica.replica] != replica:
            raise ValueError('replica conflict')
        self.replicas[replica.replica] = replica

    def add_location(self, loc):
        if (not isinstance(loc, Location) or not all(_id(x) for x in (loc.evidence, loc.replica, loc.alias))
            or loc.status != 'ACTIVE'):
            raise ValueError('invalid location')
        rep = self.replicas.get(loc.replica)
        if not rep or rep.evidence != loc.evidence:
            raise ValueError('location has no replica')
        if loc.alias in self.locations and self.locations[loc.alias] != loc:
            raise ValueError('alias conflict')
        if loc.alias in self.authority and self.authority[loc.alias] != (loc.evidence, loc.replica):
            raise ValueError('authority conflict')
        self.locations[loc.alias] = loc

    def _history_valid(self, loc):
        matches = [entry for entry in self.history
                   if isinstance(entry, tuple) and len(entry) == 3
                   and isinstance(entry[0], MoveReceipt) and entry[0].old == loc.alias]
        if len(matches) != 1:
            return False
        receipt, direct, restored = matches[0]
        rep = self.replicas.get(loc.replica)
        source = self.sources.get((loc.evidence, receipt.generation))
        new = self.locations.get(receipt.new)
        binding = (loc.evidence, loc.replica, receipt.generation, receipt.new, receipt.reviewer)
        return (isinstance(rep, Replica) and isinstance(source, Source) and isinstance(new, Location)
                and (receipt.evidence, receipt.replica, receipt.generation) == (loc.evidence, loc.replica, rep.generation)
                and receipt.old != receipt.new and (new.evidence, new.replica) == (loc.evidence, loc.replica)
                and receipt.approved_replica == loc.replica and receipt.approved is True
                and receipt.direct is True and receipt.restored_in_isolation is True
                and _id(receipt.reviewer) and receipt.reviewer != rep.saver
                and isinstance(direct, Observation) and isinstance(restored, Observation)
                and (direct.evidence, direct.replica, direct.generation, direct.alias, direct.reader) == binding
                and (restored.evidence, restored.replica, restored.generation, restored.alias, restored.reader) == binding
                and isinstance(direct.data, bytes) and isinstance(restored.data, bytes)
                and (len(direct.data), _hash(direct.data)) == (source.size, source.digest)
                and restored.data == direct.data)

    def integrity(self, replica):
        """Return ledger/case/replica fault scope. Unknown attribution is global HOLD."""
        out = {'ledger': 'PASS', 'case': 'PASS', 'replica': 'PASS'}
        if (self.authority_verified is not True or self.source_authority_verified is not True
            or type(self.authority) is not dict or type(self.source_authority) is not dict
            or not isinstance(self._state, State) or type(self.locations) is not dict
            or type(self.replicas) is not dict or type(self.sources) is not dict
            or type(self.history) is not list or any(type(entry) is not tuple or len(entry) != 3
              or not isinstance(entry[0], MoveReceipt) or not isinstance(entry[1], Observation)
              or not isinstance(entry[2], Observation) for entry in self.history)):
            return {'ledger': 'HOLD', 'case': 'HOLD', 'replica': 'HOLD'}
        target = self.replicas.get(replica)
        if not isinstance(target, Replica) or target.replica != replica:
            return {'ledger': 'HOLD', 'case': 'HOLD', 'replica': 'HOLD'}
        if (not all(_id(x) for x in (target.evidence, target.replica, target.owner, target.saver))
            or type(target.generation) is not int or target.generation < 0
            or type(target.retained_through) is not int):
            out['case'] = out['replica'] = 'HOLD'
            return out
        for alias, loc in self.locations.items():
            if (not _id(alias) or not isinstance(loc, Location) or alias != loc.alias
                or not all(_id(x) for x in (loc.evidence, loc.replica))
                or loc.status not in ('ACTIVE', 'RETIRED')):
                return {'ledger': 'HOLD', 'case': 'HOLD', 'replica': 'HOLD'}
            binding = self.authority.get(alias)
            if binding != (loc.evidence, loc.replica):
                return {'ledger': 'HOLD', 'case': 'HOLD', 'replica': 'HOLD'}
            rep = self.replicas.get(loc.replica)
            if (not isinstance(rep, Replica) or rep.replica != loc.replica or rep.evidence != loc.evidence):
                if loc.evidence == target.evidence:
                    out['case'] = 'HOLD'
                    if loc.replica == replica:
                        out['replica'] = 'HOLD'
            elif loc.status == 'RETIRED' and not self._history_valid(loc):
                if loc.evidence == target.evidence:
                    out['case'] = 'HOLD'
                    if loc.replica == replica:
                        out['replica'] = 'HOLD'
        # Extra authority entries are unaccounted provenance, not evidence of safe absence.
        if set(self.authority) != set(self.locations):
            return {'ledger': 'HOLD', 'case': 'HOLD', 'replica': 'HOLD'}
        source = self.sources.get((target.evidence, target.generation))
        if (not isinstance(source, Source) or (source.evidence, source.generation) != (target.evidence, target.generation)
            or self.source_authority.get((target.evidence, target.generation)) != source
            or type(source.size) is not int or source.size < 0 or not isinstance(source.digest, str)
            or len(source.digest) != 64 or any(x not in '0123456789abcdef' for x in source.digest)):
            out['case'] = out['replica'] = 'HOLD'
        return out

    def move_and_retire(self, receipt, direct, restored):
        """Commit an evidenced synthetic transition atomically; no old object is deleted."""
        if not isinstance(receipt, MoveReceipt):
            return 'HOLD'
        if (type(self.replicas) is not dict or not isinstance(self._state, State)
            or type(self.locations) is not dict or type(self.history) is not list):
            return 'HOLD'
        rep = self.replicas.get(receipt.replica)
        old = self.locations.get(receipt.old)
        new = self.locations.get(receipt.new)
        if (not isinstance(rep, Replica) or rep.evidence != receipt.evidence or rep.generation != receipt.generation
            or receipt.old == receipt.new or not isinstance(old, Location) or not isinstance(new, Location)
            or old.status != 'ACTIVE' or new.status != 'ACTIVE'
            or (old.evidence, old.replica) != (receipt.evidence, receipt.replica)
            or (new.evidence, new.replica) != (receipt.evidence, receipt.replica)
            or receipt.approved_replica != receipt.replica
            or receipt.approved is not True or receipt.direct is not True or receipt.restored_in_isolation is not True
            or not _id(receipt.reviewer) or receipt.reviewer == rep.saver
            or any(v != 'PASS' for v in self.integrity(rep.replica).values())):
            return 'HOLD'
        source = self.sources.get((receipt.evidence, receipt.generation))
        binding = (receipt.evidence, receipt.replica, receipt.generation, receipt.new, receipt.reviewer)
        if (not isinstance(source, Source) or not isinstance(direct, Observation) or not isinstance(restored, Observation)
            or (direct.evidence, direct.replica, direct.generation, direct.alias, direct.reader) != binding
            or (restored.evidence, restored.replica, restored.generation, restored.alias, restored.reader) != binding
            or not isinstance(direct.data, bytes) or not isinstance(restored.data, bytes)
            or (len(direct.data), _hash(direct.data)) != (source.size, source.digest)
            or restored.data != direct.data):
            return 'HOLD'
        try:
            locations = dict(self.locations)
            locations[receipt.old] = Location(old.evidence, old.replica, old.alias, 'RETIRED')
            history = [*self.history, (receipt, direct, restored)]
            # Publish the two related in-memory changes in one state reference assignment.
            self._state = State(locations, history)
        except Exception:
            return 'HOLD'
        return 'MOVE_RECORDED_MODEL_ONLY'

    def audit(self, replica, observed, *, approved, reviewer, required_through, latest_generation, restored):
        """Returns partial checks only; no external account, storage, deletion or registration."""
        scope = self.integrity(replica)
        out = {'scope': scope, 'location': 'UNKNOWN', 'direct': 'NOT_TESTED', 'identity': 'UNKNOWN',
               'restoration': 'NOT_TESTED', 'retention': 'UNKNOWN', 'approval': 'UNKNOWN',
               'formal': 'HOLD', 'registration': 'HOLD', 'observation_counts': {}}
        if any(v != 'PASS' for v in scope.values()):
            return out
        rep = self.replicas[replica]
        source = self.sources[(rep.evidence, rep.generation)]
        locs = [loc for loc in self.locations.values() if loc.replica == replica and loc.status == 'ACTIVE']
        if not locs:
            return out
        states = []
        for loc in locs:
            val = observed.get(loc.alias, 'UNKNOWN')
            if isinstance(val, bytes):
                states.append('PASS' if (len(val), _hash(val)) == (source.size, source.digest) else 'MISMATCH')
            elif val in ('ABSENT', 'DENIED', 'CREDENTIAL_LOST', 'ROUTE_BLOCKED', 'TEMPORARY', 'UNKNOWN'):
                states.append(val)
            else:
                states.append('UNKNOWN')
        out['location'] = 'ACTIVE_RECORDED'
        out['observation_counts'] = {s: states.count(s) for s in sorted(set(states))}
        out['direct'] = states[0] if len(set(states)) == 1 else 'PARTIAL'
        if all(s == 'PASS' for s in states):
            out['identity'] = 'PASS'
        elif 'MISMATCH' in states:
            out['identity'] = 'FAIL' if len(states) == 1 else 'PARTIAL'
        if approved == {replica}:
            out['approval'] = 'PASS'
        if type(required_through) is int and rep.retained_through >= required_through:
            out['retention'] = 'PASS'
        separate = _id(reviewer) and reviewer != rep.saver
        if (separate and isinstance(restored, Observation) and restored.evidence == rep.evidence
            and restored.replica == replica and restored.generation == rep.generation and restored.reader == reviewer
            and any(loc.alias == restored.alias for loc in locs) and isinstance(restored.data, bytes)):
            out['restoration'] = 'PASS' if (len(restored.data), _hash(restored.data)) == (source.size, source.digest) else 'FAIL'
        if (out['direct'] == out['identity'] == out['restoration'] == out['retention'] == out['approval'] == 'PASS'
            and type(latest_generation) is int and latest_generation == rep.generation):
            out['formal'] = 'PASS_MODEL_ONLY'
        return out
