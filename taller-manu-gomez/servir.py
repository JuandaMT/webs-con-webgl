#!/usr/bin/env python3
"""Sirve esta carpeta en http://localhost:5180 y abre el navegador.
Uso:  python3 servir.py      (en Windows: py servir.py)   ·   Ctrl+C para parar.
Hace falta un servidor: abriendo index.html con doble clic (file://) el navegador bloquea las texturas WebGL."""
import http.server, socketserver, os, sys, webbrowser, threading
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 5180
os.chdir(os.path.dirname(os.path.abspath(__file__)))
class H(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.webp': 'image/webp', '.woff2': 'font/woff2'}
    def log_message(self, *a): pass
socketserver.TCPServer.allow_reuse_address = True
try:
    srv = socketserver.TCPServer(('127.0.0.1', PORT), H)
except OSError:
    sys.exit(f'El puerto {PORT} está ocupado. Prueba otro:  python3 servir.py 5181')
print(f'Web en http://localhost:{PORT}  (Ctrl+C para parar)')
threading.Timer(.6, lambda: webbrowser.open(f'http://localhost:{PORT}')).start()
try: srv.serve_forever()
except KeyboardInterrupt: print('\nParado.')
