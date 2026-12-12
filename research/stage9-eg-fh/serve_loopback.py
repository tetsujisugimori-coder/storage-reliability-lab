"""Allow only the synthetic museum on loopback; no directory listing or user files."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from sys import argv
import webbrowser
PAGE=Path(__file__).resolve().with_name("Storage-Lab-9.html")
class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path not in ("/", "/Storage-Lab-9.html"):
            self.send_error(404); return
        body=PAGE.read_bytes()
        self.send_response(200); self.send_header("Content-Type","text/html; charset=utf-8")
        self.send_header("Content-Length",str(len(body))); self.send_header("Cache-Control","no-store")
        self.end_headers(); self.wfile.write(body)
if __name__=="__main__":
    srv=ThreadingHTTPServer(("127.0.0.1",8769),Handler)
    print("Synthetic IndexedDB museum: http://127.0.0.1:8769/  (Ctrl+C stops)")
    if "--no-open" not in argv: webbrowser.open("http://127.0.0.1:8769/")
    srv.serve_forever()
