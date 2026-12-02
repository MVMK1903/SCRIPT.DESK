#!/usr/bin/env python3
"""Turn the shelf source pictures (wall, plank, c0..c5 cover paintings) into the small webp files the app inlines.
   python3 scripts/prep_shelf.py <folder with wall.*, plank.*, c0.* .. c5.*>"""
import sys, os, glob
import numpy as np
from PIL import Image
src = sys.argv[1]; out = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'src', 'shelf')
os.makedirs(out, exist_ok=True)
def find(n):
    f = [x for x in glob.glob(os.path.join(src, n + '.*'))]
    if not f: sys.exit('missing ' + n)
    return Image.open(f[0]).convert('RGB')
w = find('wall'); w.thumbnail((1800, 1800)); w.save(os.path.join(out, 'wall.webp'), quality=70)
p = find('plank'); a = np.asarray(p.convert('L')); ys, xs = np.where(a > 40)
p = p.crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1)); p.thumbnail((1800, 400)); p.save(os.path.join(out, 'plank.webp'), quality=74)
for i in range(6):
    c = find('c%d' % i); c.thumbnail((560, 560)); c.save(os.path.join(out, 'c%d.webp' % i), quality=72)
for f in sorted(os.listdir(out)): print(f, os.path.getsize(os.path.join(out, f)))
