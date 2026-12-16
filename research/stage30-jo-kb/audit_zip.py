"""Inspect Memo-Nexus portable ZIPs without extraction or source writes."""

import argparse
from hashlib import file_digest, sha256
import json
from pathlib import Path, PurePosixPath
import re
from urllib.parse import unquote
import zipfile

METADATA = {"manifest.json", "collections.json", "tags.json", "settings.json", "deletions.json"}
BODY_PATH = re.compile(r"\(\.\./assets/([^)\r\n]+)\)")
VALID_ID = re.compile(r"[A-Za-z0-9-]+")


def require(condition, message):
    if not condition:
        raise ValueError(message)


def require_list(value, message):
    require(isinstance(value, list), message)
    return value


def front_matter(contents):
    text = contents.decode("utf-8").replace("\r\n", "\n").replace("\r", "\n")
    require(text.startswith("---\n"), "Note has no Memo-Nexus header")
    header, delimiter, body = text[4:].partition("\n---\n")
    require(delimiter, "Note header is unterminated")
    result = {}
    for line in header.splitlines():
        key, split, value = line.partition(":")
        require(split and key not in result, "Note header key is invalid or duplicated")
        try:
            result[key] = json.loads(value)
        except json.JSONDecodeError:
            result[key] = value.strip().strip("'")
    return result, body.removeprefix("\n")


def unique_ids(rows, message):
    ids = {row.get("id") for row in rows}
    require(len(ids) == len(rows) and all(isinstance(i, str) and i for i in ids), message)
    return ids


