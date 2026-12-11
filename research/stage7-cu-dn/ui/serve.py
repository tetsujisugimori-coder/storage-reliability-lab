#!/usr/bin/env python3
"""Synthetic SRL laboratory, dual loopback only. No product data or rewrite."""
from functools import partial
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from threading import Thread, Event
import webbrowser, sys
root=Path(__file__).resolve().parent
class Handler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control','no-store')
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Referrer-Policy','no-referrer')
        super().end_headers()
    def do_GET(self):
        path=self.path.partition('?')[0]
        if path=='/srl7-sw-fixture':
            data=b'NETWORK_FRESH_V2'
            self.send_response(200)
            self.send_header('Content-Type','text/plain; charset=UTF-8')
            self.send_header('Content-Length',str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        if path not in ('/','/index.html','/srl7-sw.js') or (path=='/srl7-sw.js' and self.server.server_port!=8767):
            self.send_error(404)
            return
        super().do_GET()
    def list_directory(self,path):
        self.send_error(404)
servers=[]
try:
    for port in (8767,8768):
        servers.append(ThreadingHTTPServer(('127.0.0.1',port),partial(Handler,directory=str(root))))
    for server in servers:
        Thread(target=server.serve_forever,daemon=True).start()
    url='http://127.0.0.1:8768/index.html?mode=real'
    print(url+' ｜旧実験オリジン: http://127.0.0.1:8767/ ｜終了: Ctrl+C',flush=True)
    if '--open' in sys.argv: webbrowser.open(url)
    Event().wait()
except KeyboardInterrupt:
    pass
finally:
    for server in servers: server.server_close()
