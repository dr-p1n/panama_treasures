#!/usr/bin/env python3
"""
Walk public/images/watches/catalog/ and for every <slug>.png found,
rewrite the matching watch's images[] in src/data/watches.ts to point
at /images/watches/catalog/<slug>.png instead of the per-brand placeholder.

Run AFTER scripts/extract-catalog-photos.py.
"""
import re
from pathlib import Path

ROOT = Path(__file__).parent.parent
CATALOG_DIR = ROOT / 'public' / 'images' / 'watches' / 'catalog'
WATCHES_TS = ROOT / 'src' / 'data' / 'watches.ts'

slugs_with_photos = {p.stem for p in CATALOG_DIR.glob('*.png')}
print(f'Found {len(slugs_with_photos)} catalog photos')

ts = WATCHES_TS.read_text()

# Each watch entry: ...slug: "X", ... images: ["/.../placeholder-...svg"], ...
# Rewrite images[] only for slugs we have a real photo for.
pattern = re.compile(
    r'(slug: "([^"]+)",[\s\S]*?)images: \[[^\]]*\]',
)

updated = 0
def replace(m):
    global updated
    block, slug = m.group(1), m.group(2)
    if slug in slugs_with_photos:
        updated += 1
        return f'{block}images: ["/images/watches/catalog/{slug}.png"]'
    return m.group(0)

new_ts = pattern.sub(replace, ts)
WATCHES_TS.write_text(new_ts)
print(f'Updated {updated} watch entries with real catalog photos')
