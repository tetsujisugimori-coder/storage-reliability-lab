"""Build lower-disclosure receipts from fixed KI source verification and raw runs."""
from hashlib import file_digest
import json
from pathlib import Path
import re
import zipfile


root = Path(__file__).resolve().parent
head = "171fbe519be533191ecf9d2f2416add7f499e0fb"
tree = "352d4a24213083357798cb7b8fb9549f58e4d9f0"


def digest(path):
    with path.open("rb") as file:
        return file_digest(file, "sha256").hexdigest()


def load(path):
    return json.loads(path.read_bytes())


def write(name, value):
    data = (json.dumps(value, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
    assert not re.search(rb"\b[A-Za-z]:[\\/]+Users[\\/]", data)
    with (root / name).open("xb") as stream:
        stream.write(data)


full = load(root / "windows-run/receipt.json")
assert full["status"] == "PASS" and full["commit"] == head and full["tree"] == tree
assert full["archiveSha256"] == digest(root / "integration.tar")
for check in full["checks"]:
    assert check["sha256"] == digest(root / "windows-run" / check["file"])
assert full["checks"][1]["counts"] == {
    "tests": 2116, "pass": 2116, "fail": 0, "cancelled": 0, "skipped": 0, "todo": 0,
}
write("KI-Full-Regression.json", full)

focused = []
for directory in ("focus-node", "focus-browser", "focus-browser-retry", "focus-browser-final"):
    subject = root / directory
    data = load(subject / "public-receipt.json")
    assert data["head"] == head
    for observation in data["checks"]:
        label = observation["case"]
        assert observation["stdoutSha256"] == digest(subject / (label + ".txt"))
        if (label == "restore-history-oracle") and observation["exit"] != 0:
            text = (subject / (label + ".txt")).read_text(encoding="utf-8")
            if "strictEqual" in text:
                observation["classification"] = "auxiliary runner fingerprint transcription was incorrect"
            elif "別のタブでこのメモが更新されました" in text:
                observation["classification"] = "product refused stale editor state after direct synthetic database change"
            else:
                observation["classification"] = "unclassified auxiliary runner failure"
        if label == "deletion-preservation-stock" and observation["exit"] == 0:
            public_checks = load(subject / "deletion-files/results.json")
            assert public_checks["status"] == "PASS"
            observation["productChecks"] = [
                {"browser": item["browser"], "browserVersion": item["browserVersion"],
                 "checks": [{"name": check["name"], "status": check["status"]} for check in item["checks"]]}
                for item in public_checks["cases"]
            ]
    focused.append(data)
write("KI-Focused-Tests.json", {"specification": "SRL31-KI-FOCUS-PUBLIC/1", "tree": tree, "trials": focused})

names = ("SRL31-KI-Product.md", "public-source-readback.json", "KI-Full-Regression.json", "KI-Focused-Tests.json",
         "full-regression.py", "focus-check.py", "public-source-readback.py", "restore-oracle.cjs",
         "portable-metadata-check.cjs", "build-public-receipts.py", "srl31-source-fixture.zip")
entries = []
for name in names:
    file = root / name
    row = {"path": name, "bytes": file.stat().st_size, "sha256": digest(file)}
    if file.suffix == ".zip":
        with zipfile.ZipFile(file) as archive:
            assert archive.testzip() is None
            row["crcMatches"] = len(archive.infolist())
    else:
        content = file.read_bytes()
        assert not re.search(rb"\b[A-Za-z]:[\\/]+Users[\\/]", content)
    entries.append(row)

fixed = []
for name in ("integration.tar", "Memo-SRL31-KI.bundle"):
    file = root / name
    fixed.append({"path": name, "bytes": file.stat().st_size, "sha256": digest(file)})
write("KI-SHA256SUMS.json", {"specification": "SRL31-KI-DIGESTS/1", "publicFiles": entries,
                             "locallyFixedTransport": fixed})
