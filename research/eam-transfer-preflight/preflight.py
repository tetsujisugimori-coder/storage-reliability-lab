"""Compare a transfer plan with existing observations before requesting a ledger write."""

import argparse
import json
import re
import time
from pathlib import Path


IDENTITY = ("trial", "evidence", "size", "sha256")
DRIVE = ("object_id", "drive_revision")
STATES = ("REQUESTED", "COPIED", "RECEIVED", "RESTORED", "ACTIVATED")
ROLES = dict(zip(STATES, ("custodian", "copier", "receiver", "restorer", "supervisor")))
LEDGER_BINDING = ("registry", "transfer", "evidence", "size", "sha256", "provenance",
                  "source_copy", "source_location", "destination_copy", "destination_location")


def field(record, name):
    if not isinstance(record, dict):
        return None
    value = record.get(name)
    if name in {"size", "revision", "expires_unix", "generation"}:
        minimum = 0 if name == "size" else 1
        return value if type(value) is int and value >= minimum else None
    if name == "sha256":
        return value if isinstance(value, str) and re.fullmatch("[0-9a-f]{64}", value) else None
    return value if isinstance(value, str) and value.strip() else None


def compare(expected, actual, names):
    """Report field names only. Observations may contain private identifiers."""
    issues = []
    for name in names:
        before, after = field(expected, name), field(actual, name)
        if before is None or after is None:
            issues.append(f"MISSING_OR_INVALID_{name.upper()}")
        elif before != after:
            issues.append(f"DIFFERENT_{name.upper()}")
    return issues


def preflight(plan, central, saved, received, restored, *, now):
    """Check binding and actor separation, even if the delivery has expired."""
    requested = compare(plan, central, (*IDENTITY, "registry", "revision"))
    expires = field(central, "expires_unix")
    if expires is None or expires <= now:
        requested.append("CENTRAL_EXPIRY_UNKNOWN_OR_PAST")
    if not isinstance(central, dict) or central.get("hold") is not False:
        requested.append("CENTRAL_HOLD_OR_UNKNOWN")
    if not isinstance(central, dict) or central.get("qualified") is not True:
        requested.append("CENTRAL_QUALIFICATION_UNKNOWN_OR_DENIED")

    observations = {"COPIED": saved, "RECEIVED": received, "RESTORED": restored}
    issues = {"REQUESTED": requested}
    seen = set()
    for state, record in observations.items():
        stage_issues = compare(plan, record, ("trial", "size", "sha256", *DRIVE))
        if state == "COPIED":
            stage_issues.extend(compare(plan, record, ("create_request", "drive_folder")))
        actor = field(record, "subject")
        if actor is None:
            stage_issues.append("SUBJECT_UNKNOWN")
        elif actor in seen:
            stage_issues.append("SUBJECT_REUSED")
        else:
            seen.add(actor)
        issues[state] = stage_issues

    issues["ACTIVATED"] = ["PRIOR_STAGE_BLOCKED"] if any(issues.values()) else []
    return issues


def ledger_readback(plan, stages, receipts, lookups):
    """Reconcile an auditor history with separate exact-request lookups."""
    if not isinstance(receipts, list) or not isinstance(lookups, dict):
        return {state: "UNKNOWN" for state in STATES}
    if len(receipts) > len(STATES):
        return {state: "FAIL" for state in STATES}

    results = dict.fromkeys(STATES, "UNKNOWN")
    previous_request = None
    previous_generation = 0
    requests = set()
    chain_broken = False
    for state, row in zip(STATES, receipts):
        request = field(row, "request")
        generation = field(row, "generation")
        expected = stages.get(state) if isinstance(stages, dict) else None
        if (request is None or request in requests or generation is None or generation <= previous_generation
                or row.get("state") != state or "previous_request" not in row
                or row["previous_request"] != previous_request
                or row.get("role") != ROLES[state] or compare(plan, row, LEDGER_BINDING)
                or compare(expected, row, ("request", "subject"))):
            results[state] = "FAIL"
            chain_broken = True
            continue

        requests.add(request)
        previous_request, previous_generation = request, generation
        lookup = lookups.get(request)
        if not isinstance(lookup, dict) or lookup.get("status") == "UNKNOWN":
            chain_broken = True
            continue
        if lookup.get("status") != "COMMITTED" or compare(row, lookup, ("state", "generation")):
            results[state] = "FAIL"
            chain_broken = True
        elif not chain_broken:
            results[state] = "MATCHED"
    return results


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("record", type=Path, help="Local JSON from the evidence and ledger readers")
    args = parser.parse_args()
    try:
        record = json.loads(args.record.read_text(encoding="utf-8-sig"))
        if not isinstance(record, dict):
            raise ValueError("expected a JSON object")
    except (OSError, ValueError, RecursionError):
        parser.exit(2, "Could not read transfer preflight input.\n")
    plan = record.get("plan")
    issues = preflight(plan, record.get("central"), record.get("copy"), record.get("receive"), record.get("restore"),
                       now=int(time.time()))
    readback = ledger_readback(plan, record.get("stages"), record.get("receipts"), record.get("lookups"))
    print(json.dumps({"admission_blockers": issues, "ledger_readback": readback}, indent=2))
    if "FAIL" in readback.values():
        return 1
    return 2 if any(issues.values()) or "UNKNOWN" in readback.values() else 0


if __name__ == "__main__":
    raise SystemExit(main())
