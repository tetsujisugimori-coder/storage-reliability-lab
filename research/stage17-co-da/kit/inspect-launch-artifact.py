"""Read static evidence from one owner-approved Windows launch artifact."""

import argparse
import contextlib
import ctypes
from ctypes import wintypes
from datetime import datetime, timezone
import hashlib
import ipaddress
import json
import msvcrt
import ntpath
import os
from pathlib import Path
import re
import stat
import sys
from urllib.parse import urlsplit


APPROVAL_FORMAT = "SRL17-CO-LAUNCH-INVENTORY/1"
ARTIFACT_LIMIT = 1024 * 1024
APPROVAL_LIMIT = 8 * 1024
REPARSE_POINT = 0x400
SUPPORTED_EXTENSIONS = {".lnk", ".url", ".cmd", ".ps1"}
APPROVAL_FIELDS = {"format", "operation", "approvalId", "artifactPath", "issuedAt", "expiresAt"}
URL_PATTERN = re.compile(r"""https?://[^\s\x00-\x1f"'<>\\]+""", re.IGNORECASE)
LINK_HEADER = bytes.fromhex("4c000000 0114020000000000c000000000000046")


class InspectionError(ValueError):
    pass


def windows_path(value):
    if not isinstance(value, str) or not re.match(r"^[A-Za-z]:\\", value):
        raise InspectionError("LOCAL_ABSOLUTE_PATH_REQUIRED")
    parts = value[3:].split("\\")
    if any(not part or part in {".", ".."} or ntpath.isreserved(part) for part in parts):
        raise InspectionError("NONCANONICAL_PATH")
    if re.search(r'[:<>"|?*/\x00-\x1f]', value[2:]):
        raise InspectionError("NONCANONICAL_PATH")
    return Path(value)


def reject_reparse_points(path):
    for part in [*reversed(path.parents), path]:
        metadata = part.lstat()
        if metadata.st_file_attributes & REPARSE_POINT:
            raise InspectionError("REPARSE_PATH_REFUSED")
    if not stat.S_ISREG(metadata.st_mode):
        raise InspectionError("REGULAR_FILE_REQUIRED")


@contextlib.contextmanager
def approved_file(path):
    """Hold the one resolved file open for reads with deny-write/delete sharing."""
    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel.GetDriveTypeW.argtypes = [wintypes.LPCWSTR]
    kernel.GetDriveTypeW.restype = wintypes.UINT
    if kernel.GetDriveTypeW(path.anchor) != 3:  # DRIVE_FIXED
        raise InspectionError("FIXED_LOCAL_VOLUME_REQUIRED")
    reject_reparse_points(path)
    create = kernel.CreateFileW
    create.argtypes = [
        wintypes.LPCWSTR, wintypes.DWORD, wintypes.DWORD, ctypes.c_void_p,
        wintypes.DWORD, wintypes.DWORD, wintypes.HANDLE,
    ]
    create.restype = wintypes.HANDLE
    kernel.CloseHandle.argtypes = [wintypes.HANDLE]
    kernel.CloseHandle.restype = wintypes.BOOL
    # GENERIC_READ, FILE_SHARE_READ, OPEN_EXISTING, FILE_FLAG_OPEN_REPARSE_POINT
    handle = create(str(path), 0x80000000, 0x1, None, 3, 0x00200000, None)
    if handle == ctypes.c_void_p(-1).value:
        raise InspectionError("READ_HANDLE_UNAVAILABLE")
    try:
        resolve = kernel.GetFinalPathNameByHandleW
        resolve.argtypes = [wintypes.HANDLE, wintypes.LPWSTR, wintypes.DWORD, wintypes.DWORD]
        resolve.restype = wintypes.DWORD
        final_name = ctypes.create_unicode_buffer(32768)
        length = resolve(handle, final_name, len(final_name), 0)
        expected_name = "\\\\?\\" + str(path)
        if not 0 < length < len(final_name) or ntpath.normcase(final_name.value) != ntpath.normcase(expected_name):
            raise InspectionError("RESOLVED_PATH_MISMATCH")
        fd = msvcrt.open_osfhandle(handle, os.O_RDONLY | os.O_BINARY)
        handle = None  # The Python file owns the handle after open_osfhandle.
        with os.fdopen(fd, "rb") as stream:
            identity = os.fstat(stream.fileno())
            if not stat.S_ISREG(identity.st_mode) or identity.st_file_attributes & REPARSE_POINT:
                raise InspectionError("REGULAR_FILE_REQUIRED")
            if identity.st_nlink != 1:
                raise InspectionError("HARD_LINK_REFUSED")
            yield stream
    finally:
        if handle is not None:
            kernel.CloseHandle(handle)


def read_bounded(path, limit):
    with approved_file(path) as source:
        data = source.read(limit + 1)
    if len(data) > limit:
        raise InspectionError("FILE_LIMIT_EXCEEDED")
    return data


def unique_object(pairs):
    if len({key for key, _ in pairs}) != len(pairs):
        raise InspectionError("DUPLICATE_APPROVAL_FIELD")
    return dict(pairs)


def parse_time(value):
    try:
        clock = datetime.fromisoformat(value)
        if clock.tzinfo is not None:
            return clock
    except (TypeError, ValueError):
        pass
    raise InspectionError("APPROVAL_TIMESTAMP_INVALID")


