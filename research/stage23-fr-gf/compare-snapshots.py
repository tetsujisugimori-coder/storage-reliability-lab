"""Read two local snapshot JSON files and write aggregate, content-free findings."""
import argparse
import base64
from collections import Counter
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path


LIMIT = 128 * 1024 * 1024
NOTE_CONTENT_FIELDS = ("title", "body", "tags", "collectionId")


def unique_pairs(pairs):
    obj = {}
    for key, value in pairs:
        if key in obj:
            raise ValueError("duplicate JSON key")
        obj[key] = value
    return obj


def reject_number(_):
    raise ValueError("invalid JSON number")


def load(path):
    if not path.is_file() or path.stat().st_size > LIMIT:
        raise ValueError("archive unavailable or too large")
    data = json.loads(path.read_bytes().decode("utf-8-sig"), object_pairs_hook=unique_pairs,
                      parse_constant=reject_number)
    if data.get("version") != 1 or data.get("source", {}).get("database") != "memo-nexus":
        raise ValueError("unsupported snapshot format")
    return data


def keyed(data, store_name, id_field):
    rows = data["records"][store_name]
    if not isinstance(rows, list):
        raise ValueError("invalid store")
    result = {}
    for row in rows:
        key, record = row["key"], row["value"]
        if not isinstance(key, str) or not key or key in result or record.get(id_field) != key:
            raise ValueError("invalid or duplicate ID")
        result[key] = record
    return result


def byte_hash(attachment):
    blob = attachment["blob"]
    data = base64.b64decode(blob["data"], validate=True)
    digest = hashlib.sha256(data).hexdigest()
    if len(data) != attachment["size"] or len(data) != blob["size"] or digest != blob["sha256"]:
        raise ValueError("attachment failed verification")
    return digest


def summarize_notes(before, after):
    findings = Counter()
    for key in before.keys() - after.keys():
        findings["absentWithoutProvenDeletion"] += 1
    findings["addedId"] = len(after.keys() - before.keys())
    for key in before.keys() & after.keys():
        old, new = before[key], after[key]
        if "deletedAt" not in old or "deletedAt" not in new:
            findings["deletionMarkerUnknown"] += 1
        elif old["deletedAt"] is None and new["deletedAt"] is not None:
            findings["markedDeleted"] += 1
        elif old["deletedAt"] is not None and new["deletedAt"] is None:
            findings["restoredDeletionMarker"] += 1
        changed = any(old.get(field) != new.get(field) for field in NOTE_CONTENT_FIELDS)
        findings["contentChanged"] += int(changed)
        old_rev, new_rev = old.get("revision"), new.get("revision")
        if type(old_rev) is not int or type(new_rev) is not int:
            findings["revisionUnknown"] += 1
        elif old_rev > new_rev:
            findings["revisionDecreased"] += 1
        elif old_rev == new_rev and changed:
            findings["equalRevisionDifferentContent"] += 1
        elif old_rev < new_rev:
            findings["revisionAdvanced"] += 1
    return dict(findings)


def summarize_attachments(before, after):
    old_hashes = {key: byte_hash(record) for key, record in before.items()}
    new_hashes = {key: byte_hash(record) for key, record in after.items()}
    shared = before.keys() & after.keys()
    return {
        "addedId": len(after.keys() - before.keys()),
        "missingId": len(before.keys() - after.keys()),
        "byteContentChanged": sum(old_hashes[key] != new_hashes[key] for key in shared),
        "parentChanged": sum(before[key].get("memoId") != after[key].get("memoId") for key in shared),
    }


def compare(before, after):
    old = keyed(before, "notes", "id")
    new = keyed(after, "notes", "id")
    prior_tombstones = keyed(before, "note-tombstones", "noteId")
    next_tombstones = keyed(after, "note-tombstones", "noteId")
    notes = summarize_notes(old, new)
    disappeared = old.keys() - new.keys()
    known_tombstones = disappeared & next_tombstones.keys()
    notes["absentWithTombstone"] = len(known_tombstones)
    notes["absentWithoutProvenDeletion"] = len(disappeared - known_tombstones)
    before_files = keyed(before, "attachments", "id")
    after_files = keyed(after, "attachments", "id")
    files = summarize_attachments(before_files, after_files)
    files["orphanInSecondSnapshot"] = sum(item.get("memoId") not in new for item in after_files.values())
    return {
        "notes": notes, "attachments": files,
        "tombstonesAdded": len(next_tombstones.keys() - prior_tombstones.keys()),
        "tombstonesMissing": len(prior_tombstones.keys() - next_tombstones.keys()),
        "tombstoneMetadataChanged": sum(prior_tombstones[key] != next_tombstones[key]
                                        for key in prior_tombstones.keys() & next_tombstones.keys()),
        "editorCandidatePresentInSecond": after.get("draft") is not None,
        "editorCandidateChanged": before.get("draft") != after.get("draft"),
        "independentLatestness": "UNKNOWN",
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("before", type=Path)
    parser.add_argument("after", type=Path)
    parser.add_argument("new_receipt", type=Path)
    args = parser.parse_args()
    try:
        result = compare(load(args.before), load(args.after))
        with args.new_receipt.open("x", encoding="utf-8") as out:
            json.dump({"specification": "SRL23-FT-DIFF/1", "time": datetime.now(timezone.utc).isoformat(),
                       **result}, out, indent=2)
            out.write("\n")
        print("SRL23-FT comparison receipt written.")
    except (OSError, ValueError, TypeError, AttributeError, KeyError):
        print("SRL23-FT held. Verify the snapshot format and destination.")
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
