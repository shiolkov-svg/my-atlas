#!/usr/bin/env python3
"""Start MY ATLAS on an available localhost port and open that exact instance."""
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
import subprocess
import webbrowser

server = ThreadingHTTPServer(("127.0.0.1", 0), SimpleHTTPRequestHandler)
port = server.server_address[1]
url = f"http://127.0.0.1:{port}/"
print(f"MY ATLAS is running at {url}", flush=True)
try:
    subprocess.Popen(["open", url])
except Exception:
    webbrowser.open(url)
try:
    server.serve_forever()
except KeyboardInterrupt:
    pass
finally:
    server.server_close()
