"""Build the synthetic contrasts from Stage 33's fixed Memo-Nexus fixture."""

import base64
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile

from formats import CAPTURE_MARK, digest, encoded, json_bytes, mnback_parts


FIXED = Path(__file__).with_name("fixtures")
FIXTURE_ANCHOR = {"expectedHash": "a90d4dfdd69afe738897c735a13f1795420b3aced33da69b9d104c86694c6fc6",
                  "minimum": 1}
CASES = {
    "complete": ("完全入力", ["full.mnbackup"]),
    "no-history": ("削除履歴なし", ["no-history.mnbackup"]),
    "no-generation": ("保存世代なし", ["no-generation.mnbackup"]),
    "no-receipt": ("独立確定票なし", ["full.mnbackup"]),
    "missing-attachment": ("添付欠損", ["missing.mnbackup"]),
    "standard-zip": ("旧標準ZIP", ["standard.zip"]),
    "conflict": ("採取複製2候補の競合", ["capture-a.json", "capture-b.json"]),
}


def replace_bundle(meta, parts):
    header = dict(meta)
    header.update(inventory=[{"name": name, "size": len(raw), "sha256": digest(raw)} for name, raw in parts.items()])
    payload = encoded(header)
    return b"MNBACK01" + len(payload).to_bytes(4, "little") + digest(payload).encode() + payload + b"".join(parts.values())


def standard():
    notes = [
        ({"memoNexusId": "zip-1", "title": "現場メモ", "attachments": [
            {"id": "zip-photo", "fileName": "sample.txt", "mimeType": "text/plain"}]},
         "記録を確認する。\n\n[採取記録](../assets/sample.txt)"),
        ({"memoNexusId": "bb-deleted", "title": "旧世代に残る削除済み原稿"}, "表示専用。救済不可。"),
    ]
    raw = BytesIO()
    with ZipFile(raw, "w") as archive:
        archive.writestr("manifest.json", encoded({"format": "memo-nexus-backup", "version": 6, "lab": "SRL34-synthetic"}))
        archive.writestr("assets/sample.txt", "合成添付\n".encode("utf-8"))
        for index, (metadata, body) in enumerate(notes):
            front = "\n".join(f"{key}: {encoded(value).decode('utf-8')}" for key, value in metadata.items())
            archive.writestr(f"notes/{index}.md", f"---\n{front}\n---\n{body}")
    return raw.getvalue()


def capture(device):
    content = f"端末{device}の合成添付".encode("utf-8")
    return encoded({
        "format": CAPTURE_MARK, "notes": [{"id": "same-note", "title": "共同編集メモ",
        "body": f"端末{device}でオフライン編集。 [添付](attachment://shared-asset)", "revision": 4}],
        "attachments": [{"id": "shared-asset", "memoId": "same-note", "fileName": f"{device}.txt",
                         "mimeType": "text/plain", "data": base64.b64encode(content).decode("ascii")}],
    })


def create_workspace(root):
    root.mkdir(exist_ok=False)
    originals = root / "originals"
    originals.mkdir()
    data = (FIXED / "source.mnbackup").read_bytes()
    receipt = (FIXED / "synthetic-commit.json").read_bytes()
    # The lab's generation/SHA anchor is independently pinned in its code.
    assert digest(receipt) == FIXTURE_ANCHOR["expectedHash"]
    meta, parts, damaged = mnback_parts(data)
    assert not damaged
    files = {
        "full.mnbackup": data,
        "full-receipt.json": receipt,
        "fixed-anchor.json": encoded(FIXTURE_ANCHOR),
        "no-history.mnbackup": replace_bundle(meta, {key: raw for key, raw in parts.items() if key != "note-tombstones.json"}),
        "no-generation.mnbackup": replace_bundle({key: value for key, value in meta.items() if key != "generation"}, parts),
        "missing.mnbackup": replace_bundle(meta, {key: raw for key, raw in parts.items() if key != "assets/0"}),
        "standard.zip": standard(),
        "capture-a.json": capture("A"),
        "capture-b.json": capture("B"),
    }
    for name, value in files.items():
        (originals / name).write_bytes(value)
    (root / "canonical-sentinel.json").write_bytes(encoded({
        "scope": "SRL34 synthetic test canonical", "note-tombstones": ["bb-deleted"],
        "notes": [{"id": "same-note", "body": "合成正本は固定"}],
    }))
    (root / "workspace.json").write_bytes(encoded({
        "scope": "SRL34 synthetic only",
        "inventory": {name: digest(raw) for name, raw in files.items()},
        "canonical": digest((root / "canonical-sentinel.json").read_bytes()),
    }))
