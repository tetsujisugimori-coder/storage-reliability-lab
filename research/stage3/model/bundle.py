"""Synthetic in-memory atomic bundle model; not a persistence implementation."""
import hashlib
import json
from copy import deepcopy


def digest(obj):
    return hashlib.sha256(json.dumps(obj, sort_keys=True, ensure_ascii=False, separators=(',', ':')).encode()).hexdigest()


class Store:
    def __init__(self, initial):
        self.current = deepcopy(initial)
        self.head = digest(initial)
        self.prepared = {}
        self.results = {}

    def prepare(self, request, parent, body, attachments, metadata):
        if not request or body is None or attachments is None or metadata is None:
            raise ValueError('all bundle components required')
        bundle = {'body': body, 'attachments': attachments, 'metadata': metadata}
        candidate = {'parent': parent, 'bundle': deepcopy(bundle)}
        old = self.prepared.get(request)
        if old is not None and old != candidate:
            raise ValueError('request id reused')
        self.prepared[request] = candidate

    def commit(self, request, ledger):
        if request in self.results:
            return self.results[request]  # lost response: same id can be retried
        candidate = self.prepared[request]
        # An external trusted atomic CAS is needed in reality. This check and
        # assignment only simulate a single process, with no real ledger write.
        if ledger is None or ledger != self.head or digest(self.current) != self.head:
            return 'UNKNOWN_OR_CONFLICT'
        if candidate['parent'] != self.head:
            return 'STALE'
        self.current = deepcopy(candidate['bundle'])
        self.head = digest(self.current)
        self.results[request] = self.head
        return self.head
