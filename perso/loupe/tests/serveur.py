# Un site local aux protections volontairement incomplètes, pour l'essai de « Ce site ».
import http.server, sys

PAGE = b"""<!doctype html><title>Essai</title><h1>Essai</h1><script>document.cookie="visible=1"</script><img src="http://localhost:8141/image"><a style="position:fixed;inset:200px 0 0;font-size:60px" href="https://paypal.com.exemple.net/">Un lien</a>"""

class Site(http.server.BaseHTTPRequestHandler):
    def do_HEAD(self): self.answer(False)
    def do_GET(self): self.answer(True)
    def answer(self, body):
        self.send_response(200)
        for name, value in [("Content-Type", "text/html; charset=utf-8"), ("Content-Length", str(len(PAGE))), ("Cache-Control", "no-store"), ("X-Content-Type-Options", "nosniff"),
                            ("Content-Security-Policy", "default-src 'self' 'unsafe-inline'; img-src *; connect-src 'none'"), ("Set-Cookie", "sessionid=x; HttpOnly; SameSite=Lax"), ("X-Powered-By", "Essai/1.2")]:
            self.send_header(name, value)
        self.end_headers()
        if body: self.wfile.write(PAGE)
        print(self.command, self.path, flush=True)
    def log_message(self, *_): pass

http.server.ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1])), Site).serve_forever()
