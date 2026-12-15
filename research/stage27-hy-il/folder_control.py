"""Test process and Windows ACL boundaries in a newly created synthetic folder."""

import argparse
import csv
import ctypes
from ctypes import wintypes
from datetime import datetime, timezone
import json
from pathlib import Path
import subprocess
import sys
import tempfile


ORIGINAL = b"generation 1\n"
LATE = b"legacy writer\n"


def stamp():
    return datetime.now(timezone.utc).isoformat()


def child(path, mode):
    try:
        if mode == "append":
            kernel, handle = windows_open(path, access=4, sharing=7, disposition=4)
            try:
                write = kernel.WriteFile
                write.argtypes = (wintypes.HANDLE, wintypes.LPCVOID, wintypes.DWORD,
                                  ctypes.POINTER(wintypes.DWORD), wintypes.LPVOID)
                write.restype = wintypes.BOOL
                written = wintypes.DWORD()
                if not write(handle, ctypes.create_string_buffer(LATE), len(LATE), ctypes.byref(written), None):
                    raise ctypes.WinError(ctypes.get_last_error())
                if written.value != len(LATE):
                    raise RuntimeError("Fixture write was partial")
            finally:
                kernel.CloseHandle(handle)
        else:
            path.unlink()
        print("WRITTEN")
    except OSError as error:
        print(f"DENIED:{getattr(error, 'winerror', None)}")


def attempt(path, mode="append"):
    return subprocess.run([sys.executable, str(Path(__file__).resolve()), "--child", str(path), mode],
                          check=True, timeout=12, capture_output=True, text=True).stdout.strip()


def windows_open(path, *, access, sharing, disposition):
    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    create = kernel.CreateFileW
    create.argtypes = (wintypes.LPCWSTR, wintypes.DWORD, wintypes.DWORD, wintypes.LPVOID,
                       wintypes.DWORD, wintypes.DWORD, wintypes.HANDLE)
    create.restype = wintypes.HANDLE
    close = kernel.CloseHandle
    close.argtypes = (wintypes.HANDLE,)
    close.restype = wintypes.BOOL
    handle = create(str(path), access, sharing, None, disposition, 0x80, None)
    if handle == ctypes.c_void_p(-1).value:
        raise ctypes.WinError(ctypes.get_last_error())
    return kernel, handle


def acl(path, *args):
    run = subprocess.run(["icacls", str(path), *args], capture_output=True, timeout=12)
    if run.returncode:
        raise RuntimeError(f"ACL fixture operation failed ({run.returncode})")


def probe(outer):
    evidence = []
    root = Path(outer).resolve(strict=True)
    old, new, shared, stopped = (root / name for name in ("old", "new", "shared", "stopped"))
    for directory in (old, new, shared, stopped):
        directory.mkdir(exist_ok=False)
    note = "synthetic.txt"
    for directory in (old, new, shared, stopped):
        (directory / note).write_bytes(ORIGINAL)

    def check(name, observed, expected):
        evidence.append({"name": name, "observed": observed, "expected": expected,
                         "status": "PASS" if observed == expected else "FAIL"})

    check("separate folder observer unaffected by old writer", attempt(old / note) == "WRITTEN" and
          (new / note).read_bytes() == ORIGINAL, True)
    check("same external path lets an old process alter the new reader's bytes",
          attempt(shared / note) == "WRITTEN" and (shared / note).read_bytes() == ORIGINAL + LATE, True)

    held = stopped / note
    kernel, handle = windows_open(held, access=0x80000000, sharing=1, disposition=3)
    try:
        check("open file share mode blocks second process write", attempt(held), "DENIED:32")
        check("open file share mode blocks second process removal", attempt(held, "remove"), "DENIED:32")
        check("sibling path remains writable under file-specific share mode", attempt(stopped / "sibling.txt"), "WRITTEN")
    finally:
        if not kernel.CloseHandle(handle):
            raise ctypes.WinError(ctypes.get_last_error())
    check("releasing the handle permits the same writer", attempt(held), "WRITTEN")

    who = subprocess.run(["whoami", "/user", "/fo", "csv", "/nh"], check=True, capture_output=True, text=True)
    sid = "*" + next(csv.reader(who.stdout.splitlines()))[1]
    if not sid.startswith("*S-1-"):
        raise RuntimeError("Cannot confirm synthetic ACL principal")
    modified = []
    try:
        acl(held, "/deny", sid + ":(WD,AD,DE)")
        modified.append(held)
        acl(stopped, "/deny", sid + ":(WD,AD,DC)")
        modified.append(stopped)
        check("ACL blocks writes to existing file", attempt(held), "DENIED:5")
        check("ACL blocks new file in the stopped folder", attempt(stopped / "not-created.txt"), "DENIED:5")
        check("ACL blocks removal from second process", attempt(held, "remove"), "DENIED:5")
        check("old process may still write to an independently allowed folder", attempt(old / "elsewhere.txt"), "WRITTEN")
    finally:
        for fixture in reversed(modified):
            acl(fixture, "/remove:d", sid)
    check("removal of test-only denial restores fixture writability", attempt(stopped / "after.txt"), "WRITTEN")
    check("new isolated fixture remains byte-for-byte unchanged", (new / note).read_bytes() == ORIGINAL, True)
    return evidence


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("receipt", type=Path)
    args = p.parse_args()
    started = stamp()
    with tempfile.TemporaryDirectory(prefix="srl27-folder-", dir=args.receipt.parent.resolve()) as sandbox:
        result = probe(sandbox)
    receipt = {"specification": "SRL27-IF-FOLDER/1", "start": started, "end": stamp(),
               "scope": "Windows NTFS, synthetic fixture, second OS process, same Windows principal",
               "limitations": ["No native browser folder handle was registered", "No whole-client or remote stop",
                               "No privilege escalation or owner changing ACL during the measured interval"], "results": result}
    with args.receipt.open("x", encoding="utf-8") as file:
        json.dump(receipt, file, indent=2)
    passed = sum(x["status"] == "PASS" for x in result)
    print(passed, "/", len(result))
    return int(passed != len(result))


if __name__ == "__main__":
    if len(sys.argv) == 4 and sys.argv[1] == "--child":
        child(Path(sys.argv[2]), sys.argv[3])
    else:
        sys.exit(main())
