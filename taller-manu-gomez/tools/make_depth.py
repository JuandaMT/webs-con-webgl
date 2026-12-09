#!/usr/bin/env python3
"""Genera mapas de profundidad (blanco = cerca) de originales/*.jpg con Depth Anything V2 small (ONNX).
Uso: python3 -I tools/make_depth.py ruta/depth_anything_v2_vits.onnx
Modelo: https://github.com/fabio-sim/Depth-Anything-ONNX/releases/download/v2.0.0/depth_anything_v2_vits.onnx
Dependencias: pip install onnxruntime numpy pillow"""
import sys, glob, os
import numpy as np, onnxruntime as ort
from PIL import Image, ImageFilter
S = 518
sess = ort.InferenceSession(sys.argv[1]); inp = sess.get_inputs()[0].name
mean = np.array([0.485, 0.456, 0.406], np.float32); std = np.array([0.229, 0.224, 0.225], np.float32)
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
for f in sorted(glob.glob(f'{root}/originales/*.jpg')):
    im = Image.open(f).convert('RGB')
    x = (np.asarray(im.resize((S, S), Image.BICUBIC), np.float32) / 255 - mean) / std
    d = sess.run(None, {inp: x.transpose(2, 0, 1)[None]})[0][0]
    lo, hi = np.percentile(d, [1, 99]); d = np.clip((d - lo) / (hi - lo), 0, 1)
    out = Image.fromarray((d * 255).astype(np.uint8)).resize((1024, 576), Image.BICUBIC).filter(ImageFilter.GaussianBlur(1.2))
    name = os.path.basename(f).replace('.jpg', '.webp'); out.save(f'{root}/depth/{name}', 'WEBP', quality=92, method=6)
    print(name, out.size)
