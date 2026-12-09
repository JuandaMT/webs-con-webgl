#!/usr/bin/env python3
"""Convierte originales/*.jpg (lo que sale de Gemini) a img/*.webp para la web.
Uso: python3 -I tools/make_webp.py [calidad=80]    Requiere: pip install pillow"""
import sys, glob, os
from PIL import Image
q = int(sys.argv[1]) if len(sys.argv) > 1 else 80
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); os.makedirs(f'{root}/img', exist_ok=True)
a = b = 0
for f in sorted(glob.glob(f'{root}/originales/*.jpg')):
    out = f'{root}/img/' + os.path.basename(f).replace('.jpg', '.webp')
    Image.open(f).convert('RGB').save(out, 'WEBP', quality=q, method=6)
    a += os.path.getsize(f); b += os.path.getsize(out); print(os.path.basename(out), os.path.getsize(out) // 1024, 'KB')
print(f'total {a//1024} KB -> {b//1024} KB')
