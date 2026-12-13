"""Synthetic fixture for same-revision differences and non-inferred deletion."""
import base64
import hashlib
import importlib.util
from pathlib import Path


spec = importlib.util.spec_from_file_location("snapshot_comparison", Path(__file__).with_name("compare-snapshots.py"))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


def row(key, **values):
    return {"key": key, "value": {"id": key, **values}}


def attachment(data):
    return row("asset", memoId="changed", size=len(data), blob={
        "size": len(data), "data": base64.b64encode(data).decode(), "sha256": hashlib.sha256(data).hexdigest()
    })


old = {"records": {
    "notes": [row("changed", title="same", body="first", revision=4, deletedAt=None),
              row("missing", body="missing", revision=3, deletedAt=None),
              row("tombstoned", body="gone", revision=3, deletedAt=None),
              row("restored", body="restore", revision=3, deletedAt=10)],
    "attachments": [attachment(b"aaa")], "note-tombstones": [],
}}
new = {"records": {
    "notes": [row("changed", title="same", body="other", revision=4, deletedAt=None),
              row("restored", body="restore", revision=2, deletedAt=None),
              row("new", body="first", revision=0, deletedAt=None)],
    "attachments": [attachment(b"bbb")],
    "note-tombstones": [{"key": "tombstoned", "value": {"noteId": "tombstoned"}}],
}, "draft": {"title": "unbound"}}
report = module.compare(old, new)
assert report["notes"]["equalRevisionDifferentContent"] == 1
assert report["notes"]["revisionDecreased"] == 1
assert report["notes"]["absentWithoutProvenDeletion"] == 1
assert report["notes"]["absentWithTombstone"] == 1
assert report["notes"]["restoredDeletionMarker"] == 1
assert report["attachments"]["byteContentChanged"] == 1
assert report["editorCandidatePresentInSecond"] is True
assert report["independentLatestness"] == "UNKNOWN"
print("SRL23-FT-DIFF/1 synthetic comparison: 8/8 PASS")
