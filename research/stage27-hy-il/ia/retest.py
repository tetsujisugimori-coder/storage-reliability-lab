"""Run the Stage 27 OAuth example checks in a Git-archive source tree."""

import argparse
import hashlib
import json
import os
import pathlib
import re
import subprocess
import tarfile
from datetime import datetime, timezone


def utc():
    return datetime.now(timezone.utc).isoformat()


def sha(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


arg = argparse.ArgumentParser()
arg.add_argument("mode", choices=["base", "fixed"])
arg.add_argument("archive", type=pathlib.Path)
arg.add_argument("run", type=pathlib.Path)
arg.add_argument("head")
arg.add_argument("tree")
opts = arg.parse_args()
opts.run.mkdir(exist_ok=False)
run = opts.run.resolve()
source = run / "source"
source.mkdir()
scratch = run / "temp"
scratch.mkdir()
receipt = {"specification": "SRL27-IA-TEST/1", "trial": run.name, "mode": opts.mode, "started": utc(),
           "head": opts.head, "tree": opts.tree, "archiveSha256": sha(opts.archive), "checks": []}
environment = {key: val for key, val in os.environ.items()
               if not key.upper().startswith(("MEMO_", "NPM_CONFIG_", "NPM_TOKEN", "NODE_OPTIONS", "NODE_PATH", "NODE_EXTRA_CA_CERTS"))}
environment.update(TEMP=str(scratch), TMP=str(scratch), TMPDIR=str(scratch), MEMO_SOURCE=str(source),
                   NPM_CONFIG_LOGS_MAX="0", NPM_CONFIG_FETCH_RETRIES="0", NPM_CONFIG_FETCH_TIMEOUT="20000")


def execute(label, command, env, *, test=False):
    path = run / (label + (".tap" if test else ".log"))
    started = utc()
    with path.open("xb") as stream:
        result = subprocess.run(command, cwd=source, env=env, stdout=stream, stderr=subprocess.STDOUT, check=False)
    row = {"name": label, "started": started, "finished": utc(), "exit": result.returncode, "sha256": sha(path)}
    if test:
        tap = path.read_text(encoding="utf-8", errors="replace")
        row["counts"] = {key: int(count) for key, count in re.findall(r"^# (tests|pass|fail|skipped|cancelled|todo) (\d+)\s*$", tap, re.M)}
        row["failureLabels"] = re.findall(r"^not ok \d+ - (.+)$", tap, re.M)
    receipt["checks"].append(row)
    print(json.dumps(row, ensure_ascii=True), flush=True)
    return row


try:
    with tarfile.open(opts.archive, "r") as archive:
        receipt["archiveCommitId"] = archive.pax_headers.get("comment")
        assert receipt["archiveCommitId"] == opts.head
        archive.extractall(source, filter="data")
    assert all(not (directory / ".git").exists() for directory in (source, *source.parents))
    receipt["checkoutMetadata"] = "absent in all archive ancestors"
    receipt["accountType"] = "managed sandbox" if os.getlogin().casefold() == "codexsandboxoffline" else "Windows local account"
    receipt["node"] = subprocess.check_output(["node", "-v"], encoding="utf-8", env=environment).strip()
    receipt["npm"] = subprocess.check_output(["npm.cmd", "-v"], encoding="utf-8", env=environment).strip()
    lock = source / "package-lock.json"
    receipt["lockSha256"] = sha(lock)
    assert receipt["lockSha256"] == "eab9ef2f7a5400e3e91e1016a86faa9484eca4c7b060b7bb938e7812f110e06d"
    user_config = run / "npm-user.empty.ini"
    global_config = run / "npm-global.empty.ini"
    user_config.touch(exist_ok=False)
    global_config.touch(exist_ok=False)
    # Use the official registry and leave Windows' TLS validation in effect.
    npm_env = {**environment, "NODE_OPTIONS": "--use-system-ca", "NPM_CONFIG_USERCONFIG": str(user_config),
               "NPM_CONFIG_GLOBALCONFIG": str(global_config), "NPM_CONFIG_CACHE": str(run / "npm-cache")}
    installed = execute("npm-ci", ["npm.cmd", "ci", "--registry=https://registry.npmjs.org/", "--prefer-offline",
                                      "--ignore-scripts", "--no-audit", "--no-fund"], npm_env)
    if installed["exit"] != 0:
        receipt["status"] = "HOLD_DEPENDENCIES"
        raise SystemExit(1)
    lock_data = json.loads(lock.read_bytes())
    receipt["dependencies"] = {}
    for name in ("@modelcontextprotocol/sdk", "jose", "playwright", "playwright-offline"):
        expected = lock_data["packages"]["node_modules/" + name]["version"]
        actual = json.loads((source / "node_modules" / name / "package.json").read_bytes())["version"]
        assert actual == expected
        receipt["dependencies"][name] = actual
    assert sha(lock) == receipt["lockSha256"]

    targeted = ["mcp-http-oauth.test.js", "memo-nexus-launcher.test.js"]
    exact = ["node", "--test", "--test-reporter=tap", "--test-name-pattern",
             "authenticated mode requires explicit configuration|launcher accepts only explicit authenticated config", *targeted]
    two = execute("targeted", exact, environment, test=True)
    if opts.mode == "base":
        receipt["status"] = "REPRODUCED" if two["counts"].get("fail") == 2 and two["exit"] != 0 else "UNEXPECTED"
    else:
        auth = execute("related-auth", ["node", "--test", "--test-reporter=tap", *targeted,
                                      "mcp-http-discovery.test.js", "memo-search.test.js"], environment, test=True)
        all_tests = execute("regression", ["node", "--test", "--test-reporter=tap", "--test-concurrency=4"], environment, test=True)
        def complete(result):
            counts = result["counts"]
            return result["exit"] == 0 and counts.get("tests") == counts.get("pass") and not any(counts.get(k) for k in ("fail", "skipped", "cancelled", "todo"))
        receipt["status"] = "PASS" if all(complete(entry) for entry in (two, auth, all_tests)) else "PARTIAL"
except Exception as error:
    receipt["status"] = "ERROR"
    receipt["error"] = type(error).__name__
    raise
finally:
    receipt["finished"] = utc()
    (run / "receipt.json").write_text(json.dumps(receipt, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(receipt["status"], flush=True)

raise SystemExit(0 if receipt["status"] in {"PASS", "REPRODUCED"} else 1)
