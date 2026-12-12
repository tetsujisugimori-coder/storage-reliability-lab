"""Hold a read-only sharing fence on one existing, dedicated Chromium LOCK file."""

import ctypes
from ctypes import wintypes
from pathlib import Path
import sys


def main():
    allowed = (Path(__file__).resolve().parent.parent / "local-only").resolve()
    lock = Path(sys.argv[1]).resolve(strict=True)
    if not lock.is_relative_to(allowed) or lock.name != "LOCK":
        raise ValueError("Expected a dedicated synthetic Chromium LOCK file.")
    if not lock.parent.name.endswith(".indexeddb.leveldb") or not lock.is_file():
        raise ValueError("Unexpected synthetic storage layout.")
    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    create = kernel.CreateFileW
    create.argtypes = (wintypes.LPCWSTR, wintypes.DWORD, wintypes.DWORD,
                       wintypes.LPVOID, wintypes.DWORD, wintypes.DWORD, wintypes.HANDLE)
    create.restype = wintypes.HANDLE
    close = kernel.CloseHandle
    close.argtypes = (wintypes.HANDLE,)
    close.restype = wintypes.BOOL
    handle = create(str(lock), 0x80000000, 1, None, 3, 0x80, None)
    if handle == ctypes.c_void_p(-1).value:
        print(f"WINERROR_{ctypes.get_last_error()}", flush=True)
        return
    try:
        print("SHARE_READ", flush=True)
        sys.stdin.readline()
    finally:
        close(handle)


if __name__ == "__main__":
    main()
