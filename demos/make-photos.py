#!/usr/bin/env python3
"""Mid-size WebP photos for the VIP portal demo: make-photos.py <repo> <out_dir> <slug>..."""
import json, os, sys
from PIL import Image

repo, out, slugs = sys.argv[1], sys.argv[2], set(sys.argv[3:])
os.makedirs(out, exist_ok=True)
for w in json.load(open(os.path.join(repo, 'src/data/watches.json'))):
    if w['slug'] not in slugs:
        continue
    im = Image.open(os.path.join(repo, 'public', w['images'][0].lstrip('/'))).convert('RGBA')
    im.thumbnail((480, 480))
    im.save(os.path.join(out, w['slug'] + '.webp'), 'WEBP', quality=80, method=6)
