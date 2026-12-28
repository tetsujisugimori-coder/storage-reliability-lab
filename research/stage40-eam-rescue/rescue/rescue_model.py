"""Synthetic in-memory protocol; no filesystem, EAM, cloud or product access."""
from copy import deepcopy
from hashlib import sha256
import json
from threading import RLock
from uuid import uuid4


def fingerprint(document):
    return sha256(json.dumps(document, sort_keys=True, separators=(',', ':'),
                             ensure_ascii=False).encode('utf-8')).hexdigest()


class Coordinator:
    """The single shared, durable, linearizable authority is an explicit assumption."""
    def __init__(self, snapshot=None):
        s = deepcopy(snapshot) if snapshot is not None else {'requests': {}, 'next': 1, 'authority': uuid4().hex}
        self.requests, self.next = s['requests'], s['next']
        self.authority = s['authority']
        self.lock = RLock()

    def snapshot(self):
        with self.lock:
            return deepcopy({'requests': self.requests, 'next': self.next, 'authority': self.authority})

    def send(self, request_id, document, destination, stores, failure=None):
        """Return status and candidate ID; UNKNOWN never automatically repeats output."""
        with self.lock:
            if not isinstance(request_id, str) or not request_id.strip():
                return ('REJECTED', None)
            if destination not in stores:
                return ('UNKNOWN', None)
            digest = fingerprint(document)
            record = self.requests.get(request_id)
            if record is not None and record['digest'] != digest:
                return ('CONFLICT', record['candidate'])
            if record is None:
                candidate = f'candidate-{self.next}'
                self.next += 1
                record = {'candidate': candidate, 'digest': digest, 'document': deepcopy(document),
                          'status': 'READY', 'attempts': []}
                self.requests[request_id] = record
            if record['status'] in ('UNKNOWN', 'COMMITTED', 'CONFLICT'):
                return (record['status'], record['candidate'])
            # Atomically reserve one attempt before issuing an external write.
            record['attempts'].append(destination)
            record['status'] = 'UNKNOWN'
            if failure == 'before_write':
                return ('UNKNOWN', record['candidate'])
            envelope = {'authority': self.authority, 'request': request_id,
                        'candidate': record['candidate'], 'digest': digest,
                        'document': deepcopy(document)}
            existing = stores[destination].get(record['candidate'])
            if existing is not None and existing != envelope:
                record['status'] = 'CONFLICT'
                return ('CONFLICT', record['candidate'])
            stores[destination][record['candidate']] = envelope
            if failure == 'after_write':
                return ('UNKNOWN', record['candidate'])
            record['status'] = 'COMMITTED'
            return ('COMMITTED', record['candidate'])

    def query(self, request_id, stores, inaccessible=()):
        """Directly inspect every attempted store; inaccessible results remain UNKNOWN."""
        with self.lock:
            record = self.requests.get(request_id)
            if record is None:
                return ('UNKNOWN_REQUEST', None)
            if record['status'] in ('COMMITTED', 'CONFLICT'):
                return (record['status'], record['candidate'])
            observations = []
            for dest in set(record['attempts']):
                if dest in inaccessible or dest not in stores:
                    return ('UNKNOWN', record['candidate'])
                entry = stores[dest].get(record['candidate'])
                if entry is not None:
                    expected = {'authority': self.authority, 'request': request_id,
                                'candidate': record['candidate'], 'digest': record['digest'],
                                'document': record['document']}
                    observations.append(entry == expected)
            if any(value is False for value in observations):
                record['status'] = 'CONFLICT'
            elif observations:
                record['status'] = 'COMMITTED'
            else:
                # Under the documented complete and authoritative read assumption only.
                record['status'] = 'READY'
            return (record['status'], record['candidate'])


def restore_isolated(source, target, interrupt=False):
    """Toy transaction: stage copies and apply all-or-none, never overwrite a collision."""
    staged = deepcopy(target)
    for key, value in source.items():
        if key in staged and staged[key] != value:
            return ('CONFLICT', deepcopy(target))
        staged[key] = deepcopy(value)
        if interrupt:
            return ('UNKNOWN', deepcopy(target))
    return ('COMMITTED', staged)
