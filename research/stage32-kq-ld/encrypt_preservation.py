"""Create separate encrypted preservation objects on a bound local volume."""

import argparse
import getpass
import hashlib
import io
import json
import os
from pathlib import Path
import subprocess
import sys
import warnings
from zipfile import ZipFile


SEVEN_ZIP = Path(r"C:\Program Files\7-Zip\7z.exe")


def digest_bytes(contents):
    return hashlib.sha256(contents).hexdigest()


def audit_source(contents, source):
    if len(contents) != source["bytes"] or digest_bytes(contents) != source["sha256"]:
        raise RuntimeError("Source differs from the approved length or digest")
    if source["kind"] == "zip":
        with ZipFile(io.BytesIO(contents)) as archive:
            if len(archive.infolist()) != source["crc"] or archive.testzip() is not None:
                raise RuntimeError("Source ZIP CRC failed")
    elif not isinstance(json.loads(contents), dict):
        raise RuntimeError("Historical JSON is invalid")


def seven_zip(arguments, folder, secret=None):
    data = (secret + "\n").encode("ascii") if secret is not None else b""
    return subprocess.run([str(SEVEN_ZIP), *arguments], input=data, stdout=subprocess.PIPE,
                          stderr=subprocess.PIPE, cwd=folder, check=False, timeout=180)


def verify_archive(destination, source, secret):
    listing = seven_zip(["l", "-slt", destination.name], destination.parent, secret)
    if listing.returncode or b"7zAES" not in listing.stdout or b"Encrypted = +" not in listing.stdout:
        raise RuntimeError("Archive encryption could not be verified")
    no_secret = seven_zip(["l", destination.name], destination.parent)
    if not no_secret.returncode or Path(source["path"]).name.encode("utf-8") in no_secret.stdout:
        raise RuntimeError("Archive header did not require the recovery secret")
    if seven_zip(["t", "-bso0", "-bsp0", destination.name], destination.parent, secret).returncode:
        raise RuntimeError("Encrypted archive integrity test failed")
    decoded = seven_zip(["x", "-so", "-bso0", "-bsp0", destination.name],
                        destination.parent, secret)
    if decoded.returncode:
        raise RuntimeError("Archive readback failed")
    audit_source(decoded.stdout, source)
    return {
        "archive": destination.name,
        "encryptedBytes": destination.stat().st_size,
        "encryptedSha256": digest_bytes(destination.read_bytes()),
        "identicalToApprovedSource": True,
        "sourceZipCRC": source.get("crc"),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("specification", type=Path)
    parser.add_argument("destination", type=Path)
    parser.add_argument("--verify-only", action="store_true")
    args = parser.parse_args()
    if not sys.stdin.isatty() or not SEVEN_ZIP.is_file():
        raise SystemExit("The owner console and installed 7-Zip are required.")

    receipt = json.loads(args.specification.read_text(encoding="utf-8-sig"))
    sources = receipt["sources"]
    if [source["archive"] for source in sources] != ["generation-current.7z", "generation-historical.7z"]:
        raise SystemExit("Unexpected preservation plan.")
    if not args.verify_only:
        if args.destination.exists():
            raise SystemExit("A directory already exists. No files were changed.")
        for source in sources:
            path = Path(source["path"])
            if path.is_symlink() or not path.is_file():
                raise SystemExit("A source is unavailable.")
            audit_source(path.read_bytes(), source)

    warnings.simplefilter("error", getpass.GetPassWarning)
    key = getpass.getpass("Recovery passphrase (stored separately by owner): ")
    if len(key) < 24 or not key.isascii() or not key.isprintable() or key.strip() != key:
        raise SystemExit("Use at least 24 printable ASCII characters without surrounding spaces.")
    if not args.verify_only and key != getpass.getpass("Repeat recovery passphrase: "):
        raise SystemExit("Passphrases did not match.")
    if not args.verify_only:
        args.destination.mkdir(exist_ok=False)

    checks = []
    for source in sources:
        destination = args.destination / source["archive"]
        if not args.verify_only:
            if destination.exists():
                raise SystemExit("An archive already exists. No replacement was attempted.")
            result = seven_zip(["a", "-t7z", "-mhe=on", "-mx=0", "-p", "-bso0", "-bsp0",
                                destination.name, source["path"]], destination.parent, key)
            if result.returncode:
                raise RuntimeError("Encrypted write failed")
            with destination.open("r+b") as archive:
                os.fsync(archive.fileno())
        checks.append(verify_archive(destination, source, key))
        if not args.verify_only:
            audit_source(Path(source["path"]).read_bytes(), source)
    print(json.dumps({"status": "PASS", "readback": checks}, indent=2))


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print(f"STOP ({type(error).__name__}). Preserve any new encrypted output for review.", file=sys.stderr)
        raise SystemExit(1)
