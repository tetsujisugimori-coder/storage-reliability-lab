"""Derive lower-disclosure receipts; keep complete process output on the local host."""
import hashlib
import json
from pathlib import Path
import re


root = Path(__file__).resolve().parent


def digest(file):
    with file.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def write(name, data):
    destination = root / name
    content = json.dumps(data, ensure_ascii=False, indent=2) + "\n"
    if destination.exists():
        assert destination.read_text(encoding="utf-8") == content
        return
    with destination.open("x", encoding="utf-8") as output:
        output.write(content)


regressions = []
for label in ("base", "candidate", "integration"):
    folder = root / (label + "-run")
    receipt = json.loads((folder / "receipt.json").read_bytes())
    for check in receipt["checks"]:
        assert digest(folder / check["file"]) == check["sha256"]
    regressions.append(receipt)

allowed_failures = {
    "authenticated mode requires explicit configuration and subjects, preserves public path/case/slash",
    "launcher accepts only explicit authenticated config and existing browser origins without URL secrets",
}
assert set(regressions[0]["checks"][1]["failureLabels"]) == allowed_failures
assert set(regressions[1]["checks"][1]["failureLabels"]) == allowed_failures
assert not regressions[2]["checks"][1]["failureLabels"]
write("regression-public.json", {"scope": "stock Node regression; full TAP retained locally by SHA-256",
                                 "results": regressions})

metadata = []
for label in ("base", "candidate"):
    log = root / ("metadata-" + label + ".tap")
    data = log.read_bytes()
    coding = "utf-16" if data.startswith((b"\xff\xfe", b"\xfe\xff")) else "utf-8-sig"
    content = data.decode(coding)
    observations = [{"outcome": "PASS" if prefix == "ok" else "FAIL", "case": title}
                    for prefix, title in re.findall(r"^(ok|not ok) \d+ - (.+)$", content, re.M)]
    counts = {key: int(count) for key, count in re.findall(r"^# (tests|pass|fail|skipped|cancelled|todo) (\d+)\s*$", content, re.M)}
    assert re.fullmatch(r"[a-z]+", label) and len(observations) == counts["tests"]
    metadata.append({"target": label, "rawSha256": digest(log), "counts": counts, "observations": observations})
write("metadata-public.json", {"scope": "local synthetic external controls; absolute paths and diagnostic text excluded",
                              "results": metadata})
