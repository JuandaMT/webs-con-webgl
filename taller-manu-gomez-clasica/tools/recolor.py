#!/usr/bin/env python3
"""Pasa los acentos naranja de las fotos de Gemini al azul de marca y genera WebP en dos tamaños.
Uso: python3 -I tools/recolor.py   (lee ../taller-manu-gomez/originales/*.jpg, escribe img/<nombre>-{800,1600}.webp)
Requiere: pip install pillow numpy"""
import glob, os
import numpy as np
from PIL import Image
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
src = os.path.join(os.path.dirname(root), 'taller-manu-gomez', 'originales')
TARGET_H = 0.612            # azul de marca (~220°)
def ss(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
for f in sorted(glob.glob(f'{src}/*.jpg')):
    hsv = np.asarray(Image.open(f).convert('RGB').convert('HSV'), np.float32) / 255
    h, s, v = hsv[..., 0], hsv[..., 1], hsv[..., 2]
    # solo naranja saturado: tono 5°-45°, saturación alta (deja fuera madera, cartón y cielo)
    m = ss(.01, .03, h) * (1 - ss(.11, .14, h)) * ss(.42, .58, s) * ss(.25, .40, v)
    blue = hsv.copy(); blue[..., 0] = TARGET_H; blue[..., 2] = v * .96
    blue = np.asarray(Image.fromarray((blue * 255).astype(np.uint8), 'HSV').convert('RGB'), np.float32)
    rgb = np.asarray(Image.open(f).convert('RGB'), np.float32)
    # mezcla en RGB (mezclar el tono pasaría por el verde en los bordes)
    img = Image.fromarray(np.clip(rgb * (1 - m[..., None]) + blue * m[..., None], 0, 255).astype(np.uint8))
    name = os.path.basename(f)[3:-4]              # "01-fachada.jpg" -> "fachada"
    for w in (800, 1600):
        im = img.resize((w, round(img.height * w / img.width)), Image.LANCZOS)
        im.save(f'{root}/img/{name}-{w}.webp', 'WEBP', quality=78, method=6)
    print(name)
