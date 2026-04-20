#!/usr/bin/env python3
"""
Remove watches that lack a real catalog photo.

Per client request (2026-04-16): the 21 watches without PDF-extracted photos
are considered mid-tier back-room stock and should NOT appear in the public
catalog. Keep only watches whose images[] points to
/images/watches/catalog/<slug>.png (i.e. a real photographed piece).

Run once. Overwrites src/data/watches.ts in place.
"""
import re
from pathlib import Path

ROOT = Path(__file__).parent.parent
WATCHES_TS = ROOT / 'src' / 'data' / 'watches.ts'

src = WATCHES_TS.read_text()

# Find the array body between `export const watches: Watch[] = [` and the closing `];`
m = re.search(r'(export const watches: Watch\[\] = \[)(.*?)(\n\];)', src, re.DOTALL)
if not m:
    raise SystemExit('Could not find watches array boundary')
prefix, body, suffix = m.group(1), m.group(2), m.group(3)

# Split body into individual watch blocks. Each block starts with `  {` at column 0+2
# and ends with `  },`. We use a brace-depth walker to be robust against nested braces.
blocks = []
i = 0
depth = 0
start = None
while i < len(body):
    ch = body[i]
    if ch == '{':
        if depth == 0:
            start = i
        depth += 1
    elif ch == '}':
        depth -= 1
        if depth == 0 and start is not None:
            # Consume trailing comma
            end = i + 1
            if end < len(body) and body[end] == ',':
                end += 1
            blocks.append(body[start:end])
            start = None
    i += 1

print(f'Parsed {len(blocks)} watch entries')

# Slugs whose catalog "image" file turned out to be a brand logo, not a watch photo.
# Detected 2026-04-16 via visual inspection — these files contain a brand or store logo.
LOGO_SLUGS = {
    'bvlgari-aluminum-al29a',       # file contains Panama Treasures logo
    'cartier-tank-solo-3170',        # file contains Cartier brand logo
    'corum-corum-bubble-082-170-20', # file contains Corum brand logo
    'mido-automatic-multifort-m032607a', # file contains Mido brand logo
}

kept = []
dropped = []
for blk in blocks:
    sm = re.search(r'slug:\s*"([^"]+)"', blk)
    slug = sm.group(1) if sm else ''
    if 'placeholder-' in blk or slug in LOGO_SLUGS:
        dropped.append(slug or '?')
    else:
        kept.append(blk)

print(f'Keeping {len(kept)} watches (real catalog photos)')
print(f'Dropping {len(dropped)} watches (placeholder-only, no PDF photo):')
for s in dropped:
    print(f'  - {s}')

# Renumber the `id: "pt-NNN"` fields so the remaining catalog is sequential.
# This keeps the schema tidy and avoids `pt-001` referring to a removed piece.
renumbered = []
for idx, blk in enumerate(kept, start=1):
    new_id = f'pt-{idx:03d}'
    blk = re.sub(r'id:\s*"pt-\d+"', f'id: "{new_id}"', blk, count=1)
    renumbered.append(blk)

# Rebuild the array body. Each block starts with `\n  ` and already carries its `,`.
# Strip any leading whitespace/newlines from each block, then rejoin.
rebuilt = '\n  ' + '\n  '.join(b.strip() for b in renumbered) + '\n'

new_src = src[:m.start()] + prefix + rebuilt + suffix + src[m.end():]
WATCHES_TS.write_text(new_src)

print(f'\n✓ watches.ts updated: {len(renumbered)} watches, ids pt-001…pt-{len(renumbered):03d}')
