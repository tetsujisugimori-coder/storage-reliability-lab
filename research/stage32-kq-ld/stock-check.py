"""Run the two fixed stock suites on the Stage 31 isolated extraction."""
import argparse
from datetime import datetime, timezone
from hashlib import file_digest
import json
import os
from pathlib import Path
import subprocess


def utc():
    return datetime.now(timezone.utc).isoformat()


parser = argparse.ArgumentParser()
parser.add_argument("source", type=Path)
parser.add_argument("output", type=Path)
parser.add_argument("mode", choices=("complete", "transfer"))
args = parser.parse_args()
out = args.output.resolve()
out.mkdir()
temp = out / "profiles-temp"
temp.mkdir()
artifacts = out / "synthetic"
artifacts.mkdir()
env = {key: item for key, item in os.environ.items() if not key.upper().startswith(
    ("MEMO_", "NODE_OPTIONS", "NODE_PATH", "NODE_EXTRA_CA_CERTS", "PLAYWRIGHT_"))}
env.update(TEMP=str(temp), TMP=str(temp), TMPDIR=str(temp))
if args.mode == "complete":
    env.update(MEMO_BACKUP_EVIDENCE=str(artifacts), MEMO_RECOVERY_OFFLINE="1")
    command = ["node", "backup-workspace.e2e.cjs", "edge"]
else:
    env.update(MEMO_NEXUS_E2E_BROWSER="edge")
    command = ["node", "backup-followup.e2e.cjs", str(artifacts)]
start = utc()
log = out / "stock.log"
with log.open("xb") as raw:
    code = subprocess.run(command, cwd=args.source.resolve(), env=env, stdout=raw, stderr=subprocess.STDOUT,
                          timeout=240, check=False).returncode
with log.open("rb") as data:
    sha256 = file_digest(data, "sha256").hexdigest()
with (out / "execution.json").open("x", encoding="utf-8") as receipt:
    receipt.write(json.dumps({"mode": args.mode, "started": start, "finished": utc(),
                              "exit": code, "rawLogSha256": sha256}, indent=2) + "\n")
raise SystemExit(code)
