"""Read-only inputs and atomic outputs for the Stage 34 synthetic workshop."""

from contextlib import closing
import base64
import os
from pathlib import Path
import re
import sqlite3
import uuid

from fixtures import CASES, FIXTURE_ANCHOR
from formats import digest, encoded, from_capture, from_mnbackup, from_standard, json_bytes, require


REFERENCES = re.compile(r"attachment://([A-Za-z0-9-]+)")


class Workshop:
    def __init__(self, directory):
        self.root = Path(directory).resolve(strict=True)
        self.output = self.root / "rescue.sqlite"
        self.workspace = json_bytes((self.root / "workspace.json").read_bytes())
        require(self.workspace.get("scope") == "SRL34 synthetic only", "合成作業領域を指定してください")
        self.check_canonical()

    def original(self, name):
        target = self.root / "originals" / name
        require(not target.is_symlink() and target.resolve().parent == (self.root / "originals").resolve(),
                "隔離元のパスが不正です")
        raw = target.read_bytes()
        require(digest(raw) == self.workspace["inventory"][name], "隔離元の原物が変化しました")
        return raw

    def check_canonical(self):
        raw = (self.root / "canonical-sentinel.json").read_bytes()
        require(digest(raw) == self.workspace["canonical"], "試験正本が変化しました")
        return json_bytes(raw)

    def inspect(self, case):
        require(case in CASES, "試験ケースがありません")
        name, filenames = CASES[case]
        snapshots = []
        for filename in filenames:
            raw = self.original(filename)
            if filename.endswith(".mnbackup"):
                receipt = self.original("full-receipt.json") if case == "complete" else None
                anchor = json_bytes(self.original("fixed-anchor.json")) if receipt else None
                require(anchor is None or anchor == FIXTURE_ANCHOR, "合成対照の独立照合値が変化しました")
                entry = from_mnbackup(raw, receipt, anchor)
            elif filename.endswith(".zip"):
                entry = from_standard(raw)
            else:
                entry = from_capture(raw)
            snapshots.append(entry)
        candidates = self.candidates(snapshots)
        eligible = sum(not item["reasons"] for item in candidates)
        blockers = sorted({source["restore_block"] for source in snapshots if source["restore_block"]})
        return {"case": case, "name": name, "sources": [self.source_view(s) for s in snapshots],
                "candidates": candidates, "eligible": eligible, "ineligible": len(candidates) - eligible,
                "restoration": {"eligible": not blockers, "reasons": blockers}}

    @staticmethod
    def source_view(source):
        return {"format": source["format"], "preserved": True, "generation": source["generation"],
                "history": None if source["tombstones"] is None else len(source["tombstones"]),
                "defects": len(source["defects"])}

    def candidates(self, sources):
        tombstones = set(self.check_canonical()["note-tombstones"])
        for source in sources:
            tombstones.update(source["tombstones"] or ())
        result = []
        groups = {}
        for source in sources:
            for row in source["notes"]:
                identifier = row["id"]
                if not isinstance(row.get("title"), str) or not isinstance(row.get("body"), str):
                    continue
                assets = {a["id"]: a for a in source["assets"] if a["owner"] == identifier}
                required = sorted(set(REFERENCES.findall(row["body"])) | assets.keys())
                missing = [a for a in required if a not in assets or assets[a]["data"] is None]
                reasons = ["削除済みの記録がある"] if identifier in tombstones or row.get("deletedAt") else []
                if missing:
                    reasons.append(f"添付が {len(missing)} 件欠損または所有先不一致")
                conflicts = [entry for entry in source["conflicts"] if entry.get("noteId") == identifier]
                candidate = {
                    "key": digest(encoded([source["sha256"], len(result), identifier])),
                    "title": row["title"], "body": row["body"], "revision": row.get("revision"),
                    "origin": {"id": identifier, "format": source["format"], "sha256": source["sha256"],
                               "generation": source["generation"]},
                    "history": "UNKNOWN" if source["tombstones"] is None else "収録範囲を照合",
                    "missing": missing, "reasons": reasons, "conflictRecords": conflicts,
                    "attachments": [assets[a] for a in required if a in assets and assets[a]["data"] is not None],
                }
                groups.setdefault(identifier, []).append(candidate)
                result.append(candidate)
        for group in groups.values():
            versions = {digest(encoded([item["title"], item["body"], item["revision"],
                         [digest(a["data"]) for a in item["attachments"]], item["missing"]])) for item in group}
            for item in group:
                item["conflict"] = len(versions) > 1 or bool(item["conflictRecords"])
        return result

    def connect_output(self):
        require(not self.output.is_symlink(), "隔離出力は通常ファイルに限定します")
        db = sqlite3.connect(self.output)
        db.execute("PRAGMA foreign_keys=ON")
        db.execute("PRAGMA synchronous=FULL")
        db.executescript("""
            CREATE TABLE IF NOT EXISTS rescue (
                id TEXT PRIMARY KEY, request TEXT NOT NULL UNIQUE, payload BLOB NOT NULL
            );
            CREATE TABLE IF NOT EXISTS asset (
                id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES rescue(id), metadata BLOB NOT NULL, data BLOB NOT NULL
            );
        """)
        return db

    def rescue(self, case, key, interrupt=False):
        case_view = self.inspect(case)
        selection = next((item for item in case_view["candidates"] if item["key"] == key), None)
        require(selection is not None, "選択した原稿が見つかりません")
        require(not selection["reasons"], " / ".join(selection["reasons"]))
        request = digest(encoded([case, key]))
        with closing(self.connect_output()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            saved = db.execute("SELECT id FROM rescue WHERE request=?", (request,)).fetchone()
            if saved:
                return {"id": saved[0], "new": False}
            identifier = str(uuid.uuid4())
            attachments = {item["id"]: str(uuid.uuid4()) for item in selection["attachments"]}
            body = REFERENCES.sub(lambda m: "attachment://" + attachments[m[1]], selection["body"])
            payload = {name: selection[name] for name in
                       ("title", "revision", "history", "origin", "conflict", "conflictRecords", "missing")}
            payload.update(id=identifier, scope="isolated-rescue", body=body)
            db.execute("INSERT INTO rescue VALUES (?,?,?)", (identifier, request, encoded(payload)))
            if interrupt:
                os._exit(74)  # Called only by the synthetic process-interruption contrast.
            for item in selection["attachments"]:
                info = {k: item[k] for k in ("name", "mime")}
                info["sourceId"] = item["id"]
                db.execute("INSERT INTO asset VALUES (?,?,?,?)",
                           (attachments[item["id"]], identifier, encoded(info), item["data"]))
            self.check_canonical()
        return {"id": identifier, "new": True}

    def outputs(self):
        if not self.output.exists():
            return []
        require(not self.output.is_symlink(), "隔離出力は通常ファイルに限定します")
        with closing(sqlite3.connect(self.output.as_uri() + "?mode=ro", uri=True)) as db:
            rows = []
            for identifier, payload in db.execute("SELECT id,payload FROM rescue ORDER BY rowid"):
                assets = db.execute("SELECT id,metadata,data FROM asset WHERE owner=? ORDER BY id", (identifier,))
                rows.append({**json_bytes(payload), "attachments": [
                    {"id": key, **json_bytes(meta), "sha256": digest(raw),
                     "bytes": len(raw), "base64": base64.b64encode(raw).decode("ascii")} for key, meta, raw in assets
                ]})
            return rows
