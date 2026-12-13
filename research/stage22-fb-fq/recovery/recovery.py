"""Serve an isolated recovery companion on one fixed loopback origin."""
import argparse
from http.server import BaseHTTPRequestHandler, HTTPServer
import json
from pathlib import Path
import re
from secrets import compare_digest


ROOT = Path(__file__).resolve().parent
ORIGIN = "127.0.0.1:48733"
ASSETS = {"/": ("index.html", "text/html"), "/recovery.js": ("recovery.js", "text/javascript"),
          "/recovery.css": ("recovery.css", "text/css")}


class Server(HTTPServer):
    allow_reuse_address = False


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.headers.get("Host") != ORIGIN or self.headers.get("Sec-Fetch-Site") == "cross-site":
            self.send_error(421)
            return
        if self.path == "/policy.json":
            if self.server.capability and not compare_digest(
                    self.headers.get("X-SRL22-Approval", "").encode(), self.server.capability.encode()):
                self.send_error(403)
                return
            content = json.dumps(self.server.policy).encode()
            mime = "application/json"
        elif self.path in ASSETS:
            file, mime = ASSETS[self.path]
            content = (ROOT / file).read_bytes()
        else:
            self.send_error(404)
            return
        self.send_response(200)
        self.send_header("Content-Type", mime + "; charset=utf-8")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Security-Policy", "default-src 'none'; script-src 'self'; style-src 'self'; "
                         "connect-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'; worker-src 'none'")
        self.send_header("Content-Length", str(len(content)))
        self.end_headers()
        self.wfile.write(content)

    def log_message(self, *_):
        # Paths, file names, and inputs are never logged.
        pass


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--approved-policy", type=Path,
                        help="Owner-authorized private policy. Omit for synthetic-only mode.")
    args = parser.parse_args()
    policy = {"mode": "synthetic"}
    capability = None
    if args.approved_policy:
        policy = json.loads(args.approved_policy.read_text(encoding="utf-8"))
        capability = policy.pop("capability", "")
        if (set(policy) != {"mode", "authorization", "sha256", "size", "counts"} or
                policy["mode"] != "owner-approved" or
                not re.fullmatch(r"FB-FQ-[A-Za-z0-9-]{8,64}", policy["authorization"]) or
                not re.fullmatch(r"[0-9a-f]{64}", capability) or
                not re.fullmatch(r"[0-9a-f]{64}", policy["sha256"]) or
                type(policy["size"]) is not int or not 0 < policy["size"] <= 128 * 1024**2 or
                set(policy["counts"]) != {"notes", "active", "deleted", "attachments"} or
                any(type(count) is not int or count < 0 for count in policy["counts"].values()) or
                policy["counts"]["notes"] != policy["counts"]["active"] + policy["counts"]["deleted"]):
            parser.error("Invalid authorization policy")
    with Server(("127.0.0.1", 48733), Handler) as server:
        server.policy = policy
        server.capability = capability
        print("SRL22-FF/1 listening on fixed isolated origin", flush=True)
        server.serve_forever()


if __name__ == "__main__":
    main()
