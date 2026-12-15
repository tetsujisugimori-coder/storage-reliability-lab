"""Extract a publishable witness from a local synthetic owner IME trial."""

import argparse
from collections import Counter
from hashlib import sha256
from itertools import groupby
import json
from pathlib import Path


def sha(data):
    return sha256(data).hexdigest()


def summarize(receipt_path, trace_path):
    receipt_bytes = receipt_path.read_bytes()
    trace_bytes = trace_path.read_bytes()
    receipt = json.loads(receipt_bytes)
    samples = [json.loads(line) for line in trace_bytes.splitlines()]
    events = [event for sample in samples for event in sample["app"]["events"]]
    target = [s for s in samples if s["app"]["composing"]]
    groups = [list(group) for composing, group in groupby(samples, key=lambda s: s["app"]["composing"])
              if composing]
    old = receipt.get("before", {}).get("bodySha256")
    commit = receipt.get("after", {}).get("bodySha256")
    begins = [e for e in events if e["type"] == "compositionstart"]
    ends = [e for e in events if e["type"] == "compositionend"]
    first_cancel = next((e for e in ends if not e.get("dataLength")), None)
    before_next = []
    if first_cancel:
        next_begin = next((e for e in begins if e["order"] > first_cancel["order"]), None)
        before_next = [s for s in samples if s["app"]["time"] >= first_cancel["time"] and
                       (next_begin is None or s["app"]["time"] < next_begin["time"]) and
                       not s["app"]["composing"]]
    readback = (receipt.get("sameReadback") and all(receipt.get("visible", {}).values())
                and bool(receipt.get("visible")) and receipt.get("ownerWindowClosed"))
    return {
        "trialId": receipt["runId"],
        "productHead": receipt.get("head"),
        "productTree": receipt.get("tree"),
        "browser": receipt.get("browser"),
        "started": receipt.get("started"),
        "windowReady": receipt.get("ownerWindowReady"),
        "windowClosed": receipt.get("ownerWindowClosed"),
        "reopened": receipt.get("reopened"),
        "finished": receipt.get("finished"),
        "rawReceiptSha256": sha(receipt_bytes),
        "rawTraceSha256": sha(trace_bytes),
        "runRecorderStatus": receipt["status"],
        "samples": len(samples),
        "maxSampleStartGapMs": receipt.get("maxSampleStartGapMs"),
        "maxReadWindowMs": max((s["stopped"] - s["started"] for s in samples), default=None),
        "truncatedEventsObserved": any(s["app"]["overflow"] for s in samples),
        "eventCounts": dict(Counter(e["type"] for e in events)),
        "endEvents": [{"order": e["order"], "trusted": e["trusted"], "dataLength": e.get("dataLength")} for e in ends],
        "trustedCompositionStarts": sum(e["trusted"] for e in begins),
        "keys": [{
            "order": e["order"], "type": e["type"], "key": e["key"], "code": e["code"],
            "trusted": e["trusted"], "composing": e["composing"],
        } for e in events if e["type"] in {"keydown", "keyup"} and
            ({e.get("key"), e.get("code")} & {"Escape", "Enter", "NumpadEnter"})],
        "lineBreakInputEvents": [e["order"] for e in events if e.get("inputType") in {
            "insertLineBreak", "insertParagraph"}],
        "compositionGroups": [{
            "samples": len(group),
            "dbBodyStableInGroup": all(s["db"] for s in group) and
            len({s["db"]["bodySha256"] for s in group}) == 1,
            "dbRevisionStableInGroup": all(s["db"] for s in group) and
            len({s["db"]["revision"] for s in group}) == 1,
            "mirrorMatchedDbSamples": sum(bool(s["app"]["mirror"] and s["db"] and
                s["app"]["mirror"]["bodySha256"] == s["db"]["bodySha256"]) for s in group),
            "editorDifferedFromDbSamples": sum(bool(s["db"] and
                s["app"]["bodySha256"] != s["db"]["bodySha256"]) for s in group),
        } for group in groups],
        "composingSampleCount": len(target),
        "cancelReturnSamples": sum(bool(old) and s["db"] is not None and
            s["app"]["bodySha256"] == s["db"]["bodySha256"] == old for s in before_next),
        "timerScheduledSamples": sum(s["app"]["timerForSelected"] for s in samples),
        "queueActiveSamples": sum(bool(s["app"]["queue"] and s["app"]["queue"]["active"] is not None) for s in samples),
        "queuePendingSamples": sum(bool(s["app"]["queue"] and s["app"]["queue"]["pending"] is not None) for s in samples),
        "queueActiveEventSamples": sum(bool(e.get("queue") and e["queue"][1] is not None) for e in events),
        "queuePendingEventSamples": sum(bool(e.get("queue") and e["queue"][2] is not None) for e in events),
        "notesTransactions": [{"order": e["order"], "type": e["type"], "transactionId": e["transactionId"]}
                              for e in events if e["type"].startswith("tx-")],
        "productSaveCompletions": len(receipt.get("productSaveCompletions", [])),
        "startRevision": receipt.get("before", {}).get("revision"),
        "beforeCloseRevision": (receipt.get("lastObservedBeforeClose") or {}).get("revision"),
        "restartRevision": receipt.get("after", {}).get("revision"),
        "restartStatus": "PASS" if readback else "FAIL" if receipt.get("ownerWindowClosed") else "NOT_TESTED",
        "plannedBodyStatus": ("PASS" if receipt.get("expectedCommitPresent") else "FAIL") if commit else "NOT_TESTED",
        "verificationBoundary": "Event capture and sampled database/mirror reads use separate execution steps. "
            "Between-sample DB states and browser/OS boundaries not visible to the renderer are UNKNOWN.",
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("receipt", type=Path)
    parser.add_argument("trace", type=Path)
    args = parser.parse_args()
    print(json.dumps(summarize(args.receipt, args.trace), indent=2))
