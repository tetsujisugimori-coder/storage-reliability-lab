"""Compare an explicitly approved preservation projection and portable ZIP."""

import argparse
import base64
from collections import Counter
from datetime import datetime
from hashlib import file_digest, sha256
import json
import os
from pathlib import Path
import re
from urllib.parse import unquote
import zipfile

from audit_zip import audit as audit_zip, BODY_PATH, front_matter, require, validate_collections


ATTACHMENT_LINK = re.compile(r"attachment://([A-Za-z0-9-]+)")
PORTABLE_LIMIT = 512 * 1024 * 1024
HISTORICAL_LIMIT = 128 * 1024 * 1024


def unique(entries):
    out = {}
    for key, value in entries:
        require(key not in out, "DUPLICATE_JSON_FIELD")
        out[key] = value
    return out


def reject_constant(_):
    raise ValueError("NONFINITE_JSON_VALUE")


def parse_json(data):
    return json.loads(data.decode("utf-8-sig"), object_pairs_hook=unique, parse_constant=reject_constant)


def checked_rows(values, id_key="id"):
    rows = {}
    for row in values:
        key = row[id_key]
        require(isinstance(key, str) and key and key not in rows, "INVALID_RECORD_KEY")
        rows[key] = row
    return rows


def historical_rows(groups, name, id_key="id"):
    raw = groups[name]
    require(isinstance(raw, list), "INVALID_HISTORICAL_STORE")
    for row in raw:
        require(set(row) == {"key", "value"} and row["value"][id_key] == row["key"], "INVALID_HISTORICAL_KEY")
    return checked_rows((row["value"] for row in raw), id_key)


def tag_ids(value):
    require(isinstance(value, list) and all(isinstance(tag, str) for tag in value), "INVALID_NOTE_TAGS")
    return set(value)


def body_text(text):
    require(isinstance(text, str), "INVALID_NOTE_TEXT")
    return text.replace("\r\n", "\n").replace("\r", "\n")


def note_fields(row, body):
    title = row.get("title")
    revision = row.get("revision")
    require(isinstance(title, str), "INVALID_NOTE_TITLE")
    require(revision is None or (type(revision) is int and revision >= 0), "INVALID_NOTE_REVISION")
    return {
        "body": body, "title": title, "revision": revision, "trashed": bool(row.get("deletedAt") or row.get("trashed")),
        "collection": row.get("collectionId") or "system-unclassified",
        "tags": tag_ids(row.get("tags", [])), "references": set(ATTACHMENT_LINK.findall(body)),
    }


def load_history(path, expected):
    with path.open("rb") as stream:
        raw = stream.read(HISTORICAL_LIMIT + 1)
    require(len(raw) <= HISTORICAL_LIMIT and sha256(raw).hexdigest() == expected, "HISTORICAL_IDENTITY_MISMATCH")
    archive = parse_json(raw)
    groups = archive["records"]
    notes = {key: note_fields(row, body_text(row["body"])) for key, row in historical_rows(groups, "notes").items()}
    attachments = {}
    for key, row in historical_rows(groups, "attachments").items():
        blob = row["blob"]
        payload = base64.b64decode(blob["data"], validate=True)
        digest = sha256(payload).hexdigest()
        require(len(payload) == blob["size"] == row["size"] and digest == blob["sha256"], "HISTORICAL_ATTACHMENT_INTEGRITY")
        attachments[key] = {"owner": row["memoId"], "sha256": digest}
    draft = archive.get("draft")
    draft_candidate = isinstance(draft, dict) and all(isinstance(draft.get(k), str) for k in ("title", "body"))
    draft_link = (draft.get("id") or draft.get("noteId")) if draft_candidate else None
    bound = draft_candidate and isinstance(draft_link, str) and draft_link in notes
    matches = sum(row["title"] == draft["title"] and row["body"] == body_text(draft["body"])
                  for row in notes.values()) if draft_candidate else 0
    return {
        "identity": {"sha256": expected, "bytes": len(raw), "format": "historical-rescue-projection",
                     "declaredCaptureAt": archive.get("capturedAt") or archive.get("exportedAt")},
        "notes": notes, "attachments": attachments, "collections": historical_rows(groups, "collections"),
        "tags": historical_rows(groups, "tags"),
        "tombstones": set(historical_rows(groups, "note-tombstones", "noteId")),
        "conflictCount": len(historical_rows(groups, "note-conflicts")),
        "draft": {"captured": draft_candidate, "boundByCapturedId": bool(bound), "matchingSavedTextCount": matches},
    }


