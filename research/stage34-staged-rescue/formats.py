"""Read the synthetic standard ZIP, Memo bundle, and sampled-copy fixtures."""

import base64
from hashlib import sha256
from io import BytesIO
import json
from pathlib import PurePosixPath
import re
from urllib.parse import unquote
from zipfile import ZipFile


MAX = 64 * 1024 * 1024
STORES = ("notes", "collections", "tags", "attachments", "note-tombstones", "note-conflicts", "drafts")
CAPTURE_MARK = "SRL34-synthetic-capture"
ASSET_LINK = re.compile(r"\(\.\./assets/([^)\r\n]+)\)")
COVERAGE = {"stores", "soleClient", "draftsStable", "settingsStable", "externalSettled",
            "ownerQuiescent", "draftAssetsComplete"}


def digest(data):
    return sha256(data).hexdigest()


def encoded(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode("utf-8")


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def json_bytes(data):
    def unique(pairs):
        result = {}
        for key, value in pairs:
            require(key not in result, "JSONに重複キーがあります")
            result[key] = value
        return result
    return json.loads(data.decode("utf-8"), object_pairs_hook=unique)


def regular_path(name):
    path = PurePosixPath(name)
    return bool(name) and "\\" not in name and ":" not in name and not path.is_absolute() and all(
        part not in {"", ".", ".."} for part in name.split("/")
    )


def mnback_parts(data):
    require(data[:8] == b"MNBACK01" and 76 <= len(data) <= MAX, "MNBACK01の境界が不正です")
    size = int.from_bytes(data[8:12], "little")
    start = 76 + size
    require(0 < size <= 4 * 1024 * 1024 and start <= len(data), "目録の長さが不正です")
    header = data[76:start]
    require(data[12:76] == digest(header).encode("ascii"), "目録のSHA-256が一致しません")
    meta = json_bytes(header)
    require(meta.get("format") == "memo-nexus-state" and meta.get("version") == 1
            and meta.get("schema") == 8 and meta.get("appVersion") == "0.5.0",
            "未対応のMemo-Nexusバックアップです")
    require(isinstance(meta.get("inventory"), list) and len(meta["inventory"]) <= 20008,
            "目録の形式が不正です")
    parts, damaged = {}, []
    for entry in meta["inventory"]:
        name, length = entry["name"], entry["size"]
        require(regular_path(name) and name not in parts and name not in damaged
                and type(length) is int and 0 <= length <= MAX, "収録境界が不正です")
        end = start + length
        chunk = data[start:end]
        if end <= len(data) and digest(chunk) == entry["sha256"]:
            parts[name] = chunk
        else:
            damaged.append(name)
        start = end
    require(start >= len(data), "目録外のデータがあります")
    return meta, parts, damaged


def tombstone_ids(rows):
    if rows is None:
        return None
    require(isinstance(rows, list), "削除履歴が不正です")
    ids = [entry.get("noteId") for entry in rows]
    require(all(isinstance(i, str) and i for i in ids) and len(set(ids)) == len(ids),
            "削除履歴のIDが不正です")
    return set(ids)


def asset(fields, content):
    return {"id": fields["id"], "owner": fields["memoId"], "name": fields["fileName"],
            "mime": fields.get("mimeType"), "data": content}


def complete_input(data, meta, parts, damaged, receipt_bytes, anchor):
    if not meta.get("generation"):
        return "保存世代が不明"
    if "note-tombstones.json" not in parts:
        return "削除履歴が不明"
    if damaged or any(f"{name}.json" not in parts for name in (*STORES, "settings")):
        return "必須ペイロードの欠落または不一致"
    coverage = meta.get("coverage")
    if not isinstance(coverage, dict) or set(coverage) != COVERAGE or not all(x is True for x in coverage.values()):
        return "収録範囲が完全と確認できない"
    if not receipt_bytes or not anchor:
        return "独立確定票または独立照合情報がない"
    receipt = json_bytes(receipt_bytes)
    if (receipt.get("recordVersion") != 1 or receipt.get("status") != "committed"
            or receipt.get("sequence") != 1 or receipt.get("parentReceiptSha256") is not None
            or anchor.get("minimum") != 1
            or digest(receipt_bytes) != anchor.get("expectedHash")
            or receipt.get("archiveBytes") != len(data) or receipt.get("archiveSha256") != digest(data)):
        return "確定票・別保管SHA・世代または本体が一致しない（この対照は第1世代）"
    inventory = meta["inventory"]
    expected = {key: meta[key] for key in ("generation", "version", "schema", "appVersion", "counts", "inventory")}
    expected.update(inventorySha256=digest(encoded(inventory)),
                    tombstonesSha256=digest(encoded(json_bytes(parts["note-tombstones.json"]))), coverage="complete")
    if receipt.get("bundle") != expected:
        return "確定票の目録や削除履歴が一致しない"
    return None


def from_mnbackup(data, receipt=None, anchor=None):
    meta, parts, damaged = mnback_parts(data)
    notes = json_bytes(parts["notes.json"]) if "notes.json" in parts else []
    tombstones = json_bytes(parts["note-tombstones.json"]) if "note-tombstones.json" in parts else None
    attachment_rows = json_bytes(parts["attachments.json"]) if "attachments.json" in parts else []
    items = [asset(entry["fields"], parts.get("assets/" + str(i))) for i, entry in enumerate(attachment_rows)]
    collected_conflicts = json_bytes(parts["note-conflicts.json"]) if "note-conflicts.json" in parts else []
    return {"format": "MNBACK01", "generation": meta.get("generation"), "sha256": digest(data),
            "notes": notes, "assets": items, "tombstones": tombstone_ids(tombstones), "conflicts": collected_conflicts,
            "defects": damaged, "restore_block": complete_input(data, meta, parts, damaged, receipt, anchor)}


def front_matter(data):
    opening, _, tail = data.decode("utf-8").partition("\n")
    head, boundary, body = tail.partition("\n---\n")
    require(opening == "---" and boundary, "標準ZIPの原稿メタデータが不正です")
    fields = {}
    for line in head.splitlines():
        key, split, value = line.partition(":")
        require(bool(split) and key not in fields, "標準ZIPの項目が不正です")
        fields[key] = json.loads(value)
    return fields, body


def from_standard(data):
    with ZipFile(BytesIO(data)) as zip_file:
        entries = zip_file.infolist()
        names = {entry.filename for entry in entries}
        require(len(names) == len(entries) <= 20008 and sum(e.file_size for e in entries) <= MAX
                and all(regular_path(e.filename) and not e.flag_bits & 1 for e in entries),
                "ZIP目録が不正です")
        manifest = json_bytes(zip_file.read("manifest.json"))
        require(manifest.get("format") == "memo-nexus-backup" and manifest.get("lab") == "SRL34-synthetic",
                "採用している合成標準ZIPの形式が不正です")
        notes, assets, defects = [], [], []
        for name in sorted(names):
            if not re.fullmatch(r"notes/[^/]+\.md", name):
                continue
            meta, body = front_matter(zip_file.read(name))
            owner = meta.pop("memoNexusId")
            files = {}
            for entry in meta.pop("attachments", []):
                location = "assets/" + entry["fileName"]
                files[entry["fileName"]] = entry["id"]
                content = zip_file.read(location) if location in names else None
                if content is None:
                    defects.append(location)
                assets.append(asset({**entry, "memoId": owner}, content))
            body = ASSET_LINK.sub(lambda m: f"(attachment://{files.get(unquote(m[1]), 'unknown-attachment')})", body)
            notes.append({**meta, "id": owner, "body": body})
    return {"format": "標準ZIP（合成）", "generation": None, "sha256": digest(data),
            "notes": notes, "assets": assets, "tombstones": None, "conflicts": [], "defects": defects,
            "restore_block": "標準ZIPの独立確定票・世代・削除履歴が不明"}


def from_capture(data):
    sampled = json_bytes(data)
    require(sampled.get("format") == CAPTURE_MARK, "合成採取複製の形式が不正です")
    items = [asset(row, base64.b64decode(row["data"], validate=True) if row.get("data") is not None else None)
             for row in sampled["attachments"]]
    return {"format": "採取複製（合成）", "generation": sampled.get("generation"), "sha256": digest(data),
            "notes": sampled["notes"], "assets": items, "tombstones": tombstone_ids(sampled.get("note-tombstones")),
            "conflicts": sampled.get("note-conflicts", []), "defects": [],
            "restore_block": "採取複製に独立確定票がない"}
