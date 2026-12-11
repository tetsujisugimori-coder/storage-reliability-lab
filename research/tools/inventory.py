#!/usr/bin/env python3
"""Build a public index from locally captured GitHub REST listing pages."""
import argparse
import csv
import json
import re
from collections import Counter
from pathlib import Path

STARTERS = set(map(int, """7 97 119 124 125 127 128 132 134 326 396 400 426 428 429 431 433
436 460 464 465 467 469 474 476 327 358 427 430 432 435 442 445 448 461 462 463 466 470 471
472 473 477 478 479""".split()))
RULES = {
    "storage": r"ローカル保存|永続|保存(共通|基盤|競合|先|領域|機構|処理|経路|失敗|状態|完了|断)|書込|書き込|読戻|読戻し|read.?back|persist|storage|autosave|saveTargetGeneration|\bsav(e|ing)\b",
    "collision": r"巻き戻|巻戻|上書|競合|複数タブ|重複タブ|\bCAS\b|revision|tombstone|\brollback\b|generation|conflict|排他|世代",
    "database": r"IndexedDB|\bIDB\b|OPFS|File System Access|transaction|トランザクション|object.?store|Blob保存",
    "recovery": r"復元|復旧|原稿救済|バックアップ|退避|移行|隔離救済|完全削除|削除履歴|削除済|recover|restor|backup|migration|crash",
    "replication": r"同期|オフライン|旧版|Service Worker|キャッシュ|offline|\bsync\b|stale|replay|rollback",
    "boundary": r"保存権限|権限喪失|quota|容量不足|外部媒体|外部フォルダ|再接続|上限容量|起動停止|not.?respond|blocked.*upgrade|NTFS|媒体離脱",
    "related": r"添付|MCP受信|Webクリップ|ZIP|起動|読込|読み込|権限|削除|attachment|startup|file.?handle|受領票|clipboard|初期化|空白画面|停止",
}
PATTERNS = {key: re.compile(value, re.IGNORECASE) for key, value in RULES.items()}
EXPORT = re.compile(r"単純エクスポート|PNG|スクリーンショット|画像出力|PDF出力|印刷|表.*CSV", re.IGNORECASE)


def load(root, prefix):
    pages = sorted(root.glob(f"{prefix}-[0-9].json"))
    return [item for path in pages for item in json.loads(path.read_text())], pages


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("capture", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    combined, issue_pages = load(args.capture, "memo-issues")
    pulls, pull_pages = load(args.capture, "memo-pulls")
    comments, comment_pages = load(args.capture, "memo-comments")
    pr_by_number = {item["number"]: item for item in pulls}
    known = {item["number"] for item in combined}
    assert len(known) == len(combined)
    assert len(pr_by_number) == len(pulls)
    assert set(pr_by_number) == {item["number"] for item in combined if "pull_request" in item}
    assert len({item["id"] for item in comments}) == len(comments)
    by_item = {}
    for item in comments:
        by_item.setdefault(int(item["issue_url"].rsplit("/", 1)[1]), []).append(item)

    rows = []
    for item in sorted(combined, key=lambda entry: entry["number"]):
        number = item["number"]
        pr = pr_by_number.get(number)
        phrases = [item.get("title"), item.get("body"), *(c.get("body") for c in by_item.get(number, []))]
        searchable = "\n".join(phrase or "" for phrase in phrases)
        tags = [name for name, pattern in PATTERNS.items() if pattern.search(searchable)]
        if any(tag != "related" for tag in tags) or number in STARTERS:
            classification = "STORAGE_CANDIDATE"
        elif tags and not EXPORT.search(item["title"]):
            classification = "MANUAL_REVIEW"
        elif EXPORT.search(item["title"]):
            classification = "EXPORT_CANDIDATE"
        else:
            classification = "NO_MATCH"
        rows.append({
            "number": number, "type": "PR" if pr else "Issue",
            "state": "merged" if (pr or {}).get("merged_at") else item["state"],
            "draft": bool((pr or {}).get("draft")), "created_at": item["created_at"],
            "updated_at": item["updated_at"], "categories": ",".join(tags),
            "classification": classification, "starter": number in STARTERS,
            "comments_screened": len(by_item.get(number, [])), "url": item["html_url"],
            "title": " ".join(item["title"].split()),
        })
    args.output.mkdir(parents=True, exist_ok=True)
    with (args.output / "memo-inventory.csv").open("w", newline="", encoding="utf-8-sig") as handle:
        writer = csv.DictWriter(handle, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)
    latest = [item for item in pulls if item["number"] in STARTERS]
    fields = ("number", "state", "draft", "merged_at", "html_url")
    timeline = [{**{key: item[key] for key in fields},
                 "base": item["base"]["sha"], "base_ref": item["base"]["ref"],
                 "head": item["head"]["sha"], "head_ref": item["head"]["ref"], "title": item["title"]}
                for item in latest]
    (args.output / "memo-pr-register.json").write_text(json.dumps(timeline, ensure_ascii=False, indent=2) + "\n")
    summary = {
        "issue_pr_combined": len(combined), "issues": Counter(row["state"] for row in rows if row["type"] == "Issue"),
        "pull_requests": Counter(row["state"] for row in rows if row["type"] == "PR"),
        "draft_open": sum(row["draft"] and row["state"] == "open" for row in rows),
        "comments": len(comments), "counts": Counter(row["classification"] for row in rows),
        "first": min(row["created_at"] for row in rows), "last": max(row["created_at"] for row in rows),
        "missing_numbers": sorted(set(range(1, max(known) + 1)) - known),
        "pages": [len(x) for x in (issue_pages, pull_pages, comment_pages)],
        "rules": RULES,
    }
    (args.output / "memo-coverage.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2) + "\n")


if __name__ == "__main__":
    main()
