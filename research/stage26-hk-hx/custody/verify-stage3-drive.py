"""Materialize the connector reference from hidden terminal input and compare original bytes."""

import ctypes
import datetime as dt
import hashlib
import io
import json
import msvcrt
import ssl
import sys
import zipfile
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import urlopen


ROOT = Path(__file__).resolve().parent.parent / "stage26-custody-local"
DIGEST = "9fc7cede34122a8b90ba9f14274fee870355e3259c57e5ce48588a916719bbaf"
HEAD = "c2daa1c8b7fea04b6aac23e1e03d99225345b0aa"
TREE = "721df9b0bf74a12f4829a7cedb4efb0a8d3cbad9"
NAMES = {"core.tap", "sqlite.json", "checkout.txt", "browser.json", "stage2.txt", "stage3.txt", "versions.txt"}


def receive_reference():
    win = ctypes.WinDLL("kernel32", use_last_error=True)
    handle = ctypes.c_void_p(msvcrt.get_osfhandle(sys.stdin.fileno()))
    old = ctypes.c_uint()
    if not win.GetConsoleMode(handle, ctypes.byref(old)) or not win.SetConsoleMode(handle, old.value & ~4):
        raise RuntimeError("Secure hidden input is unavailable")
    try:
        print("HIDDEN_INPUT_READY", flush=True)
        return sys.stdin.readline().strip()
    finally:
        win.SetConsoleMode(handle, old.value)


def main():
    report = {"specification": "SRL26-HW-DRIVE-DIRECT/1", "started": dt.datetime.now(dt.timezone.utc).isoformat(),
              "certification": "GPG-DRIVE-LONG-RETENTION-002", "status": "HOLD"}
    try:
        url = receive_reference()
        parts = urlsplit(url)
        if parts.scheme != "https" or not parts.hostname or not parts.hostname.endswith(".oaiusercontent.com"):
            raise ValueError("Unexpected connector materialization origin")
        with urlopen(url, timeout=30, context=ssl.create_default_context()) as response:
            report["http"] = response.status
            data = response.read(3337)
        report["bytes"] = len(data)
        report["sha256"] = hashlib.sha256(data).hexdigest()
        report["exactMatchWithGithubOriginal"] = data == (ROOT / "artifact.zip").read_bytes()
        if len(data) != 3336 or report["sha256"] != DIGEST or not report["exactMatchWithGithubOriginal"]:
            raise ValueError("Source identity mismatch")
        restore = ROOT / "drive-isolated-restore"
        restore.mkdir(exist_ok=False)
        (ROOT / "drive-certified-artifact.zip").write_bytes(data)
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            if set(archive.namelist()) != NAMES or len(archive.namelist()) != len(NAMES) or archive.testzip():
                raise ValueError("ZIP inventory or CRC mismatch")
            report["crcPassed"] = len(NAMES)
            for name in sorted(NAMES):
                item = archive.read(name)
                p = restore / name
                with p.open("xb") as file:
                    file.write(item)
                if p.read_bytes() != item:
                    raise ValueError("Restore member mismatch")
            report["isolatedRestoreAndReadback"] = len(NAMES)
        assert (restore / "checkout.txt").read_text(encoding="utf-8").split() == [HEAD, TREE]
        report["checkoutMatches"] = True
        report["status"] = "PASS"
    except Exception as error:
        report["errorClass"] = type(error).__name__
        report["errorCauseClass"] = type(error.reason).__name__ if hasattr(error, "reason") else None
    finally:
        report["finished"] = dt.datetime.now(dt.timezone.utc).isoformat()
        with (ROOT / "drive-direct-receipt.json").open("x", encoding="utf-8") as file:
            json.dump(report, file, indent=2)
        print(json.dumps(report, indent=2))
    if report["status"] != "PASS":
        sys.exit(1)


if __name__ == "__main__":
    main()
