"""Measure one explicitly supplied local MP4 and append no data to the source."""

import argparse
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import struct


def boxes(file, start, end):
    offset = start
    while offset + 8 <= end:
        file.seek(offset)
        size, tag = struct.unpack(">I4s", file.read(8))
        header = 8
        if size == 1:
            size, = struct.unpack(">Q", file.read(8))
            header = 16
        elif size == 0:
            size = end - offset
        if size < header or offset + size > end:
            raise ValueError("Invalid ISO base media box bounds")
        yield tag, offset + header, offset + size
        offset += size


def duration_seconds(file, length):
    for tag, start, end in boxes(file, 0, length):
        if tag != b"moov":
            continue
        for nested, header, limit in boxes(file, start, end):
            if nested != b"mvhd":
                continue
            file.seek(header)
            version, = file.read(1)
            if version == 0:
                needed, layout = 20, ">12xII"
            elif version == 1:
                needed, layout = 32, ">20xIQ"
            else:
                return None
            if limit - header < needed:
                raise ValueError("Truncated movie header")
            file.seek(header)
            scale, duration = struct.unpack(layout, file.read(needed))
            if scale and duration != int.from_bytes(b"\xff" * (4 if version == 0 else 8)):
                return duration / scale
            return None
    return None


def measure(path):
    initial = path.stat()
    with path.open("rb") as file:
        sha256 = hashlib.file_digest(file, "sha256").hexdigest()
        duration = duration_seconds(file, initial.st_size)
    finish = path.stat()
    if (initial.st_size, initial.st_mtime_ns, initial.st_ino) != (finish.st_size, finish.st_mtime_ns, finish.st_ino):
        raise ValueError("Recording changed while being read")
    return {"status": "ACQUIRED", "acquiredAt": datetime.now(timezone.utc).astimezone().isoformat(),
            "route": "owner-explicit-local-file", "bytes": initial.st_size, "sha256": sha256,
            "containerDurationSeconds": duration, "durationSource": "MP4 moov/mvhd"}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("recording", type=Path)
    parser.add_argument("new_private_receipt", type=Path)
    args = parser.parse_args()
    try:
        receipt = measure(args.recording)
        with args.new_private_receipt.open("x", encoding="utf-8") as target:
            json.dump(receipt, target, indent=2)
            target.write("\n")
    except (OSError, ValueError, struct.error):
        parser.exit(1, "Recording metadata could not be confirmed. Check the supplied file and receipt destination.\n")


if __name__ == "__main__":
    main()
