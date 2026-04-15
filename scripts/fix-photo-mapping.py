#!/usr/bin/env python3
"""
Second-pass photo mapping fix.

Covers two problems from the first-pass extractor:
  1. Photos were correctly extracted but ref-regex over-captured the case size,
     so the slug lookup failed and photos landed in _unmatched-photos/.
  2. One page (P44, Omega) had two watches where only one had a text REF, so the
     pairing matched the wrong photo to the wrong slug (Cosmic photo → De Ville).
  3. Bvlgari Diagono CH 35 S was rejected by the 50 KB size filter even though
     the PNG exists in the PDF.
  4. Two Cartier Roadster Steel 2510 entries share the same ref; only one got a
     photo because only one PNG was in the PDF — copy it for the other slug.

Run AFTER extract-catalog-photos.py.
"""
import shutil
from pathlib import Path
from pypdf import PdfReader

ROOT   = Path(__file__).parent.parent
STASH  = ROOT / 'scripts' / '_unmatched-photos'
CAT    = ROOT / 'public' / 'images' / 'watches' / 'catalog'
PDF    = '/Users/jelv/Desktop/backup 23.2.2026/DATRUM/PanamaTreasures/catalogo abril Panamá Treasures.pdf'

CAT.mkdir(parents=True, exist_ok=True)

copied = []
skipped = []

# ── 1. Stash → Catalog renames ─────────────────────────────────────────────
# Key insight from visual page inspection:
#   stash_filename → target_slug
STASH_MAP = {
    # Cartier Santos WSSA0018: ref extracted as "WSSA001839" (39mm absorbed)
    'p14_0_ref-WSSA001839.png':    'cartier-santos-wssa0018',
    # Frederique Constant Runabout: ref split across lines, captured as "FC-"
    'p27_0_ref-FC-.png':           'frederique-constant-runabout-fc-360xr6b4-6',
    # Longines Conquest L3.659.4 (2nd of two): stashed as DUP of already-matched slug
    'p33_0_dup_longines-conquest-l3-659-4-2.png': 'longines-conquest-l3-659-4',
    # Omega Constellation 1510.03 ≈ ref 396.1070 in XLSX ($1,200 price match)
    'p45_1_ref-1510.0332x.png':    'omega-constellation-396-1070',
    # Omega Constellation 1466.36.00: "1466.36.0022" = ref + "22.5mm"
    'p48_0_ref-1466.36.0022.png':  'omega-constellation-1466-36-00',
    # Omega Constellation 1277.70.99: "1277.70.9925" = ref + "25.5mm"
    'p48_1_ref-1277.70.9925.png':  'omega-constellation-1277-70-99',
    # Omega Constellation 1212.10.00: "1212.10.0033" = ref + "33.5mm"
    'p49_0_ref-1212.10.0033.png':  'omega-constellation-1212-10-00',
    # Omega Seamaster 120M 2252.5: second photo on P49 — ref not parsed so stashed as "extra"
    'p49_1_extra.png':             'omega-seamaster-120m-2252-5',
    # Omega Seamaster Aqua Terra 231.10.39.61.02.001: ref truncated at first dot-group
    'p50_0_ref-231.10.39.png':     'omega-seamaster-aquaterra-231-10-39-61-02-001',
    # Oris Aquis Date 733-7730-4134-07: spaces removed, captured as "7337730"
    'p52_0_ref-7337730.png':       'oris-aquis-date-733-7730-4134-07',
    # Rolex Datejust 16000: PDF shows ref as "1600" (missing trailing zero)
    'p55_0_ref-1600.png':          'rolex-datejust-16000',
    # TAG Heuer Aquaracer WAL2122: PDF has "WAK2122" (K vs L OCR confusion)
    'p60_1_ref-WAK2122.png':       'tag-heuer-aquaracer-500m-calibre-wal2122',
    # TAG Heuer Formula 1 WAH1110: PDF captured as "WAH110" (last digit dropped)
    'p65_0_ref-WAH110.png':        'tag-heuer-formula-1-wah1110',
}

for stash_name, slug in STASH_MAP.items():
    src = STASH / stash_name
    dst = CAT / f'{slug}.png'
    if not src.exists():
        skipped.append(f'MISSING stash file: {stash_name}')
        continue
    shutil.copy2(src, dst)
    copied.append(f'{stash_name} → {slug}.png')

# ── 2. Fix the P44 De Ville / Cosmic swap ──────────────────────────────────
# On page 44 the Cosmic (top, no ref in text) got paired with the only parsed
# ref "396.1016", so omega-de-ville-396-1016.png currently holds the Cosmic
# photo and the real De Ville photo is in the stash as p44_1_extra.png.
#
# Correct order: first save the Cosmic photo, THEN overwrite the De Ville.
cosmic_dst   = CAT / 'omega-cosmic.png'
deville_src  = CAT / 'omega-de-ville-396-1016.png'   # currently = Cosmic photo
deville_stash = STASH / 'p44_1_extra.png'             # actual De Ville photo

if deville_src.exists() and not cosmic_dst.exists():
    shutil.copy2(deville_src, cosmic_dst)
    copied.append('omega-de-ville-396-1016.png (catalog) → omega-cosmic.png  [swap step 1]')

if deville_stash.exists():
    shutil.copy2(deville_stash, deville_src)
    copied.append('p44_1_extra.png (stash) → omega-de-ville-396-1016.png  [swap step 2]')
else:
    skipped.append('p44_1_extra.png not in stash — De Ville photo missing')

# ── 3. Bvlgari Diagono CH 35 S — re-extract with no size filter ────────────
# P11 has the PNG but it was < 50 KB so the extractor skipped it.
bvlgari_dst = CAT / 'bvlgari-diagono-ch-35-s.png'
if not bvlgari_dst.exists():
    try:
        from collections import Counter
        r = PdfReader(PDF)
        # Rebuild recurring set
        size_counter = Counter()
        for p in r.pages:
            try:
                for im in p.images:
                    size_counter[(im.name, len(im.data))] += 1
            except Exception:
                pass
        recurring = {k for k, n in size_counter.items() if n > 1}

        p11 = r.pages[10]  # 0-indexed
        for im in p11.images:
            if (im.name, len(im.data)) in recurring:
                continue
            if not im.name.lower().endswith('.png'):
                continue
            # No size filter — we know the watch photo is here even if small
            bvlgari_dst.write_bytes(im.data)
            copied.append(f'P11 pypdf {im.name} ({len(im.data)} B) → bvlgari-diagono-ch-35-s.png')
            break
    except Exception as e:
        skipped.append(f'Bvlgari Diagono re-extract failed: {e}')

# ── 4. Cartier Roadster Steel 2510 (2nd entry) — use same photo ────────────
# Only one PNG was in the PDF page; both XLSX entries share ref "2510".
# cartier-roadster-steel-2510-2 already has the photo; copy it for the first.
roadster_src = CAT / 'cartier-roadster-steel-2510-2.png'
roadster_dst = CAT / 'cartier-roadster-steel-2510.png'
if roadster_src.exists() and not roadster_dst.exists():
    shutil.copy2(roadster_src, roadster_dst)
    copied.append('cartier-roadster-steel-2510-2.png → cartier-roadster-steel-2510.png  [same watch]')

# ── Report ──────────────────────────────────────────────────────────────────
print(f'\n✓ Copied {len(copied)} photos:')
for c in copied:
    print(f'  {c}')
if skipped:
    print(f'\n✗ Skipped {len(skipped)}:')
    for s in skipped:
        print(f'  {s}')
print(f'\nTotal catalog photos: {len(list(CAT.glob("*.png")))}')
