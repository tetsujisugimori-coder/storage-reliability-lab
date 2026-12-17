import argparse
from functools import partial
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import os
from pathlib import Path
import subprocess
import sys
import time
import uuid


class LabHandler(BaseHTTPRequestHandler):
    def __init__(self, page, *args, **kwargs):
        self.page = page
        super().__init__(*args, **kwargs)

    def do_GET(self):
        address, port = self.server.server_address
        if self.headers.get("Host") != f"{address}:{port}" or self.path != "/":
            self.send_error(404)
            return
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(self.page)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy", "default-src 'none'; script-src 'unsafe-inline'; "
                         "style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
        self.end_headers()
        self.wfile.write(self.page)
        self.server.served = True

    def log_message(self, *_):
        pass


def main():
    parser = argparse.ArgumentParser(description="Launch the dedicated SRL32 synthetic laboratory.")
    parser.add_argument("--smoke", action="store_true", help="Verify dedicated Edge and loopback serving without opening a window.")
    smoke = parser.parse_args().smoke
    root = Path(__file__).resolve().parent
    edge = next((p / "Microsoft/Edge/Application/msedge.exe" for p in (
        Path(os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)")),
        Path(os.environ.get("ProgramFiles", r"C:\Program Files")),
    ) if (p / "Microsoft/Edge/Application/msedge.exe").is_file()), None)
    if edge is None:
        raise SystemExit("Microsoft Edge was not found. Open SRL32-Owner-Static.html.")
    page = (root / "Storage-Lab-32.html").read_bytes()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(LabHandler, page)) as server:
        server.served = False
        url = f"http://127.0.0.1:{server.server_port}/"
        profile = root / "srl32-synthetic-profiles" / str(uuid.uuid4())
        profile.mkdir(parents=True, exist_ok=False)
        mode = ["--headless", "--disable-gpu", "--dump-dom"] if smoke else ["--new-window"]
        args = [str(edge), f"--user-data-dir={profile}", "--no-first-run", "--disable-background-mode",
                "--disable-background-networking", "--disable-sync", *mode, url]
        startup = subprocess.STARTUPINFO()
        try:
            with subprocess.Popen(args, startupinfo=startup, stdout=subprocess.DEVNULL if smoke else None,
                                  stderr=subprocess.DEVNULL if smoke else None) as browser:
                server.timeout = 0.5
                deadline = time.monotonic() + 25 if smoke else None
                if not smoke:
                    print("SRL32 synthetic laboratory. Close this Edge window to stop the local server.", flush=True)
                while browser.poll() is None:
                    if deadline is not None and time.monotonic() >= deadline:
                        browser.terminate()
                        raise SystemExit("Dedicated Edge smoke timeout.")
                    server.handle_request()
                if browser.returncode != 0:
                    raise SystemExit("The dedicated Edge window exited with an error.")
                if smoke:
                    if not server.served:
                        raise SystemExit("The dedicated page was not requested.")
                    print("SRL32 dedicated Edge and loopback smoke PASS")
        except KeyboardInterrupt:
            print("Close the dedicated Edge window to finish.", file=sys.stderr)


if __name__ == "__main__":
    main()
