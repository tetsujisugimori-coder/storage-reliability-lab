"""Exercise exclusive save, flush and separate-process readback on synthetic ZIPs."""

import datetime as dt
import hashlib
import io
import json
import os
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path


HERE = Path(__file__).resolve().parent
MEMBERS = ("synthetic-notes.json", "synthetic-attachment.bin")
READER = """
import hashlib, io, json, sys, zipfile
from pathlib import Path

data = Path(sys.argv[1]).read_bytes()
with zipfile.ZipFile(io.BytesIO(data)) as archive:
    files = {name: hashlib.sha256(archive.read(name)).hexdigest() for name in archive.namelist()}
    result = {"bytes": len(data), "sha256": hashlib.sha256(data).hexdigest(),
              "wholeArchiveCrcPass": archive.testzip() is None, "memberHashes": files}
print(json.dumps(result))
"""


def now():
    return dt.datetime.now(dt.timezone.utc).isoformat()


def digest(data):
    return hashlib.sha256(data).hexdigest()


def fixture(generation):
    note = {"generation": generation, "notes": [{"id": "synthetic-a", "rev": generation, "body": "fixture"}]}
    return {MEMBERS[0]: json.dumps(note, separators=(",", ":")).encode(),
            MEMBERS[1]: bytes([0, 17, 255, generation]) * 251}


def archive_bytes(members):
    result = io.BytesIO()
    with zipfile.ZipFile(result, "w", compression=zipfile.ZIP_DEFLATED) as writer:
        for member, data in members.items():
            writer.writestr(zipfile.ZipInfo(member, date_time=(2026, 12, 16, 0, 0, 0)), data)
    return result.getvalue()


def save(path, data):
    with path.open("xb") as file:
        file.write(data)
        file.flush()
        os.fsync(file.fileno())


def read(path):
    result = subprocess.check_output([sys.executable, "-B", "-c", READER, str(path)], encoding="utf-8")
    return json.loads(result)


def main():
    started = now()
    run = Path(tempfile.mkdtemp(prefix="stage29-synthetic-storage-", dir=HERE.parent))
    rows = []
    for generation in (1, 2):
        files = fixture(generation)
        archive = archive_bytes(files)
        path = run / f"g{generation}.zip"
        save(path, archive)
        result = read(path)
        result["generation"] = generation
        result["exclusiveSaveAndFsync"] = "PASS"
        result["archiveIdentityMatches"] = result["sha256"] == digest(archive)
        result["memberHashesMatch"] = result["memberHashes"] == {k: digest(v) for k, v in files.items()}
        assert result["archiveIdentityMatches"] and result["wholeArchiveCrcPass"] and result["memberHashesMatch"]
        rows.append(result)

    prior = run / "g1.zip"
    try:
        save(prior, b"unintended replacement probe")
    except FileExistsError:
        denied = True
    else:
        denied = False
    preserved = read(prior)["sha256"] == rows[0]["sha256"]
    assert denied and preserved

    report = {"specification": "SRL29-JG-SYNTHETIC-STORAGE/1", "runId": "SRL29-JG-LOCAL-01",
              "environment": "Galleria Windows Codex Local workspace; same host and local volume",
              "separateReadProcess": True, "scope": "synthetic workspace volume only",
              "started": started, "finished": now(), "generations": rows, "overwriteRefused": denied,
              "priorGenerationAfterSecondSaveMatches": preserved, "vaultCertification": "HOLD",
              "crossPhysicalDomain": "NOT_TESTED", "status": "PASS"}
    with (HERE / "JG-Synthetic-Storage.json").open("x", encoding="utf-8") as receipt:
        json.dump(report, receipt, indent=2)
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
