"""In-memory atomic bundle/state model; never use with production data."""
from __future__ import annotations
import hashlib
import json
from copy import deepcopy


def hash_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def prepare(body: bytes, attachments: dict[str, bytes], metadata: dict) -> dict:
    if not isinstance(body, bytes) or not isinstance(attachments, dict) or not isinstance(metadata, dict):
        raise ValueError('invalid components')
    if any(not isinstance(k, str) or not k or not isinstance(v, bytes) for k, v in attachments.items()):
        raise ValueError('invalid attachment')
    # A canonical manifest binds names, bytes, body and management information.
    meta = json.dumps(metadata, sort_keys=True, ensure_ascii=False, separators=(',', ':'), allow_nan=False).encode()
    manifest = {'body': hash_bytes(body), 'attachments': {k: hash_bytes(v) for k, v in sorted(attachments.items())}, 'metadata': hash_bytes(meta)}
    return {'body': body, 'attachments': deepcopy(attachments), 'metadata': deepcopy(metadata), 'manifest': manifest}


def valid(bundle: dict) -> bool:
    try:
        return prepare(bundle['body'], bundle['attachments'], bundle['metadata'])['manifest'] == bundle['manifest']
    except (ValueError, TypeError, KeyError):
        return False


def fingerprint(bundle: dict) -> str:
    return hash_bytes(json.dumps(bundle['manifest'], sort_keys=True, ensure_ascii=False, separators=(',', ':')).encode())


class BundleLab:
    """Model only. All objects, drafts, transaction history and ledger are volatile."""
    def __init__(self, initial: dict):
        if not valid(initial):
            raise ValueError('invalid initial bundle')
        self.current = deepcopy(initial)
        self.revision = 0
        self.ledger_revision = 0
        self.ledger_fingerprint = fingerprint(initial)
        self.ledger_available = True
        self.transactions = {}
        self.drafts = {}
        self.state = 'EDITING'

    def rescue(self, draft_id: str, value: dict) -> str:
        if not draft_id or draft_id in self.drafts:
            return 'DRAFT_ID_CONFLICT'
        self.drafts[draft_id] = deepcopy(value)
        self.state = 'DRAFT_RESCUED_VOLATILE'
        return self.state

    def commit(self, bundle: dict, expected: int, tx: str, fail_before_commit: bool = False) -> str:
        if not isinstance(tx, str) or not tx or not isinstance(expected, int) or isinstance(expected, bool) or not valid(bundle):
            return 'INVALID_NO_CHANGE'
        if not self.ledger_available:
            return 'UNKNOWN_NO_CHANGE'
        if (not valid(self.current) or self.ledger_revision != self.revision
                or self.ledger_fingerprint != fingerprint(self.current)):
            return 'LEDGER_MISMATCH_NO_CHANGE'
        candidate_fingerprint = fingerprint(bundle)
        if tx in self.transactions:
            return 'ALREADY_COMMITTED' if self.transactions[tx] == candidate_fingerprint else 'TX_CONFLICT_NO_CHANGE'
        if expected != self.revision:
            return 'STALE_NO_CHANGE'
        self.state = 'SAVING'
        if fail_before_commit:
            self.state = 'SAVE_FAILED'
            return 'INTERRUPTED_NO_CHANGE'
        self.current = deepcopy(bundle)
        self.revision += 1
        self.ledger_revision = self.revision
        self.ledger_fingerprint = candidate_fingerprint
        self.transactions[tx] = candidate_fingerprint
        self.state = 'COMMITTED_SIMULATED'
        return self.state
