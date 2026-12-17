"""Synthetic-only media copying and independent readback."""

import argparse
from hashlib import file_digest, sha256, shake_256
import json
import os
from pathlib import Path, PurePosixPath
import shutil
import stat
from zipfile import ZIP_STORED, BadZipFile, ZipFile, ZipInfo


MEMBERS = {
    f"synthetic-{i:02}.bin": shake_256(f"SRL32-only-synthetic:{i}".encode()).digest(size)
    for i, size in enumerate((326, 32768, 112731, 243197), start=1)
}


def digest(file):
    with file.open("rb") as stream:
        return file_digest(stream, "sha256").hexdigest()


def deny_redirection(file):
    meta = file.lstat()
    flags = getattr(meta, "st_file_attributes", 0)
    if not stat.S_ISREG(meta.st_mode) or flags & (0x400 | 0x1000 | 0x40000 | 0x400000):
        raise ValueError("Media input is redirected or is not a regular file")


def build_fixture(destination):
    with ZipFile(destination, "x", compression=ZIP_STORED) as archive:
        for name, content in MEMBERS.items():
            item = ZipInfo(name, date_time=(2026, 12, 17, 0, 0, 0))
            archive.writestr(item, content, compress_type=ZIP_STORED)
    return check(destination)


def flush_new(source, destination):
    with source.open("rb") as read, destination.open("xb") as write:
        shutil.copyfileobj(read, write, 256 * 1024)
        write.flush()
        os.fsync(write.fileno())


def check(source, expected=None, restore=None):
    deny_redirection(source)
    observed = digest(source)
    if expected and observed != expected:
        raise ValueError("Whole ZIP digest mismatch")
    with ZipFile(source) as archive:
        if archive.namelist() != list(MEMBERS) or archive.testzip() is not None:
            raise ValueError("Unexpected synthetic inventory or CRC failure")
        restored = {}
        for item in archive.infolist():
            p = PurePosixPath(item.filename)
            if len(p.parts) != 1 or p.name not in MEMBERS or item.file_size != len(MEMBERS[p.name]):
                raise ValueError("Unexpected synthetic entry")
            data = archive.read(item)
            if data != MEMBERS[p.name]:
                raise ValueError("Synthetic member bytes mismatch")
            if restore is not None:
                target = restore / p.name
                with target.open("xb") as handle:
                    handle.write(data)
                    handle.flush()
                    os.fsync(handle.fileno())
                if target.read_bytes() != data:
                    raise ValueError("Restored member readback mismatch")
                restored[p.name] = sha256(data).hexdigest()
    if digest(source) != observed:
        raise ValueError("Artifact changed during readback")
    return {"status": "PASS", "bytes": source.stat().st_size, "sha256": observed, "crc": len(MEMBERS),
            "memberPayloadsReadBack": len(MEMBERS), "restoredAndReadBack": len(restored)}


def write_and_test(fixture, media_file, scratch, expected):
    check(fixture, expected)
    flush_new(fixture, media_file)
    try:
        flush_new(fixture, media_file)
    except FileExistsError:
        pass
    else:
        raise ValueError("Existing synthetic target could be overwritten")
    evidence = check(media_file, expected)
    raw = fixture.read_bytes()
    marker = MEMBERS["synthetic-01.bin"]
    offset = raw.find(marker)
    if offset < 0 or raw.find(marker, offset + 1) != -1:
        raise ValueError("Synthetic corruption location ambiguous")
    broken = scratch / "intentional-local-crc-defect.zip"
    with broken.open("xb") as handle:
        handle.write(raw[:offset] + bytes([raw[offset] ^ 1]) + raw[offset + 1:])
    try:
        check(broken)
    except (ValueError, BadZipFile):
        pass
    else:
        raise ValueError("Synthetic corrupt ZIP was accepted")
    return {**evidence, "exclusiveCreateAndOverwriteRefusal": True, "syntheticCorruptionRefusal": True}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=("build", "write", "read"))
    parser.add_argument("--fixture", type=Path)
    parser.add_argument("--media-file", type=Path)
    parser.add_argument("--scratch", type=Path)
    parser.add_argument("--sha256")
    args = parser.parse_args()
    if args.mode == "build":
        result = build_fixture(args.fixture)
    elif args.mode == "write":
        result = write_and_test(args.fixture, args.media_file, args.scratch, args.sha256)
    else:
        if args.scratch is not None:
            args.scratch.mkdir(exist_ok=False)
        result = check(args.media_file, args.sha256, args.scratch)
    print(json.dumps(result))


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, BadZipFile) as error:
        print(json.dumps({"status": "HOLD", "failureType": type(error).__name__}))
        raise SystemExit(1) from None