def load_portable(path, expected):
    with path.open("rb") as stream:
        require(os.fstat(stream.fileno()).st_size <= PORTABLE_LIMIT, "PORTABLE_SIZE_LIMIT")
        require(file_digest(stream, "sha256").hexdigest() == expected, "PORTABLE_IDENTITY_MISMATCH")
        with zipfile.ZipFile(stream) as archive:
            require(sum(row.file_size for row in archive.infolist()) <= PORTABLE_LIMIT, "PORTABLE_EXPANSION_LIMIT")
    audit, _, _, _ = audit_zip(path)
    require(audit["sha256"] == expected, "PORTABLE_AUDIT_IDENTITY_MISMATCH")
    with path.open("rb") as stream:
        with zipfile.ZipFile(stream) as archive:
            names = set(archive.namelist())
            collections = checked_rows(parse_json(archive.read("collections.json")))
            tags = checked_rows(parse_json(archive.read("tags.json")))
            validate_collections(list(collections.values()))
            notes, attachments = {}, {}
            for name in sorted(names):
                if not re.fullmatch(r"notes/[^/]+\.md", name, re.IGNORECASE):
                    continue
                metadata, body = front_matter(archive.read(name))
                key = metadata["memoNexusId"]
                require(key not in notes, "DUPLICATE_PORTABLE_NOTE")
                asset_paths = {}
                for item in metadata.get("attachments") or []:
                    asset_id, filename = item["id"], item["fileName"]
                    require(asset_id not in attachments and filename not in asset_paths, "DUPLICATE_PORTABLE_ATTACHMENT")
                    asset_paths[filename] = asset_id
                    with archive.open("assets/" + filename) as payload:
                        attachments[asset_id] = {"owner": key, "sha256": file_digest(payload, "sha256").hexdigest()}
                require({unquote(match) for match in BODY_PATH.findall(body)} <= set(asset_paths), "PORTABLE_ASSET_LINK_OWNER")
                body = BODY_PATH.sub(lambda m: f"(attachment://{asset_paths[unquote(m[1])]})", body)
                notes[key] = note_fields(metadata, body_text(body))
            manifest = parse_json(archive.read("manifest.json"))
        stream.seek(0)
        require(file_digest(stream, "sha256").hexdigest() == expected, "PORTABLE_CHANGED_DURING_COMPARISON")
    require(len(attachments) == audit["assetsCount"] and len(notes) == audit["notesCount"], "PORTABLE_COUNT_MISMATCH")
    require("deletions.json" not in names, "UNSUPPORTED_PORTABLE_DELETE_LEDGER")
    return {
        "identity": {**audit, "format": "portable-zip", "declaredExportAt": manifest.get("exportedAt")},
        "notes": notes, "attachments": attachments, "collections": collections, "tags": tags,
    }


def relationships(snapshot):
    notes, assets = snapshot["notes"], snapshot["attachments"]
    return {
        "unresolvedNoteCollection": sum(row["collection"] not in snapshot["collections"] and
                                         row["collection"] != "system-unclassified" for row in notes.values()),
        "unresolvedNoteTag": sum(bool(row["tags"] - set(snapshot["tags"])) for row in notes.values()),
        "attachmentOwnerMissing": sum(row["owner"] not in notes for row in assets.values()),
        "notesWithUnresolvedOrWrongOwnerAttachment": sum(
            any(asset not in assets or assets[asset]["owner"] != key for asset in row["references"])
            for key, row in notes.items()),
    }


