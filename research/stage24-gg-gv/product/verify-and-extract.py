"""Verify and extract the fixed synthetic-only Windows distribution into a new path."""

from hashlib import sha256
from pathlib import Path, PurePosixPath
import sys
from zipfile import ZipFile


EXPECTED = "0a01a3e51ee050705541787458cd501ba4e199945b42b1515308a2fecbbf1883"
ROOT = Path(__file__).resolve().parent
archive = Path(sys.argv[1]).resolve(strict=True)
target = (ROOT / sys.argv[2]).resolve()
if target.parent != ROOT or target.exists():
    raise SystemExit("Use an unused direct child of the synthetic test directory.")
data = archive.read_bytes()
if len(data) != 739620 or sha256(data).hexdigest() != EXPECTED:
    raise SystemExit("The supplied Windows ZIP differs from the fixed distribution.")
with ZipFile(archive) as package:
    entries = package.namelist()
    if len(entries) != 158 or package.testzip() is not None:
        raise SystemExit("Archive inventory or CRC mismatch.")
    assert all(not PurePosixPath(name).is_absolute() and ".." not in PurePosixPath(name).parts for name in entries)
    target.mkdir()
    package.extractall(target)
print(f"Fixed ZIP {len(data)} bytes. CRC {len(entries)}/{len(entries)}. SHA-256 {EXPECTED}.")
