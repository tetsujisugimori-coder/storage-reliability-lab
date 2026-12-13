"""Observe and close only the visible Edge window started by this trial launcher."""
import argparse
import ctypes
from ctypes import wintypes
from datetime import datetime, timezone
from hashlib import sha256
import json
import os
from pathlib import Path
import platform
import re
import subprocess
import sys
import time
from zipfile import ZipFile


class ProcessEntry(ctypes.Structure):
    _fields_ = [
        ("size", wintypes.DWORD), ("usage", wintypes.DWORD), ("pid", wintypes.DWORD),
        ("heap", ctypes.c_size_t), ("module", wintypes.DWORD), ("threads", wintypes.DWORD),
        ("parent", wintypes.DWORD), ("priority", wintypes.LONG), ("flags", wintypes.DWORD),
        ("name", wintypes.WCHAR * 260),
    ]


def edge_children(parent):
    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel.CreateToolhelp32Snapshot.argtypes = [wintypes.DWORD, wintypes.DWORD]
    kernel.CreateToolhelp32Snapshot.restype = wintypes.HANDLE
    kernel.CloseHandle.argtypes = [wintypes.HANDLE]
    for name in ("Process32FirstW", "Process32NextW"):
        function = getattr(kernel, name)
        function.argtypes = [wintypes.HANDLE, ctypes.POINTER(ProcessEntry)]
        function.restype = wintypes.BOOL
    handle = kernel.CreateToolhelp32Snapshot(2, 0)
    if handle == ctypes.c_void_p(-1).value:
        raise ctypes.WinError(ctypes.get_last_error())
    try:
        entry = ProcessEntry()
        entry.size = ctypes.sizeof(entry)
        ok = kernel.Process32FirstW(handle, ctypes.byref(entry))
        processes = []
        while ok:
            processes.append((entry.parent, entry.pid, entry.name.casefold()))
            ok = kernel.Process32NextW(handle, ctypes.byref(entry))
        descendants = {parent}
        while True:
            extended = descendants | {pid for owner, pid, _ in processes if owner in descendants}
            if extended == descendants:
                break
            descendants = extended
        return {pid for _, pid, name in processes if pid in descendants and name == "msedge.exe"}
    finally:
        kernel.CloseHandle(handle)


def owned_windows(children):
    ui = ctypes.WinDLL("user32", use_last_error=True)
    callback_type = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
    ui.EnumWindows.argtypes = [callback_type, wintypes.LPARAM]
    ui.GetWindowThreadProcessId.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.DWORD)]
    ui.GetClassNameW.argtypes = [wintypes.HWND, wintypes.LPWSTR, ctypes.c_int]
    ui.GetWindowTextW.argtypes = [wintypes.HWND, wintypes.LPWSTR, ctypes.c_int]
    ui.IsWindowVisible.argtypes = [wintypes.HWND]
    result = []

    @callback_type
    def inspect(window, _):
        pid = wintypes.DWORD()
        ui.GetWindowThreadProcessId(window, ctypes.byref(pid))
        if pid.value in children and ui.IsWindowVisible(window):
            klass = ctypes.create_unicode_buffer(128)
            title = ctypes.create_unicode_buffer(256)
            ui.GetClassNameW(window, klass, len(klass))
            ui.GetWindowTextW(window, title, len(title))
            if klass.value.startswith("Chrome_WidgetWin"):
                result.append((window, pid.value, title.value))
        return True

    ui.EnumWindows(inspect, 0)
    return result


def close_owned_windows(launcher):
    ui = ctypes.WinDLL("user32", use_last_error=True)
    ui.PostMessageW.argtypes = [wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM]
    for window, _, _ in owned_windows(edge_children(launcher.pid)):
        ui.PostMessageW(window, 0x0010, 0, 0)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("package", type=Path)
    parser.add_argument("evidence", type=Path)
    parser.add_argument("entry", choices=("editor", "migration", "rescue"))
    parser.add_argument("--identity", nargs=3, required=True, metavar=("HEAD", "TREE", "SHA256"))
    options = parser.parse_args()
    package_sha256 = sha256(options.package.read_bytes()).hexdigest()
    expected_commit, expected_tree, expected_sha = options.identity
    if package_sha256 != expected_sha:
        raise SystemExit("Package digest mismatch")
    evidence = options.evidence.resolve()
    evidence.mkdir()
    trial = evidence / "synthetic-trial"
    trial.mkdir()
    with ZipFile(options.package) as package:
        if package.testzip() is not None:
            raise ValueError("Package CRC failed.")
        package.extractall(trial)
    release = json.loads((trial / "memo-protected-release.json").read_bytes())
    if (release["commit"], release["tree"]) != (expected_commit, expected_tree):
        raise ValueError("Package Git identity mismatch.")
    relative = {
        "editor": "index.html", "migration": "backup-workspace/cycle17-migration.html",
        "rescue": "backup-workspace/trial-rescue.html",
    }[options.entry]
    expected_title = re.search(r"<title>(.*?)</title>", (trial / "app" / relative).read_text(encoding="utf-8")).group(1)
    if not expected_title:
        raise ValueError("The fixed entry page lacks a title.")
    report = {"spec": "SRL23-GA-CMD/1", "runId": evidence.name,
              "started": datetime.now(timezone.utc).isoformat(), "commit": release["commit"],
              "tree": release["tree"], "packageSha256": package_sha256,
              "entry": options.entry, "expectedPage": relative, "expectedTitle": expected_title,
              "os": platform.platform(), "python": platform.python_version(), "status": "HOLD"}
    with (evidence / "launcher.log").open("w", encoding="utf-8") as log:
        entry = [] if options.entry == "editor" else ["--" + options.entry]
        launcher = subprocess.Popen([os.environ["ComSpec"], "/d", "/c", "START-MEMO-WINDOWS-23.cmd", *entry],
                                    cwd=trial, stdout=log, stderr=subprocess.STDOUT)
        try:
            deadline = time.monotonic() + 20
            while time.monotonic() < deadline and launcher.poll() is None:
                for _, pid, title in owned_windows(edge_children(launcher.pid)):
                    if expected_title in title:
                        report["visibleWindowTitle"] = title
                        report["browserPid"] = pid
                        break
                if report.get("browserPid"):
                    break
                time.sleep(0.25)
            report["dedicatedProfile"] = (trial / "sr23-protected-runtime" / "edge-profile").is_dir()
        finally:
            if launcher.poll() is None:
                close_owned_windows(launcher)
            try:
                report["launcherExit"] = launcher.wait(timeout=10)
            except subprocess.TimeoutExpired:
                report["launcherExit"] = "timeout"
                # The process handle belongs to this synthetic launcher only.
                launcher.terminate()
                launcher.wait(timeout=5)
    if report.get("browserPid") and report["launcherExit"] == 0 and report["dedicatedProfile"]:
        report["status"] = "PASS"
    report["finished"] = datetime.now(timezone.utc).isoformat()
    (evidence / "visible-window.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report))
    return 0 if report["status"] == "PASS" else 1


if __name__ == "__main__":
    raise SystemExit(main())
