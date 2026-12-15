"""Audit the local owner's earlier synthetic IME trace and report aggregates only."""

from collections import Counter
from datetime import datetime, timezone
import hashlib
import itertools
import json
from pathlib import Path
import re


REVIEW = Path(__file__).resolve().parent
OWNER = REVIEW.parent / "stage27-owner-ime"


def sha(data):
    if isinstance(data, str):
        data = data.encode("utf-8")
    return hashlib.sha256(data).hexdigest()


def main():
    start = datetime.now(timezone.utc).isoformat()
    saved = [(path, json.loads(path.read_bytes())) for path in OWNER.glob("*.json")]
    summary, = (data for _, data in saved if data.get("specification") == "SRL27-HZ-ADDENDUM/1")
    raw_path, original = next((path, data) for path, data in saved
                              if data.get("specification") == "SRL27-HZ/1" and sha(path.read_bytes()) == summary["rawReceiptSha256"])
    trace_path = raw_path.with_suffix(".jsonl")
    trace_bytes = trace_path.read_bytes()
    assert sha(trace_bytes) == summary["rawTraceSha256"]
    rows = [json.loads(line) for line in trace_bytes.splitlines()]
    assert len(rows) == summary["samples"] == 881
    assert original["head"] == summary["head"] == "bc9bda19fdcb74c0ab17ecf11f1e1f0c43c02e67"
    assert original["tree"] == summary["tree"] == "231f24456cdfcb8d87c6e0f456ec94dcaa196666"
    assert original["runId"] == summary["runId"]
    assert original["ownerWindowReady"] == summary["ready"]
    assert original["ownerWindowClosed"] == summary["closed"] and original["reopened"] == summary["reopened"]
    assert original["before"]["revision"] == summary["baselineRevision"]
    assert original["after"]["revision"] == summary["finalRevision"]
    assert not any(row["app"]["overflow"] for row in rows)
    assert all(row["db"]["id"] == row["app"]["id"] == original["before"]["id"] for row in rows)
    totals = Counter(row["app"]["status"] for row in rows)
    assert totals == summary["statusTotals"] and totals["composing"] == 94

    composing_segments = [list(group) for active, group in itertools.groupby(rows, lambda row: row["app"]["composing"]) if active]
    assert sum(map(len, composing_segments)) == totals["composing"]
    assert len(composing_segments) == 2
    composition_results = []
    for group, claimed in zip(composing_segments, summary["compositions"]):
        dbs = {row["db"]["bodySha256"] for row in group}
        editors_diverged = sum(row["app"]["bodySha256"] != row["db"]["bodySha256"] for row in group)
        mirrors_matched = sum(row["app"].get("mirror") is not None and
                              row["app"]["mirror"]["bodySha256"] == row["db"]["bodySha256"] for row in group)
        assert len(dbs) == 1 and mirrors_matched == len(group)
        assert len(group) == claimed["samples"] and claimed["dbBodyCount"] == 1
        composition_results.append({"samples": len(group), "editorValuesDifferentFromCommitted": editors_diverged,
                                    "stableDbBody": True, "mirrorMatchesDb": mirrors_matched})

    events = [event for row in rows for event in row["app"]["events"]]
    starts = sorted([event for event in events if event["type"] == "compositionstart"], key=lambda event: event["time"])
    ends = sorted([event for event in events if event["type"] == "compositionend"], key=lambda event: event["time"])
    assert len(starts) == len(ends) == 2 and starts[0]["time"] < ends[0]["time"] < starts[1]["time"] < ends[1]["time"]
    assert all(event["trusted"] for event in starts)
    end_flags = [event["trusted"] for event in ends]
    assert end_flags == [item["endTrusted"] for item in summary["compositions"]] == [False, False]
    assert ends[0]["dataLength"] == 0 and ends[1]["dataLength"] > 0
    after_cancel = [row for row in rows if ends[0]["time"] <= row["app"]["time"] < starts[1]["time"] and not row["app"]["composing"]]
    cancel_matches = sum(row["app"]["bodySha256"] == row["db"]["bodySha256"] for row in after_cancel)
    cancellation_reverted = bool(after_cancel) and all(row["app"]["bodySha256"] == composing_segments[0][0]["db"]["bodySha256"] for row in after_cancel)
    assert cancellation_reverted and cancel_matches == summary["cancellationReadbackSamples"]
    escape_seen = any(event["type"] == "keydown" and event.get("key") == "Escape" for event in events)
    assert escape_seen is summary["escapeKeyCaptured"] is False

    assert original["sameReadback"] is summary["prePostDatabaseMatch"] is True
    assert original["after"] == original["lastObservedBeforeClose"] == rows[-1]["db"]
    assert all(original["visible"].values()) and summary["prePostScreenReadbackMatch"] is True
    fixture = (OWNER / "observe.cjs").read_text(encoding="utf-8")
    base = re.search(r"const body = '([^'\n]+)';", fixture).group(1)
    intent = re.search(r"const expectedBody = body \+ '([^'\n]+)';", fixture).group(1)
    observed_body = original["after"]["bodySha256"]
    assert original["before"]["bodySha256"] == sha(base)
    assert original["expectedCommitPresent"] is summary["exactPlannedBody"] is False and observed_body != sha(base + intent)
    assert observed_body == sha(base + "\n" + intent) and summary["newlinePlusIntendedText"] is True
    assert sha(base + "\n") == composing_segments[0][0]["db"]["bodySha256"]
    active = sum(bool(row["app"].get("queue") and row["app"]["queue"]["active"] is not None) for row in rows)
    pending = sum(bool(row["app"].get("queue") and row["app"]["queue"]["pending"] is not None) for row in rows)
    assert active == summary["activeQueueSamples"] == 0 and pending == summary["pendingQueueSamples"] == 0
    assert max(row["stopped"] - row["started"] for row in rows) == summary["maxReadWindowMs"]
    assert original["maxSampleStartGapMs"] == summary["maxSampleStartGapMs"]
    assert [row["revision"] for row in original["productSaveCompletions"]] == summary["saveRequestsObserved"]

    safe = {"schema": "SRL28-IM-IME-INDEPENDENT/1", "source": "05:03 JST owner synthetic IME addendum",
            "reviewer": "/root/review26", "host": "Galleria / Windows Codex Local", "scope": "Local-only evidence comparison",
            "started": start, "finished": datetime.now(timezone.utc).isoformat(),
            "rawReceiptAndTraceMatchedRecordedHashes": True, "identityAndTimingMatchedInternally": True,
            "sampleCount": len(rows), "statusCounts": dict(totals), "compositionSegments": composition_results,
            "recordedInputTrust": {"trustedCompositionStartCount": 2, "trustedCompositionEndCount": 0,
                                   "compositionEndCount": 2, "physicalEndAttribution": "UNKNOWN"},
            "cancellation": {"emptyCompositionEndObserved": True, "returnedToPreviouslyCommittedBody": True,
                             "sameBodyReadbackSamples": cancel_matches, "physicalEscapeEventObserved": False},
            "queues": {"activeSamples": active, "pendingSamples": pending, "inProgressTransitionObserved": False,
                       "productSaveCompletionsRecorded": len(original["productSaveCompletions"])},
            "restart": {"sameDedicatedProfileAndOriginReported": True, "databaseAndScreenReadbackMatched": True,
                        "trialBaselineRevision": summary["baselineRevision"],
                        "revisionBeforeRestart": original["lastObservedBeforeClose"]["revision"],
                        "revisionAfterRestart": original["after"]["revision"], "status": "PASS"},
            "expectedBody": {"exactPlannedBodyMatched": False, "onlyAdditionalLineBreakVerified": True,
                             "lineBreakPresentBeforeComposition": True, "faultAttribution": "UNKNOWN", "status": "FAIL"},
            "observation": {"maxReadWindowMs": summary["maxReadWindowMs"], "maxSampleStartGapMs": summary["maxSampleStartGapMs"],
                            "betweenSamplesChanges": "UNKNOWN"}, "status": "PARTIAL"}
    with (REVIEW / "IM-IME-Addendum-Independent.json").open("x", encoding="utf-8") as file:
        file.write(json.dumps(safe, indent=2) + "\n")
    print(json.dumps(safe, indent=2))


if __name__ == "__main__":
    main()