def classify(before, after, changes, tombstones=()):
    counts = Counter()
    deltas = []
    for key in sorted(before.keys() | after.keys()):
        if key not in before:
            found = ["absentFromHistorical"]
            if key in tombstones:
                found.append("historicalPermanentDeletionConflict")
        elif key not in after:
            found = ["absentFromPortable"]
        else:
            found = changes(before[key], after[key])
        if found:
            counts.update(found)
            deltas.append({"id": key, "change": found})
        else:
            counts["unchanged"] += 1
    return dict(counts), deltas


def note_changes(old, new):
    fields = [key for key in ("body", "title", "collection", "tags", "references") if old[key] != new[key]]
    if old["trashed"] != new["trashed"]:
        fields.append("movedToTrash" if new["trashed"] else "returnedFromTrash")
    if old["revision"] is not None and new["revision"] is not None and old["revision"] != new["revision"]:
        fields.append("recordedRevisionDiffers")
    return fields


def compare(historical, portable):
    notes, note_details = classify(historical["notes"], portable["notes"], note_changes, historical["tombstones"])
    assets, asset_details = classify(historical["attachments"], portable["attachments"],
                                     lambda old, new: [key for key in old if old[key] != new[key]])
    catalog_summaries = {}
    catalog_details = {}
    for name, fields in (("collections", ("name", "parentId", "sortOrder")),
                         ("tags", ("name", "label", "color", "sortOrder", "categoryId"))):
        counts, changes = classify(historical[name], portable[name],
                                    lambda old, new: [key for key in fields if old.get(key) != new.get(key)])
        catalog_summaries[name] = counts
        catalog_details[name] = changes
    same = historical["notes"].keys() & portable["notes"].keys()
    summary = {
        "notes": notes, "attachments": assets, **catalog_summaries,
        "sharedNoteIds": len(same),
        "comparableRevisions": sum(historical["notes"][key]["revision"] is not None and
                                    portable["notes"][key]["revision"] is not None for key in same),
        "historicalDraft": historical["draft"], "portableDraft": "NOT_INCLUDED",
        "historicalPermanentTombstones": len(historical["tombstones"]), "portablePermanentTombstones": "NOT_INCLUDED",
        "historicalConflictRecords": historical["conflictCount"], "portableConflictRecords": "NOT_INCLUDED",
        "historicalRelationships": relationships(historical), "portableRelationships": relationships(portable),
        "recordedContentComparison": "COMPLETE_FOR_COMMON_PORTABLE_FIELDS",
        "latest": "UNKNOWN", "actualRestore": "NOT_TESTED",
    }
    return summary, {"notes": note_details, "attachments": asset_details, **catalog_details}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("historical", type=Path)
    parser.add_argument("portable", type=Path)
    parser.add_argument("--historical-sha256", required=True)
    parser.add_argument("--portable-sha256", required=True)
    parser.add_argument("--private-ledger", type=Path, required=True)
    args = parser.parse_args()
    try:
        historic = load_history(args.historical, args.historical_sha256)
        portable = load_portable(args.portable, args.portable_sha256)
        summary, details = compare(historic, portable)
        with args.historical.open("rb") as replay:
            require(file_digest(replay, "sha256").hexdigest() == args.historical_sha256, "HISTORICAL_CHANGED_DURING_COMPARISON")
        ledger = {"specification": "SRL31-PRIVATE-GENERATION-COMPARISON/1", "observed": datetime.now().astimezone().isoformat(),
                  "historical": historic["identity"], "portable": portable["identity"],
                  "summary": summary, "idDifferences": details}
        data = (json.dumps(ledger, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
        with args.private_ledger.open("xb") as output:
            output.write(data)
            output.flush()
            os.fsync(output.fileno())
        require(args.private_ledger.read_bytes() == data, "LEDGER_READBACK_MISMATCH")
        print(json.dumps({"status": "PASS", "summary": summary, "ledgerReadback": True}))
    except (OSError, ValueError, TypeError, KeyError, zipfile.BadZipFile):
        print(json.dumps({"status": "HOLD", "reason": "IDENTITY_FORMAT_RELATION_OR_STORAGE_CHECK"}))
        raise SystemExit(1) from None


if __name__ == "__main__":
    main()
