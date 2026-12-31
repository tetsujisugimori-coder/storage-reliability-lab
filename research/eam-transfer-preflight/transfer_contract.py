"""Request, confirmation and readback rules shared by SRL and the N3 candidate."""

from hashlib import sha256
from contextlib import closing
import json
import sqlite3

from preflight import ROLES, STATES, field


BINDING = (
    "registry", "epoch", "trial", "transfer", "evidence", "size", "sha256",
    "provenance", "revision", "delivery_digest", "source_copy", "destination_copy",
    "source_location", "destination_location", "origin_trial", "origin_revision",
    "object_id", "drive_revision", "drive_folder", "create_request", "recognition",
    "retain_until", "custody_subject", "source_evidence",
)
COMMAND = {"request", "state", "previous_request", "previous_receipt", "expected_generation", "plan"}
SCHEMA = "srl.eam-transfer/1"


class Hold(RuntimeError):
    pass


def encode(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=True, allow_nan=False)


def digest(value):
    return sha256(encode(value).encode("ascii")).hexdigest()


def valid_binding(plan):
    if type(plan) is not dict or plan.keys() != set(BINDING):
        return False
    numbers = {"origin_revision", "retain_until"}
    for key in BINDING:
        if key in numbers:
            if type(plan[key]) is not int or plan[key] < 1:
                return False
        elif key == "delivery_digest":
            if field({"sha256": plan[key]}, "sha256") is None:
                return False
        elif field(plan, key) is None:
            return False
    return (plan["source_copy"] != plan["destination_copy"]
            and plan["source_location"] != plan["destination_location"])


def valid_command(command):
    if type(command) is not dict or command.keys() != COMMAND or not valid_binding(command["plan"]):
        return False
    request = field(command, "request")
    generation = command["expected_generation"]
    if (request is None or request == command["plan"]["create_request"]
            or command["state"] not in STATES or type(generation) is not int or generation < 1):
        return False
    if command["state"] == "REQUESTED":
        return command["previous_request"] is None and command["previous_receipt"] is None
    return (field(command, "previous_request") is not None
            and command["previous_request"] != request
            and field({"sha256": command["previous_receipt"]}, "sha256") is not None)


def confirmed(command, reply):
    """Check the authority's receipt against the exact submitted request."""
    if not valid_command(command) or type(reply) is not dict or reply.keys() != {"status", "receipt"}:
        return False
    receipt = reply["receipt"]
    if reply["status"] != "COMMITTED" or type(receipt) is not dict:
        return False
    expected = {
        "schema": SCHEMA, "plan": command["plan"], "request": command["request"],
        "request_digest": digest(command), "state": command["state"],
        "previous_request": command["previous_request"], "previous_receipt": command["previous_receipt"],
        "generation": command["expected_generation"] + 1, "role": ROLES[command["state"]],
    }
    if not valid_binding(receipt.get("plan")) or any(receipt.get(key) != value for key, value in expected.items()):
        return False
    if type(receipt.get("generation")) is not int:
        return False
    if field(receipt, "subject") is None or field(receipt, "qualification_ref") is None:
        return False
    issued = receipt.get("issued_at")
    if type(issued) is not int or issued <= 0:
        return False
    evidence = receipt.get("attestation")
    expected_kind = {
        "REQUESTED": "source", "COPIED": "stored", "RECEIVED": "received",
        "RESTORED": "restored", "ACTIVATED": "restored",
    }[command["state"]]
    if (type(evidence) is not dict or evidence.get("kind") != expected_kind
            or field(evidence, "reference") is None or field(evidence, "subject") is None
            or type(evidence.get("observed_at")) is not int or not 0 < evidence["observed_at"] <= issued
            or field(evidence, "method") is None
            or field(receipt, "adoption_ref") is None):
        return False
    if command["state"] in {"COPIED", "RECEIVED", "RESTORED"} and evidence["subject"] != receipt["subject"]:
        return False
    return receipt.keys() == expected.keys() | {
        "subject", "issued_at", "qualification_ref", "adoption_ref", "attestation",
    }


