"""Observe Windows write exclusion against a new, single-file synthetic source."""
from argparse import ArgumentParser
from contextlib import contextmanager
import ctypes
from ctypes import wintypes
from datetime import datetime, timezone
from hashlib import sha256
import json
import os
from pathlib import Path
import platform
import subprocess
import sys
from uuid import uuid4


if os.name == "nt":
    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    create_file = kernel.CreateFileW
    create_file.argtypes = [
        wintypes.LPCWSTR, wintypes.DWORD, wintypes.DWORD, wintypes.LPVOID,
        wintypes.DWORD, wintypes.DWORD, wintypes.HANDLE,
    ]
    create_file.restype = wintypes.HANDLE
    close_handle = kernel.CloseHandle
    close_handle.argtypes = [wintypes.HANDLE]
    close_handle.restype = wintypes.BOOL
    move_file = kernel.MoveFileExW
    move_file.argtypes = [wintypes.LPCWSTR, wintypes.LPCWSTR, wintypes.DWORD]
    move_file.restype = wintypes.BOOL

READ = 0x80000000
WRITE = 0x40000000
SHARE_READ = 1
SHARE_WRITE = 2
SHARE_DELETE = 4
OPEN_EXISTING = 3
SHARING_VIOLATION = 32
INVALID_HANDLE = ctypes.c_void_p(-1).value
SYNTHETIC_MARKER = b"SRL17 synthetic source; no real data\n"


@contextmanager
def opened(path, access, share):
    handle = create_file(str(path), access, share, None, OPEN_EXISTING, 0x80, None)
    if handle == INVALID_HANDLE:
        raise ctypes.WinError(ctypes.get_last_error())
    try:
        yield handle
    finally:
        if not close_handle(handle):
            raise ctypes.WinError(ctypes.get_last_error())


def require_synthetic(source):
    if not source.is_file() or source.is_symlink() or source.is_junction():
        raise ValueError("Synthetic fixture is missing or is a link.")
    with source.open("rb") as stream:
        if stream.read(len(SYNTHETIC_MARKER)) != SYNTHETIC_MARKER:
            raise ValueError("Fixture is outside the synthetic test contract.")


def worker(action, root):
    source = root / "synthetic-source.bin"
    require_synthetic(source)
    if action == "crash":
        with opened(source, READ, SHARE_READ):
            print("stop-held", flush=True)
            if sys.stdin.readline() == "crash\n":
                os._exit(73)
        return
    try:
        if action == "write":
            with opened(source, WRITE, SHARE_READ | SHARE_WRITE | SHARE_DELETE):
                pass
        else:
            # An OS rename requests delete access. This is a synthetic file.
            alternate = root / "synthetic-renamed.bin"
            if not move_file(str(source), str(alternate), 0):
                raise ctypes.WinError(ctypes.get_last_error())
            if not move_file(str(alternate), str(source), 0):
                raise ctypes.WinError(ctypes.get_last_error())
    except OSError as error:
        print(json.dumps({"winerror": error.winerror}))
    else:
        print(json.dumps({"winerror": 0}))


def now():
    return datetime.now(timezone.utc).isoformat()


def run(evidence):
    evidence.mkdir()
    root = evidence / "fixture"
    root.mkdir()
    source = root / "synthetic-source.bin"
    source.write_bytes(SYNTHETIC_MARKER + b"first generation\n")
    original = sha256(source.read_bytes()).hexdigest()
    report = {
        "schema": "SRL17-WIN32-SOURCE-STOP/1", "runId": uuid4().hex,
        "utcStarted": now(), "os": platform.platform(), "python": platform.python_version(),
        "sourceFileSha256": original, "cases": [],
    }
    ticket = None

    def observe(action):
        result = subprocess.run(
            [sys.executable, __file__, "--worker", action, str(root)],
            capture_output=True, text=True, check=True, timeout=10,
        )
        return json.loads(result.stdout)["winerror"]

    def record(case, actual, expected):
        report["cases"].append({
            "id": case, "actual": actual, "expected": expected,
            "status": "PASS" if actual == expected else "FAIL", "utc": now(),
        })

    try:
        record("ungated-direct-writer-can-open", observe("write"), 0)
        record("ungated-rename-can-open", observe("rename"), 0)
        with opened(source, WRITE, SHARE_READ | SHARE_WRITE | SHARE_DELETE):
            try:
                with opened(source, READ, SHARE_READ):
                    code = 0
            except OSError as error:
                code = error.winerror
            record("preexisting-writer-prevents-stop", code, SHARING_VIOLATION)
        with opened(source, READ, SHARE_READ):
            ticket = uuid4().hex
            record("independent-direct-writer-denied", observe("write"), SHARING_VIOLATION)
            record("independent-rename-denied", observe("rename"), SHARING_VIOLATION)
            snapshot = source.read_bytes()
            with (root / "archived.bin").open("xb") as archive:
                archive.write(snapshot)
                archive.flush()
                os.fsync(archive.fileno())
            record("independent-write-denied-after-final-read", observe("write"), SHARING_VIOLATION)
            record("archive-readback", sha256((root / "archived.bin").read_bytes()).hexdigest(), original)
        record("writer-can-open-after-release", observe("write"), 0)

        with subprocess.Popen(
            [sys.executable, __file__, "--worker", "crash", str(root)],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
        ) as holder:
            try:
                # Competing processes run while this process still holds the handle.
                if holder.stdout.readline().strip() != "stop-held":
                    raise RuntimeError("Synthetic holder did not start.")
                record("independent-writer-denied-before-holder-crash", observe("write"), SHARING_VIOLATION)
                holder.communicate("crash\n", timeout=10)
                record("intentional-holder-crash", holder.returncode, 73)
            finally:
                if holder.poll() is None:
                    holder.kill()
                    holder.communicate()

        record("writer-can-open-after-holder-crash", observe("write"), 0)
        with source.open("ab") as writer:
            writer.write(b"late synthetic draft\n")
        record("original-archive-unchanged-after-late-write",
               sha256((root / "archived.bin").read_bytes()).hexdigest(), original)
        record("late-change-visible-in-source", sha256(source.read_bytes()).hexdigest() != original, True)
    except Exception as error:
        report["error"] = type(error).__name__
        raise
    finally:
        report["stopReceipt"] = {
            "id": ticket, "status": "released", "scope": "one synthetic file",
            "eligibleForCutover": False,
        }
        report["utcFinished"] = now()
        with (evidence / "windows-source-stop.json").open("x", encoding="utf-8") as output:
            json.dump(report, output, indent=2)
            output.write("\n")
    return 1 if any(case["status"] == "FAIL" for case in report["cases"]) else 0


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--worker", choices=["write", "rename", "crash"], help="internal fixture process")
    parser.add_argument("directory", type=Path, help="new evidence directory for the synthetic trial")
    args = parser.parse_args()
    if os.name != "nt":
        parser.error("This probe requires Windows Win32 file sharing.")
    if args.worker:
        worker(args.worker, args.directory)
    else:
        sys.exit(run(args.directory))
