"""Windows filesystem controls for freshly generated synthetic files only."""
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
import ctypes
from ctypes import wintypes
import hashlib
import json
import os
import stat
import sys
import tempfile


@contextmanager
def exclusive_handle(path):
    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel.CreateFileW.argtypes = [wintypes.LPCWSTR, wintypes.DWORD, wintypes.DWORD,
                                   wintypes.LPVOID, wintypes.DWORD, wintypes.DWORD,
                                   wintypes.HANDLE]
    kernel.CreateFileW.restype = wintypes.HANDLE
    kernel.CloseHandle.argtypes = [wintypes.HANDLE]
    handle = kernel.CreateFileW(str(path), 0x80000000, 0, None, 3, 0x80, None)
    if handle == wintypes.HANDLE(-1).value:
        raise ctypes.WinError(ctypes.get_last_error())
    try:
        yield
    finally:
        if not kernel.CloseHandle(handle):
            raise ctypes.WinError(ctypes.get_last_error())


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main():
    if os.name != "nt":
        raise SystemExit("This test needs Windows access and sharing semantics.")
    output = Path(sys.argv[1]).resolve(strict=True)
    root = Path(tempfile.mkdtemp(prefix="ce-win-", dir=output))
    legacy, protected = root / "legacy", root / "protected"
    legacy.mkdir()
    protected.mkdir()
    old, candidate = legacy / "synthetic.md", protected / "synthetic.md"
    old.write_bytes(b"Synthetic SRL16 version 1")
    candidate.write_bytes(b"Synthetic SRL16 version 2")
    before = digest(candidate)
    old.write_bytes(b"Synthetic SRL16 old workflow")
    assert digest(candidate) == before
    records = [{"case": "distinct directory paths", "status": "PASS"}]
    candidate.chmod(stat.S_IREAD)
    try:
        try:
            with candidate.open("r+b") as handle:
                handle.write(b"unreachable")
        except PermissionError as error:
            records.append({"case": "actual file readonly write refusal", "status": "PASS",
                            "winerror": getattr(error, "winerror", None), "errno": error.errno})
        else:
            raise AssertionError("The OS allowed modifying a read-only test file.")
        assert digest(candidate) == before
    finally:
        candidate.chmod(stat.S_IREAD | stat.S_IWRITE)
    with exclusive_handle(candidate):
        try:
            candidate.read_bytes()
        except PermissionError as error:
            records.append({"case": "exclusive OS handle refuses a second open", "status": "PASS",
                            "winerror": getattr(error, "winerror", None), "errno": error.errno})
        else:
            raise AssertionError("The OS allowed a second open during the exclusive lease.")
    assert digest(candidate) == before
    moved = root / "moved-protected"
    protected.rename(moved)
    assert not candidate.exists()
    recovered = moved / candidate.name
    assert digest(recovered) == before
    records.append({"case": "old path absent, reopened moved path retains original", "status": "PASS"})
    record = {
        "specification": "SRL16-CE-OS/1", "runId": root.name, "timestamp": datetime.now(timezone.utc).isoformat(),
        "python": sys.version.split()[0], "os": str(sys.getwindowsversion()), "sha256": before,
        "scope": "dedicated filesystem, OS readonly attr and sharing; app/browser picker and ACL not covered",
        "records": records,
    }
    (root / "results.json").write_text(json.dumps(record, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(record))


if __name__ == "__main__":
    main()