def reconcile(commands, receipts, lookups):
    """Only report a contiguous confirmed prefix of one transfer."""
    if not isinstance(commands, list) or not isinstance(receipts, list) or not isinstance(lookups, dict):
        return dict.fromkeys(STATES, "UNKNOWN")
    if len(commands) > len(STATES) or len(receipts) > len(commands):
        return dict.fromkeys(STATES, "FAIL")
    results = dict.fromkeys(STATES, "UNKNOWN")
    previous = None
    subjects = set()
    requests = set()
    blocked = False
    for state, command, row in zip(STATES, commands, receipts):
        if (not valid_command(command) or command["state"] != state
                or not confirmed(command, {"status": "COMMITTED", "receipt": row})
                or row["request"] in requests
                or row["subject"] in subjects
                or previous is not None and (
                    row["plan"] != previous["plan"] or row["adoption_ref"] != previous["adoption_ref"]
                    or row["previous_request"] != previous["request"]
                    or row["previous_receipt"] != digest(previous)
                    or row["generation"] != previous["generation"] + 1
                    or row["issued_at"] < previous["issued_at"]
                    or state in {"RECEIVED", "RESTORED"}
                    and row["attestation"].get("derived_from") != previous["attestation"]["reference"]
                    or state == "ACTIVATED" and row["attestation"] != previous["attestation"]
                )):
            results[state] = "FAIL"
            break
        subjects.add(row["subject"])
        requests.add(row["request"])
        previous = row
        lookup = lookups.get(row["request"])
        if lookup is None or lookup == {"status": "UNKNOWN"}:
            blocked = True
        elif lookup != {"status": "COMMITTED", "receipt": row} or not confirmed(command, lookup):
            results[state] = "FAIL"
            blocked = True
        elif not blocked:
            results[state] = "MATCHED"
    return results


class TransferClient:
    """SRL journals intent locally and resolves a pending request by authority lookup."""

    def __init__(self, api, journal):
        self.api = api
        self.journal = journal
        with closing(sqlite3.connect(journal)) as db, db:
            db.execute("""CREATE TABLE IF NOT EXISTS intents (
                slot TEXT PRIMARY KEY, command TEXT NOT NULL, request TEXT NOT NULL UNIQUE)""")

    def advance(self, command, credential):
        if not valid_command(command):
            raise Hold("INVALID_COMMAND")
        plan = command["plan"]
        lineage = [plan["registry"], plan["transfer"]]
        index = STATES.index(command["state"])
        slot = encode([*lineage, index])
        with closing(sqlite3.connect(self.journal)) as db, db:
            db.execute("BEGIN IMMEDIATE")
            stored = db.execute("SELECT command FROM intents WHERE slot=?", (slot,)).fetchone()
            if stored is not None and stored[0] != encode(command):
                raise Hold("REQUEST_ALREADY_JOURNALED")
            self._check_predecessors(db, lineage, command, credential, index)
            if stored is None:
                try:
                    db.execute("INSERT INTO intents VALUES (?,?,?)", (slot, encode(command), command["request"]))
                except sqlite3.IntegrityError as error:
                    raise Hold("REQUEST_ALREADY_JOURNALED") from error

        if stored is None:
            try:
                reply = self.api.execute(command, credential)
            except OSError:
                reply = self._lookup(command, credential)
        else:
            reply = self._lookup(command, credential)
        if not confirmed(command, reply):
            raise Hold("OUTCOME_UNKNOWN")
        return reply

    def _check_predecessors(self, db, lineage, command, credential, index):
        if not index:
            return
        commands, receipts, lookups = [], [], {}
        for step in range(index):
            stored = db.execute("SELECT command FROM intents WHERE slot=?", (encode([*lineage, step]),)).fetchone()
            if stored is None:
                raise Hold("PREDECESSOR_UNKNOWN")
            earlier = json.loads(stored[0])
            reply = self._lookup(earlier, credential)
            if not confirmed(earlier, reply):
                raise Hold("PREDECESSOR_UNKNOWN")
            commands.append(earlier)
            receipts.append(reply["receipt"])
            lookups[earlier["request"]] = reply
        results = reconcile(commands, receipts, lookups)
        if any(results[state] != "MATCHED" for state in STATES[:index]):
            raise Hold("PREDECESSOR_MISMATCH")
        receipt = receipts[-1]
        if receipt["plan"] != command["plan"] or receipt["request"] != command["previous_request"]:
            raise Hold("PREDECESSOR_MISMATCH")
        if (digest(receipt) != command["previous_receipt"]
                or receipt["generation"] != command["expected_generation"]):
            raise Hold("PREDECESSOR_MISMATCH")

    def _lookup(self, command, credential):
        try:
            return self.api.lookup(command, credential)
        except OSError:
            return {"status": "UNKNOWN"}
