"""Collect Memo workflow events with read-only GitHub REST and local Git reads."""
from datetime import datetime, timezone
import json
from pathlib import Path
import re
import subprocess
import sys


def get_json(url):
    return json.loads(subprocess.check_output(["gh", "api", url]))


def source_events(text):
    raw = text.splitlines()
    start = next(i for i, line in enumerate(raw) if re.match(r"^['\"]?on['\"]?\s*:", line))
    stop = next((i for i in range(start + 1, len(raw)) if re.match(r"^[a-zA-Z][a-zA-Z_-]*\s*:", raw[i])), len(raw))
    return {"line": start + 1, "declaration": raw[start:stop]}


repository = "repos/tetsujisugimori-coder/memo"
checkout = Path(sys.argv[1]).resolve().as_posix()
local = ["git", "-c", "safe.directory=" + checkout, "-C", checkout]
output = Path(sys.argv[2])
head = subprocess.check_output([*local, "rev-parse", "HEAD"], text=True).strip()
commit = subprocess.check_output([*local, "show", "-s", "--format=%B", head], text=True).strip()
base = "lab/mr11-stage23-fr-gf"
branch = "research/stage30-portable-zip-rescue"
main_info = get_json(repository + "/branches/main")
base_info = get_json(repository + "/branches/lab%2Fmr11-stage23-fr-gf")
pages = get_json(repository + "/pages")
rules = get_json(repository + "/rules/branches/research%2Fstage30-portable-zip-rescue")
receipt = {"specification": "SRL30-JY-TRIGGERS/1", "recordedAt": datetime.now(timezone.utc).isoformat(),
           "targetBase": base, "targetBranch": branch, "candidate": head, "candidateMessage": commit,
           "pages": {key: pages[key] for key in ("source", "build_type", "status")},
           "branchRules": [rule["type"] for rule in rules], "scopes": []}

for label, ref in [("default", main_info["commit"]["sha"]), ("proposed-base", base_info["commit"]["sha"]), ("candidate", head)]:
    if label == "default":
        rows = get_json(repository + "/contents/.github/workflows?ref=" + ref)
        paths = [(row["path"], row["sha"]) for row in rows if row["type"] == "file"]
        files = [(path, blob, subprocess.check_output(["gh", "api", repository + "/git/blobs/" + blob,
                                                       "-H", "Accept: application/vnd.github.raw+json"], encoding="utf-8"))
                 for path, blob in paths]
    else:
        filenames = subprocess.check_output([*local, "ls-tree", "-r", "--name-only", ref, ".github/workflows"], text=True).splitlines()
        files = [(name, subprocess.check_output([*local, "rev-parse", ref + ":" + name], text=True).strip(),
                  subprocess.check_output([*local, "show", ref + ":" + name], encoding="utf-8")) for name in filenames]
    receipt["scopes"].append({"role": label, "commit": ref, "workflows": [
        {"path": path, "gitBlob": blob, **source_events(text)} for path, blob, text in files]})

with output.open("x", encoding="utf-8") as stream:
    stream.write(json.dumps(receipt, ensure_ascii=False, indent=2) + "\n")
print([(scope["role"], len(scope["workflows"])) for scope in receipt["scopes"]])
