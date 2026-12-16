"""Exercise ID matching and source omissions on a synthetic pair."""

import base64
from hashlib import sha256
import json
from pathlib import Path
import sys
from tempfile import mkdtemp
from zipfile import ZipFile

from compare_generations import compare, load_history, load_portable


def raw(values):
    return json.dumps(values, ensure_ascii=False).encode("utf-8")


def note(key, title, body, trashed=False):
    return {"id": key, "title": title, "body": body, "deletedAt": "2026-12-01" if trashed else None,
            "tags": ["t"], "collectionId": "c"}


def markdown(row, attachments):
    header = {**{k: v for k, v in row.items() if k not in {"id", "body"}}, "memoNexusId": row["id"], "attachments": attachments}
    return "---\n" + "".join(f"{key}: {raw(value).decode()}\n" for key, value in header.items()) + "---\n\n" + row["body"]


def main(destination):
    folder = Path(mkdtemp(prefix="srl31-comparison-", dir=destination))
    historical = folder / "before.json"
    portable = folder / "after.zip"
    old_attachment = b"synthetic image"
    folders = [{"id": "c", "name": "Catalog", "parentId": None, "sortOrder": 0}]
    tags = [{"id": "t", "name": "tag", "color": "green"}]
    old_records = {
        "notes": [dict(note("shared-a", "title", "[asset](attachment://a)"), revision=4),
                  note("shared-b", "before", "old body", True),
                  note("only-old", "gone", "unknown disposition")],
        "collections": folders, "tags": tags,
        "attachments": [{"id": "a", "memoId": "shared-a", "size": len(old_attachment),
                         "blob": {"size": len(old_attachment), "data": base64.b64encode(old_attachment).decode(),
                                  "sha256": sha256(old_attachment).hexdigest()}}],
        "note-tombstones": [{"noteId": "returned-id"}], "note-conflicts": [],
    }
    rows = {name: [{"key": value.get("id") or value.get("noteId"), "value": value} for value in values]
            for name, values in old_records.items()}
    historical.write_bytes(raw({"records": rows, "draft": {"title": "draft", "body": "never exported"}}))
    new = [note("shared-a", "title", "[asset](../assets/a.png)", True),
           note("shared-b", "after", "new body"), note("returned-id", "new to zip", "conflict")]
    with ZipFile(portable, "x") as z:
        z.writestr("manifest.json", raw({"format": "memo-nexus-backup", "version": 6, "notesCount": 3,
                                        "assetsCount": 1, "collectionsCount": 1, "tagsCount": 1}))
        z.writestr("collections.json", raw([{**folders[0], "name": "renamed"}]))
        z.writestr("tags.json", raw(tags))
        z.writestr("assets/a.png", b"changed synthetic bits")
        for row in new:
            z.writestr("notes/" + row["id"] + ".md", markdown(row,
                       [{"id": "a", "fileName": "a.png"}] if row["id"] == "shared-a" else []))
    previous, current = (sha256(path.read_bytes()).hexdigest() for path in (historical, portable))
    before, after = load_history(historical, previous), load_portable(portable, current)
    counts, ids = compare(before, after)
    assert counts["notes"] == {"absentFromPortable": 1, "absentFromHistorical": 1, "historicalPermanentDeletionConflict": 1,
                               "movedToTrash": 1, "body": 1, "title": 1, "returnedFromTrash": 1}
    assert counts["attachments"]["sha256"] == 1
    assert counts["collections"]["name"] == 1
    assert counts["comparableRevisions"] == 0
    assert counts["historicalDraft"] == {"captured": True, "boundByCapturedId": False, "matchingSavedTextCount": 0}
    assert counts["portableDraft"] == "NOT_INCLUDED"
    assert counts["latest"] == "UNKNOWN"
    assert ids["notes"][0]["id"] == "only-old"
    try:
        load_history(historical, current)
    except ValueError as error:
        assert str(error) == "HISTORICAL_IDENTITY_MISMATCH"
    else:
        raise AssertionError("identity mismatch accepted")
    print(json.dumps({"test": "synthetic KE comparison", "status": "PASS", "checks": 9, "scope": "synthetic only"}))


if __name__ == "__main__":
    main(Path(sys.argv[1]))
