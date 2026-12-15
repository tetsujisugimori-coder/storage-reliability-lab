"""Read the fixed Stage 3 Artifact and attempt log archive from GitHub."""

import datetime as dt
import hashlib
import io
import json
import ssl
import subprocess
import zipfile
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, HTTPSHandler, Request, build_opener


REPO = "tetsujisugimori-coder/storage-reliability-lab"
ATTEMPT_ENDPOINT = f"https://api.github.com/repos/{REPO}/actions/runs/48804195710/attempts/1/logs"
ARTIFACT_ENDPOINT = f"https://api.github.com/repos/{REPO}/actions/artifacts/16534685289/zip"
LIMIT = 25 * 1024 * 1024


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def now():
    return dt.datetime.now(dt.timezone.utc).isoformat()


def read_archive(endpoint, opener, token, receipt):
    request = Request(endpoint, headers={"Accept": "application/vnd.github+json",
                                        "X-GitHub-Api-Version": "2022-11-28",
                                        "User-Agent": "SRL26-stage3-audit"})
    request.add_unredirected_header("Authorization", f"Bearer {token}")
    transfer = 0
    while True:
        try:
            with opener.open(request, timeout=25) as response:
                receipt["http"].append(response.status)
                receipt["locationPresent"].append(False)
                data = response.read(LIMIT + 1)
                if len(data) > LIMIT:
                    raise ValueError("response over audit bound")
                return data
        except HTTPError as error:
            status = error.code
            location = error.headers.get("Location")
            error.close()
            receipt["http"].append(status)
            receipt["locationPresent"].append(location is not None)
            if status not in {301, 302, 303, 307, 308} or not location:
                return None
            parts = urlsplit(location)
            if parts.scheme != "https" or not parts.hostname or parts.username or parts.password or transfer == 4:
                raise ValueError("invalid redirect or redirect chain")
            transfer += 1
            request = Request(location, headers={"User-Agent": "SRL26-stage3-audit"})


def main():
    local = Path(__file__).resolve().parent.parent / "stage26-custody-local"
    local.mkdir(exist_ok=True)
    report = {"specification": "SRL26-HW-GITHUB-ACQUISITION/1", "started": now(),
              "repo": REPO, "run": 48804195710, "attempt": 1, "artifact": 16534685289,
              "retrieval": []}
    token = subprocess.check_output(["gh", "auth", "token", "--hostname", "github.com"],
                                    encoding="utf-8").strip()
    opener = build_opener(NoRedirect, HTTPSHandler(context=ssl.create_default_context()))
    for name, endpoint in (("artifact", ARTIFACT_ENDPOINT), ("run-attempt-logs", ATTEMPT_ENDPOINT)):
        row = {"kind": name, "started": now(), "http": [], "locationPresent": [], "status": "HOLD"}
        report["retrieval"].append(row)
        try:
            data = read_archive(endpoint, opener, token, row)
            if data is not None:
                row["bytes"] = len(data)
                row["sha256"] = hashlib.sha256(data).hexdigest()
                source = local / (name + ".zip")
                with source.open("xb") as file:
                    file.write(data)
                row["readbackMatch"] = source.read_bytes() == data
                with zipfile.ZipFile(io.BytesIO(data)) as archive:
                    row["crcPass"] = archive.testzip() is None
                    row["entries"] = [{"name": i.filename, "bytes": i.file_size, "crc32": f"{i.CRC:08x}"}
                                      for i in archive.infolist()]
                row["status"] = "PASS" if row["readbackMatch"] and row["crcPass"] else "FAIL"
        except (OSError, URLError, ValueError, zipfile.BadZipFile) as error:
            row["errorClass"] = type(error).__name__
            if isinstance(error, URLError):
                row["causeClass"] = type(error.reason).__name__
        row["finished"] = now()
    report["finished"] = now()
    report_path = local / "attempt-receipt.json"
    with report_path.open("x", encoding="utf-8") as file:
        json.dump(report, file, indent=2)
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
