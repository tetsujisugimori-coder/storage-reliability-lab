"""Run preservation and OAuth controls in an extracted, locked Memo build."""
import argparse
from datetime import datetime, timezone
from hashlib import file_digest
import json
import os
from pathlib import Path
import re
import subprocess


def now():
    return datetime.now(timezone.utc).isoformat()


def sha(path):
    with path.open("rb") as stream:
        return file_digest(stream, "sha256").hexdigest()


parser = argparse.ArgumentParser()
parser.add_argument("source", type=Path)
parser.add_argument("output", type=Path)
parser.add_argument("head")
parser.add_argument("--mode", choices=("node", "browser"), required=True)
args = parser.parse_args()
source = args.source.resolve()
runner_dir = Path(__file__).resolve().parent
output = args.output.resolve()
output.mkdir()
temp = output / "testing-temp"
temp.mkdir()
env = {key: value for key, value in os.environ.items() if not key.upper().startswith(
    ("MEMO_", "NODE_OPTIONS", "NODE_EXTRA_CA_CERTS", "NODE_PATH", "PLAYWRIGHT_", "SRL30_"))}
env.update(TEMP=str(temp), TMP=str(temp), TMPDIR=str(temp), MEMO_SOURCE=str(source))
receipt = {"specification": "SRL31-KI-FOCUS/1", "mode": args.mode, "head": args.head,
           "started": now(), "node": subprocess.check_output(["node", "-v"], encoding="utf-8").strip(),
           "checks": []}


def execute(label, argv, overrides=None, timeout=150):
    log = output / (label + ".txt")
    started = now()
    with log.open("xb") as stream:
        try:
            rc = subprocess.run(argv, cwd=source, env={**env, **(overrides or {})}, check=False,
                                stdout=stream, stderr=subprocess.STDOUT, timeout=timeout).returncode
        except subprocess.TimeoutExpired:
            rc = None
    row = {"case": label, "started": started, "finished": now(), "exit": rc, "stdoutSha256": sha(log)}
    receipt["checks"].append(row)
    print(json.dumps(row, ensure_ascii=True), flush=True)
    return row


def read_output(label):
    return (output / (label + ".txt")).read_text(encoding="utf-8", errors="replace")


if args.mode == "node":
    focus = execute("locked-focused", ["node", "--test", "--test-reporter=tap", "backup-bundle-utils.test.js",
                                     "backup-followup.test.cjs", "backup-integrity.test.cjs", "note-tombstone.test.js",
                                     "mcp-http-oauth.test.js", "mcp-http-discovery.test.js",
                                     "memo-nexus-launcher.test.js", "memo-search.test.js"])
    metadata = execute("portable-metadata", ["node", "--test", "--test-reporter=tap",
                                          str(runner_dir / "portable-metadata-check.cjs")],
                       {"SRL30_MEMO_SOURCE": str(source), "SRL30_ZIP_FIXTURE": str(runner_dir / "srl31-source-fixture.zip")})
    for row in (focus, metadata):
        text = read_output(row["case"])
        row["counts"] = {key: int(n) for key, n in re.findall(r"^# (tests|pass|fail|skipped|cancelled|todo) (\d+)\s*$", text, re.M)}
        row["passing"] = row["exit"] == 0 and row["counts"].get("tests") == row["counts"].get("pass")
        row["requiredChecks"] = [line for line in (
            "authenticated mode requires explicit configuration and subjects, preserves public path/case/slash",
            "launcher accepts only explicit authenticated config and existing browser origins without URL secrets",
        ) if re.search(r"^ok \d+ - " + re.escape(line) + r"\s*$", text, re.M)]
else:
    receipt["playwright"] = json.loads((source / "node_modules/playwright/package.json").read_bytes())["version"]
    stock = execute("restore-history-stock", ["node", "restore-history.e2e.cjs", "edge"])
    stock["passing"] = stock["exit"] == 0
    if not stock["passing"]:
        text = read_output(stock["case"])
        stock["classification"] = ("verification harness compared full preview text with saved body"
                                   if "only selected note under fresh ID after reload old.zip" in text else "unclassified")
    restored = execute("restore-history-oracle", ["node", str(runner_dir / "restore-oracle.cjs"), str(source)])
    if restored["exit"] == 0:
        browser = json.loads(read_output(restored["case"]))
        restored.update(browser)
    restored["passing"] = restored["exit"] == 0
    deletion = execute("deletion-preservation-stock", ["node", "note-deletion-preservation.e2e.cjs"],
                       {"MEMO_SAVE_APP_ROOT": str(source), "MEMO_SAVE_BROWSERS": "edge",
                        "MEMO_SAVE_SOURCE_HEAD": args.head, "MEMO_DELETE_ARTIFACTS": str(output / "deletion-files")})
    if deletion["exit"] == 0:
        browser = json.loads(read_output(deletion["case"]))
        deletion["productChecks"] = [{"browser": item["browser"], "status": item["status"]} for item in browser["cases"]]
        deletion["sourceSha256"] = browser["sourceSha256"]
    deletion["passing"] = deletion["exit"] == 0

receipt["finished"] = now()
receipt["status"] = "PASS" if all(row.get("passing") for row in receipt["checks"]) else "PARTIAL"
with (output / "public-receipt.json").open("x", encoding="utf-8") as stream:
    stream.write(json.dumps(receipt, ensure_ascii=False, indent=2) + "\n")
raise SystemExit(0 if receipt["status"] == "PASS" else 1)
