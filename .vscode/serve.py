import http.server
import socket
import socketserver
import sys
import os

HOST = "127.0.0.1"
PORT = 8080


class WebBeefHandler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".js": "application/javascript; charset=utf-8",
        ".mjs": "application/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".html": "text/html; charset=utf-8",
        ".json": "application/json; charset=utf-8",
        ".svg": "image/svg+xml",
        ".webp": "image/webp",
    }

    def _rewrite_admin(self):
        path_only, sep, query = self.path.partition("?")
        if path_only in ("/admin", "/admin/"):
            self.path = "/admin.html" + (sep + query if sep else "")

    def do_GET(self):
        self._rewrite_admin()
        return super().do_GET()

    def do_HEAD(self):
        self._rewrite_admin()
        return super().do_HEAD()

    def end_headers(self):
        # Prevent stale cache during local development
        self.send_header("Cache-Control", "no-cache, no-store, must-revalidate")
        super().end_headers()

    def guess_type(self, path):
        if path.endswith(("manifest.json", "manifest-admin.json")):
            return "application/manifest+json; charset=utf-8"
        return super().guess_type(path)


class ReusableThreadingHTTPServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = False


def is_port_in_use(host, port):
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.settimeout(0.3)
        return sock.connect_ex((host, port)) == 0


def main():
    root_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    os.chdir(root_dir)
    print("Starting Web Beef server...", flush=True)
    if is_port_in_use(HOST, PORT):
        print(f"Web Beef ready at http://{HOST}:{PORT} (already running)", flush=True)
        sys.exit(0)
    try:
        server = ReusableThreadingHTTPServer((HOST, PORT), WebBeefHandler)
    except OSError:
        print(f"Web Beef ready at http://{HOST}:{PORT} (already running)", flush=True)
        sys.exit(0)

    print(f"Web Beef ready at http://{HOST}:{PORT}", flush=True)
    print(f"  - Customer: http://localhost:{PORT}/", flush=True)
    print(f"  - Admin:    http://localhost:{PORT}/admin", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