def fingerprint(value):
    return sha256(json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()


def validate_collections(rows):
    parents = {row["id"]: row.get("parentId") for row in rows}
    validated = set()
    for identifier in parents:
        chain = set()
        current = identifier
        while current is not None and current not in validated:
            require(current in parents and current not in chain, "Unresolved or cyclic collection ancestry")
            chain.add(current)
            current = parents[current]
        validated.update(chain)


def audit(path):
    with path.open("rb") as source:
        archive_sha = file_digest(source, "sha256").hexdigest()
        size = source.tell()
        with zipfile.ZipFile(source) as archive:
            entries = archive.infolist()
            names = [info.filename for info in entries]
            require(len(set(names)) == len(entries), "Duplicate ZIP entry")
            for info in entries:
                entry = PurePosixPath(info.filename)
                require(not entry.is_absolute() and "\\" not in info.filename and
                        not any(part in {".", "..", ""} for part in info.filename.split("/")) and
                        not (info.flag_bits & 1), "Unsafe or encrypted ZIP entry")
            require("manifest.json" in names, "Memo-Nexus manifest was not found")
            manifest = json.loads(archive.read("manifest.json"))
            version = manifest.get("version")
            require(manifest.get("format") == "memo-nexus-backup" and type(version) is int and 1 <= version <= 6,
                    "Unsupported Memo-Nexus backup format")
            coverage = manifest.get("coverage") or {}
            inventory = manifest.get("inventory")
            strict = manifest.get("attachmentIdentity") == 1 and coverage.get("inventory") == "sha256"
            if coverage.get("inventory") == "sha256" or inventory is not None:
                rows = require_list(inventory, "SHA-256 inventory missing or invalid")
                inventory = {item["name"]: item for item in rows}
                require(len(inventory) == len(rows) and set(inventory) == set(names) - {"manifest.json"},
                        "ZIP SHA-256 inventory entry set does not match")
            for info in entries:
                with archive.open(info) as entry:
                    digest = file_digest(entry, "sha256").hexdigest()
                if inventory is not None and info.filename != "manifest.json":
                    expected = inventory[info.filename]
                    require(expected["size"] == info.file_size and digest == expected["sha256"],
                            "ZIP member byte count or SHA-256 did not match")

            collections = require_list(json.loads(archive.read("collections.json")), "Invalid collection table") if "collections.json" in names else []
            tags = require_list(json.loads(archive.read("tags.json")), "Invalid tag table") if "tags.json" in names else []
            collection_ids = unique_ids(collections, "Invalid or duplicate collection ID")
            tag_ids = unique_ids(tags, "Invalid or duplicate tag ID")
            note_names = [name for name in names if re.fullmatch(r"notes/[^/]+\.md", name, re.IGNORECASE)]
            assets = {name.removeprefix("assets/") for name in names if re.fullmatch(r"assets/[^/]+", name)}
            if strict:
                require(set(names) <= METADATA | set(note_names) | {f"assets/{asset}" for asset in assets},
                        "Unsupported member in current-format ZIP")
                require("collections.json" in names and "tags.json" in names, "Management data omitted")
                validate_collections(collections)
            counts = {"notesCount": len(note_names), "assetsCount": len(assets),
                      "collectionsCount": len(collections), "tagsCount": len(tags)}
            require(all(manifest.get(key, count if not strict else None) == count for key, count in counts.items()),
                    "ZIP and manifest counts did not match")
            notes, all_assets = {}, {}
            missing_references = 0
            for name in note_names:
                meta, body = front_matter(archive.read(name))
                note_id = meta.get("memoNexusId")
                require(isinstance(note_id, str) and note_id and note_id not in notes,
                        "Note ID is missing or duplicated")
                revision = meta.get("revision")
                require(revision is None or type(revision) is int and revision >= 0, "Invalid note revision")
                declared = meta.get("attachments")
                if strict:
                    require(meta.get("collectionId") in collection_ids or meta.get("collectionId") is None,
                            "Unresolved collection reference")
                    require(set(meta.get("tags") or []) <= tag_ids, "Unresolved tag reference")
                    require_list(declared, "Missing attachment declarations")
                owned = set()
                for entry in declared if isinstance(declared, list) else []:
                    asset_id, filename = entry.get("id"), entry.get("fileName")
                    require(isinstance(asset_id, str) and VALID_ID.fullmatch(asset_id) and
                            isinstance(filename, str) and filename in assets,
                            "Invalid attachment identity or missing bytes")
                    require(asset_id not in all_assets and filename not in owned, "Attachment is claimed more than once")
                    owned.add(filename)
                    content_hash = (inventory or {}).get(f"assets/{filename}", {}).get("sha256")
                    if content_hash is None:
                        with archive.open(f"assets/{filename}") as member:
                            content_hash = file_digest(member, "sha256").hexdigest()
                    all_assets[asset_id] = (note_id, content_hash, fingerprint(entry), filename)
                refs = {unquote(raw) for raw in BODY_PATH.findall(body)}
                missing_references += len(refs - (owned if strict else assets))
                normalized = BODY_PATH.sub(lambda m: "(" + unquote(m[1]) + ")", body)
                notes[note_id] = (
                    sha256(normalized.encode()).hexdigest(), revision, bool(meta.get("deletedAt") or meta.get("trashed")),
                    fingerprint({key: meta.get(key) for key in (
                        "title", "collectionId", "tags", "updatedAt", "bodyUpdatedAt", "deletedAt", "fontSettings")}),
                )
            require(not missing_references, "Note links reference missing attachment bytes")
            if strict:
                require({value[-1] for value in all_assets.values()} == assets and len(all_assets) == len(assets),
                        "Attachment has no unique owner")
            settings = json.loads(archive.read("settings.json")) if "settings.json" in names else None
            if settings is not None:
                require(isinstance(settings, dict) and set(settings) == {"version", "theme"} and
                        settings["version"] == 1 and settings["theme"] in {"light", "dark"},
                        "Unexpected portable settings schema")
            status = "PASS" if strict and inventory is not None else "PARTIAL"
            result = {"integrity": status, "formatVersion": version, "bytes": size, "sha256": archive_sha,
                      "crcChecked": len(entries), "inventoryVerified": len(inventory) if inventory is not None else None,
                      **counts, "notesWithRevision": sum(row[1] is not None for row in notes.values()),
                      "trashedNotes": sum(row[2] for row in notes.values()), "attachmentOwnerIds": len(all_assets),
                      "themeSettingPresent": settings is not None,
                      "deletionFilePresent": "deletions.json" in names,
                      "latest": "UNKNOWN", "recoverable": "NOT_TESTED"}
        source.seek(0)
        require(file_digest(source, "sha256").hexdigest() == archive_sha, "Source changed during inspection")
    return result, notes, {key: value[:3] for key, value in all_assets.items()}, {
        "collections": {row["id"]: fingerprint(row) for row in collections},
        "tags": {row["id"]: fingerprint(row) for row in tags},
    }


def compare(before, after):
    left, right = set(before), set(after)
    return {"added": len(right - left), "changed": sum(before[key] != after[key] for key in left & right),
            "missingFromCandidate": len(left - right),
            "unchanged": sum(before[key] == after[key] for key in left & right)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("candidate", type=Path)
    parser.add_argument("--previous", type=Path)
    args = parser.parse_args()
    try:
        result, notes, assets, catalogs = audit(args.candidate)
        if args.previous:
            _, previous_notes, previous_assets, previous_catalogs = audit(args.previous)
            result["comparison"] = {"notes": compare(previous_notes, notes), "attachments": compare(previous_assets, assets),
                                    **{key: compare(previous_catalogs[key], value) for key, value in catalogs.items()},
                                    "sameIdChangedRecordsNeedReconciliation": True}
        print(json.dumps(result, indent=2))
    except (OSError, ValueError, RuntimeError, KeyError, TypeError, AttributeError, zipfile.BadZipFile) as error:
        message = str(error) if type(error) is ValueError else type(error).__name__
        print(json.dumps({"integrity": "FAIL", "failure": message}))
        raise SystemExit(1) from None


if __name__ == "__main__":
    main()
