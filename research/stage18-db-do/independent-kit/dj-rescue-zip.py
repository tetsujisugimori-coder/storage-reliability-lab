"""Inspect an editor rescue ZIP using Python's independent ZIP parser."""
from hashlib import sha256
from io import BytesIO
import json
import sys
from zipfile import ZipFile


def main():
    with ZipFile(BytesIO(sys.stdin.buffer.read())) as archive:
        if archive.testzip() is not None:
            raise ValueError("ZIP failed CRC.")
        names = archive.namelist()
        if len(set(names)) != len(names):
            raise ValueError("ZIP contains duplicate paths.")
        contents = json.loads(archive.read("rescue.json"))
        assert contents["format"] == "memo-nexus-editor-rescue"
        parts = []
        for row in [contents["body"], *contents["attachments"]]:
            path = row["path"]
            assert path == "body.txt" or (path.startswith("assets/") and path[7:].isdigit())
            data = archive.read(path)
            assert len(data) == row["bytes"] and sha256(data).hexdigest() == row["sha256"]
            parts.append({"path": path, "sha256": row["sha256"], "bytes": len(data), "source": row.get("source")})
        assert set(names) == {"rescue.json", *(row["path"] for row in parts)}
        print(json.dumps({
            "crcCount": len(names), "body": parts[0], "assets": parts[1:],
            "missingDisplayed": contents["missingDisplayed"],
            "editorRevision": contents["note"].get("editorRevision"),
            "revisionBasis": contents["note"].get("revisionBasis"),
            "durableRevision": contents["note"].get("durableRevision"),
            "durableRevisionFieldPresent": "durableRevision" in contents["note"],
            "legacyRevisionFieldPresent": "revision" in contents["note"],
        }))


if __name__ == "__main__":
    main()
