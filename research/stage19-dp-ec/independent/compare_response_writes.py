"""Observe Python writer calls for a benign synthetic HTTP payload."""

import argparse
import hashlib
import json
import runpy
import subprocess
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path


class ResponseProbe:
    def __init__(self):
        self.headers = {}
        self.wfile = self
        self.response = None
        self.parts = []

    def send_response(self, status):
        self.response = status

    def send_header(self, name, value):
        self.headers[name] = str(value)

    def end_headers(self):
        pass

    def write(self, data):
        self.parts.append(bytes(data))


def run(handler, data):
    probe = ResponseProbe()
    handler.reply(probe, data, "application/javascript")
    actual = b"".join(probe.parts)
    assert actual == data and probe.response == 200
    assert probe.headers["Content-Length"] == str(len(data))
    assert "Transfer-Encoding" not in probe.headers
    return {"status": "PASS", "response": probe.response, "declaredBytes": len(data),
            "receivedHash": hashlib.sha256(actual).hexdigest(),
            "writeBytes": [len(part) for part in probe.parts], "headers": probe.headers}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("baseline_repo", type=Path)
    parser.add_argument("candidate_repo", type=Path)
    parser.add_argument("baseline_revision")
    parser.add_argument("candidate_revision")
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    sources = ["launch-trial.py", "protected_bundle.py"]
    data = bytes(range(256)) * 256 + b"stage19 synthetic response"
    log = {"verifiedAt": datetime.now(timezone.utc).isoformat(), "python": sys.version, "cases": {}}
    for name, repo, revision in [("baseline", args.baseline_repo, args.baseline_revision),
                                 ("candidate", args.candidate_repo, args.candidate_revision)]:
        with tempfile.TemporaryDirectory() as scratch:
            directory = Path(scratch)
            for source in sources:
                code = subprocess.check_output(["git", "-C", str(repo), "show",
                                                f"{revision}:tools/windows-daily-trial/{source}"])
                (directory / source).write_bytes(code)
            sys.path.insert(0, str(directory))
            try:
                handler = runpy.run_path(str(directory / sources[0]))["ProtectedHandler"]
                log["cases"][name] = {"head": revision, **run(handler, data)}
            finally:
                sys.path.pop(0)
                sys.modules.pop("protected_bundle", None)
    assert log["cases"]["baseline"]["writeBytes"] == [len(data)]
    assert log["cases"]["candidate"]["writeBytes"] == [32768, 32768, len(data) - 65536]
    log["status"] = "PASS"
    log["observation"] = "Python writer calls in a controlled test; Linux real client case is separate."
    with args.output.open("x", encoding="utf-8") as file:
        json.dump(log, file, indent=2)
        file.write("\n")


if __name__ == "__main__":
    main()
