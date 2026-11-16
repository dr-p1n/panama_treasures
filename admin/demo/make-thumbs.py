#!/usr/bin/env python3
"""Small WebP thumbnails of the catalog photos for the static demo: make-thumbs.py <repo> <out_dir>."""
import json, os, sys
from PIL import Image

repo, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
for w in json.load(open(os.path.join(repo, 'src/data/watches.json'))):
    src = os.path.join(repo, 'public', w['images'][0].lstrip('/'))
    dest = os.path.join(out, w['slug'] + '.webp')
    if os.path.exists(dest) or not os.path.exists(src):
        continue
    im = Image.open(src).convert('RGBA')
    im.thumbnail((240, 240))
    im.save(dest, 'WEBP', quality=72, method=6)
