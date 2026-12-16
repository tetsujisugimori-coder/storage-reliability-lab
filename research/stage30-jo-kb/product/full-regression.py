"""Run the stock Node suite from one immutable Memo Git archive."""
import argparse
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import tarfile


def now():
    return datetime.now(timezone.utc).isoformat()


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


parser = argparse.ArgumentParser()
parser.add_argument("archive", type=Path)
parser.add_argument("result", type=Path)
parser.add_argument("commit")
parser.add_argument("tree")
args = parser.parse_args()
run = args.result.resolve()
run.mkdir()
source = run / "source"
source.mkdir()
temp = run / "temp"
temp.mkdir()
environment = {key: item for key, item in os.environ.items() if not key.upper().startswith(
    ("MEMO_", "NPM_CONFIG_", "NPM_TOKEN", "NODE_OPTIONS", "NODE_PATH", "NODE_EXTRA_CA_CERTS"))}
environment.update(TEMP=str(temp), TMP=str(temp), TMPDIR=str(temp), MEMO_SOURCE=str(source))
receipt = {"specification": "SRL30-JW-REGRESSION/1", "trial": run.name, "started": now(), "commit": args.commit,
           "tree": args.tree, "archiveSha256": digest(args.archive), "operator": "/root/product26", "checks": []}


def execute(name, argv, env):
    log = run / name
    begin = now()
    with log.open("xb") as output:
        result = subprocess.run(argv, cwd=source, env=env, stdout=output, stderr=subprocess.STDOUT, check=False)
    check = {"file": name, "exit": result.returncode, "started": begin, "finished": now(), "sha256": digest(log)}
    if name.endswith(".tap"):
        tap = log.read_text(encoding="utf-8", errors="replace")
        check["counts"] = {key: int(n) for key, n in re.findall(
            r"^# (tests|pass|fail|skipped|cancelled|todo) (\d+)\s*$", tap, re.M)}
        check["failureLabels"] = re.findall(r"^not ok \d+ - (.+)$", tap, re.M)
    receipt["checks"].append(check)
    print(json.dumps(check, ensure_ascii=True), flush=True)
    return check


try:
    with tarfile.open(args.archive, "r") as archive:
        assert archive.pax_headers.get("comment") == args.commit
        archive.extractall(source, filter="data")
    assert not any((folder / ".git").exists() for folder in (source, *source.parents))
    lock = source / "package-lock.json"
    receipt["lockSha256"] = digest(lock)
    assert receipt["lockSha256"] == "eab9ef2f7a5400e3e91e1016a86faa9484eca4c7b060b7bb938e7812f110e06d"
    receipt["node"] = subprocess.check_output(["node", "-v"], encoding="utf-8", env=environment).strip()
    receipt["npm"] = subprocess.check_output(["npm.cmd", "-v"], encoding="utf-8", env=environment).strip()
    receipt["execution"] = "Windows local account" if os.getlogin().casefold() != "codexsandboxoffline" else "managed sandbox"
    personal = run / "npm-user.empty.ini"
    global_config = run / "npm-global.empty.ini"
    personal.touch(exist_ok=False)
    global_config.touch(exist_ok=False)
    npm_env = {**environment, "NODE_OPTIONS": "--use-system-ca", "NPM_CONFIG_USERCONFIG": str(personal),
               "NPM_CONFIG_GLOBALCONFIG": str(global_config), "NPM_CONFIG_CACHE": str(run / "npm-cache"),
               "NPM_CONFIG_LOGS_MAX": "0", "NPM_CONFIG_FETCH_RETRIES": "0", "NPM_CONFIG_FETCH_TIMEOUT": "20000"}
    install = execute("npm-ci.log", ["npm.cmd", "ci", "--registry=https://registry.npmjs.org/", "--prefer-offline",
                                     "--ignore-scripts", "--no-audit", "--no-fund"], npm_env)
    if install["exit"] != 0:
        receipt["status"] = "HOLD_DEPENDENCIES"
    else:
        receipt["dependencies"] = {}
        lock_data = json.loads(lock.read_bytes())
        for name in ("@modelcontextprotocol/sdk", "jose", "playwright", "playwright-offline"):
            actual = json.loads((source / "node_modules" / name / "package.json").read_bytes())["version"]
            assert actual == lock_data["packages"]["node_modules/" + name]["version"]
            receipt["dependencies"][name] = actual
        assert digest(lock) == receipt["lockSha256"]
        result = execute("regression.tap", ["node", "--test", "--test-reporter=tap", "--test-concurrency=4"], environment)
        counts = result["counts"]
        receipt["status"] = ("PASS" if result["exit"] == 0 and counts.get("tests") == counts.get("pass")
                             and not any(counts.get(key) for key in ("fail", "skipped", "cancelled", "todo")) else "PARTIAL")
except Exception as error:
    receipt["status"] = "ERROR"
    receipt["error"] = type(error).__name__
    raise
finally:
    receipt["finished"] = now()
    with (run / "receipt.json").open("x", encoding="utf-8") as result:
        result.write(json.dumps(receipt, ensure_ascii=False, indent=2) + "\n")
    print(receipt["status"], flush=True)

raise SystemExit(0 if receipt["status"] == "PASS" else 1)
