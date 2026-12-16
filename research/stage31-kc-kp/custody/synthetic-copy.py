"""Check an exclusive synthetic transfer in two new workspace directories."""

import json
import runpy
import tempfile
from pathlib import Path


HERE = Path(__file__).resolve().parent
WORKSPACE = HERE.parent
TOOL = runpy.run_path(str(WORKSPACE / "stage29-custody" / "synthetic-storage.py"))


def main():
    started = TOOL["now"]()
    root = Path(tempfile.mkdtemp(prefix="stage31-synthetic-transfer-", dir=WORKSPACE))
    original_dir = root / "synthetic-source"
    copy_dir = root / "synthetic-target"
    original_dir.mkdir()
    copy_dir.mkdir()
    original, copied = original_dir / "sample.zip", copy_dir / "sample.zip"
    members = TOOL["fixture"](1)
    archive = TOOL["archive_bytes"](members)
    TOOL["save"](original, archive)
    TOOL["save"](copied, original.read_bytes())

    readback = TOOL["read"](copied)
    exact = copied.read_bytes() == original.read_bytes() == archive
    member_hashes_match = readback["memberHashes"] == {name: TOOL["digest"](data) for name, data in members.items()}
    try:
        TOOL["save"](copied, b"replacement probe")
    except FileExistsError:
        overwrite_refused = True
    else:
        overwrite_refused = False
    unchanged = copied.read_bytes() == archive
    passed = all((exact, member_hashes_match, readback["wholeArchiveCrcPass"], overwrite_refused, unchanged))
    receipt = {"specification": "SRL31-KF-SYNTHETIC-COPY/1", "runId": "SRL31-KF-LOCAL-01",
               "operator": "/root/custody26", "environment": "Galleria Windows Codex Local; fresh workspace NTFS only",
               "started": started, "finished": TOOL["now"](), "newSourceAndTarget": True, "separateReadProcess": True,
               "bytes": readback["bytes"], "sha256": readback["sha256"], "wholeArchiveCrcPass": readback["wholeArchiveCrcPass"],
               "memberHashesMatch": member_hashes_match, "fullByteCompare": exact, "overwriteRefused": overwrite_refused,
               "targetUnchangedByCollision": unchanged, "independentPhysicalTransfer": "NOT_TESTED",
               "status": "PASS" if passed else "FAIL"}
    with (HERE / "KF-Synthetic-Copy.json").open("x", encoding="utf-8") as file:
        json.dump(receipt, file, indent=2)
    print(json.dumps(receipt))
    return passed


if __name__ == "__main__":
    raise SystemExit(0 if main() else 1)