def load_approval(path_argument):
    path = windows_path(path_argument)
    if path.suffix.lower() != ".json":
        raise InspectionError("APPROVAL_JSON_REQUIRED")
    data = read_bounded(path, APPROVAL_LIMIT)
    record = json.loads(data.decode("utf-8-sig"), object_pairs_hook=unique_object)
    if not isinstance(record, dict) or not APPROVAL_FIELDS <= record.keys() <= APPROVAL_FIELDS | {"expectedSha256"}:
        raise InspectionError("APPROVAL_FIELDS_INVALID")
    if record["format"] != APPROVAL_FORMAT or record["operation"] != "read-static-launch-metadata":
        raise InspectionError("APPROVAL_OPERATION_INVALID")
    approval_id = record["approvalId"]
    if not isinstance(approval_id, str) or not re.fullmatch(r"[A-Za-z0-9_-]{1,80}", approval_id):
        raise InspectionError("APPROVAL_ID_INVALID")
    require_current_approval(record)
    expected = record.get("expectedSha256")
    if expected is not None and not (isinstance(expected, str) and re.fullmatch(r"[a-fA-F0-9]{64}", expected)):
        raise InspectionError("APPROVAL_DIGEST_INVALID")
    return record, hashlib.sha256(data).hexdigest()


def require_current_approval(record):
    issued = parse_time(record["issuedAt"])
    expires = parse_time(record["expiresAt"])
    if not issued <= datetime.now(timezone.utc) < expires:
        raise InspectionError("APPROVAL_OUTSIDE_VALID_TIME")


def safe_origin(text):
    try:
        url = urlsplit(text)
        hostname, port = url.hostname, url.port
        if not hostname:
            return None
        if ":" in hostname:
            hostname = "[" + ipaddress.IPv6Address(hostname).compressed + "]"
        elif not re.fullmatch(r"[a-z0-9][a-z0-9.\-]*", hostname):
            return None
    except ValueError:
        return None
    default_port = 443 if url.scheme == "https" else 80
    suffix = f":{port}" if port is not None and port != default_port else ""
    return f"{url.scheme}://{hostname}{suffix}"


def decode_artifact(raw, suffix):
    if suffix == ".lnk":
        if not raw.startswith(LINK_HEADER) or len(raw) < 76:
            raise InspectionError("SHELL_LINK_HEADER_INVALID")
        # Static string candidates only. A ShellLink resolver may follow a link.
        return [
            raw.decode("latin-1"),
            raw.decode("utf-16-le", errors="replace"),
            raw[1:].decode("utf-16-le", errors="replace"),
        ]
    if raw.startswith((b"\xff\xfe", b"\xfe\xff")):
        source = raw.decode("utf-16")
    else:
        source = raw.decode("utf-8-sig", errors="replace")
    if suffix == ".url":
        if not re.search(r"(?im)^[ \t]*\[InternetShortcut\][ \t]*\r?$", source):
            raise InspectionError("INTERNET_SHORTCUT_HEADER_INVALID")
        return re.findall(r"(?im)^[ \t]*URL[ \t]*=[ \t]*([^\r\n]+)", source)
    return [source]


def inspect(approval_argument):
    record, approval_sha = load_approval(approval_argument)
    path = windows_path(record["artifactPath"])
    suffix = path.suffix.lower()
    if suffix not in SUPPORTED_EXTENSIONS:
        raise InspectionError("LAUNCH_ARTIFACT_EXTENSION_UNSUPPORTED")
    require_current_approval(record)
    raw = read_bounded(path, ARTIFACT_LIMIT)
    require_current_approval(record)
    digest = hashlib.sha256(raw).hexdigest()
    expected = record.get("expectedSha256")
    if expected is not None and expected.lower() != digest:
        raise InspectionError("APPROVED_ARTIFACT_DIGEST_MISMATCH")
    text_candidates = decode_artifact(raw, suffix)
    origins = {
        safe_origin(match.group())
        for text in text_candidates
        for match in URL_PATTERN.finditer(text)
    }
    browsers = {
        label
        for display_name, label in (("msedge", "Edge"), ("chrome", "Chrome"), ("firefox", "Firefox"))
        if any(re.search(rf"(?i)(?<![a-z0-9-]){display_name}(?:\.exe)?(?![a-z0-9-])", t) for t in text_candidates)
    }
    return {
        "format": "SRL17-CO-LAUNCH-OBSERVATION/1",
        "status": "OBSERVED_STATIC_FILE",
        "approvalId": record["approvalId"],
        "approvalSha256": approval_sha,
        "observedAtUtc": datetime.now(timezone.utc).isoformat(),
        "artifactType": suffix,
        "bytes": len(raw),
        "sha256": digest,
        "approvedDigestBound": expected is not None,
        "originCandidates": sorted(origin for origin in origins if origin),
        "browserReferences": sorted(browsers),
        "userDataDirFlagReferenced": any("--user-data-dir" in t.lower() for t in text_candidates),
        "profileDirFlagReferenced": any("--profile-directory" in t.lower() for t in text_candidates),
        "effectiveActiveVersion": "UNKNOWN",
        "effectiveActiveProfile": "UNKNOWN",
        "effectiveStores": "UNKNOWN",
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--approval", required=True, help="Absolute local path to the owner-approved CO record.")
    args = parser.parse_args()
    try:
        result = inspect(args.approval)
    except InspectionError as error:
        print(json.dumps({"status": "HOLD", "reason": str(error)}))
        return 2
    except (OSError, ValueError, OverflowError):
        print(json.dumps({"status": "HOLD", "reason": "READ_OR_APPROVAL_FORMAT_FAILED"}))
        return 2
    print(json.dumps(result, ensure_ascii=True, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
