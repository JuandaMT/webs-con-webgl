#!/usr/bin/env python3
"""Ensambla el CRM como UNA página para publicarla como artefacto de claude.ai.

Uso:  python3 crm/artifact/build.py [salida.html]     (por defecto crm/artifact/dist/crm-artefacto.html)

Toma public/index.html, styles.css y app.js tal cual y añade pre.js (antes) y post.js (después, en el MISMO <script>
que app.js: si fuera otro, la carga de datos podría terminar antes de que post.js se ejecute), que sustituyen
lo que un artefacto no tiene: servidor, confirm(), descargas y Google Maps. Nada de config.local.js ni de data/."""
import os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
PUB = os.path.join(HERE, '..', 'public')
read = lambda *p: open(os.path.join(*p), encoding='utf-8').read()

index, styles = read(PUB, 'index.html'), read(PUB, 'styles.css')
# Los scripts de la aplicación, en el orden en que los carga index.html (menos config.js, que aquí se escribe en línea).
SCRIPTS = [s for s in re.findall(r'<script\s+src="/?([^"]+)"', index) if s != 'config.js']
assert 'app.js' in SCRIPTS and SCRIPTS[0] == 'leads.js', SCRIPTS
app = '\n'.join(read(PUB, s) for s in SCRIPTS)
css, pre, post = read(HERE, 'artifact.css'), read(HERE, 'pre.js'), read(HERE, 'post.js')

body = re.search(r'<body>(.*)</body>', index, re.S).group(1)
body = re.sub(r'<script\b[^>]*>\s*</script>\s*', '', body)                   # los scripts van al final, ya ensamblados
assert '<main class="main">' in body
body = body.replace('<main class="main">', '<main class="main">\n    <div id="demo-bar" class="demobar" hidden></div>', 1)

for name, text in (('app', app), ('pre.js', pre), ('post.js', post)):
    assert '</script' not in text.lower(), f'{name} contiene </script'

page = f"""<title>CRM de clientes</title>
<style>
{styles}
{css}
</style>
{body}
<script>window.CRM_CONFIG = {{ currency: 'EUR', phonePrefix: '34', googleMapsKey: '' }};</script>
<script>
{pre}
</script>
<script>
{app}
{post}
</script>
"""
out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, 'dist', 'crm-artefacto.html')
os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
open(out, 'w', encoding='utf-8').write(page)
print('scripts:', ', '.join(SCRIPTS))
print(f'{out}  ({len(page.encode("utf-8")) / 1024:.0f} KB)')
