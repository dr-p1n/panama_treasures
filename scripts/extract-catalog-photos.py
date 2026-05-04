#!/usr/bin/env python3
"""
Extract per-watch photos from the client's PDF catalog and pair them to
watches in src/data/watches.ts by reference number.

Strategy:
  1. For each PDF page, extract non-recurring PNG images (watch photos;
     JPEG logos/decorations appear on many pages and are filtered out).
  2. Parse "REF: XXXXX" tokens out of the page's text.
  3. Pair them in reading order (top to bottom, left to right).
  4. Emit high-confidence matches (1 REF : 1 photo, or N REFs : N photos)
     to public/images/watches/catalog/<slug>.png, and leave the rest for
     manual review.

Output:
  - public/images/watches/catalog/<slug>.png       (matched photos)
  - scripts/_extraction-report.txt                  (confidence report)
  - scripts/_unmatched-photos/<page>_<idx>.png     (spare photos)
"""
import re
import sys
import json
from pathlib import Path
from collections import Counter
from pypdf import PdfReader

ROOT = Path(__file__).parent.parent
DEFAULT_PDF = str(ROOT / 'catalogo mayo' / 'Catalogo Panama Treasures Abril 2026 (2).pdf')
PDF = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_PDF
OUT_DIR = ROOT / 'public' / 'images' / 'watches' / 'catalog'
UNMATCHED_DIR = ROOT / 'scripts' / '_unmatched-photos'
REPORT = ROOT / 'scripts' / '_extraction-report.txt'
WATCHES_TS = ROOT / 'src' / 'data' / 'watches.ts'

OUT_DIR.mkdir(parents=True, exist_ok=True)
UNMATCHED_DIR.mkdir(parents=True, exist_ok=True)

# Filter: skip images smaller than this — tiny PNGs are brand marks, not photos
MIN_PHOTO_BYTES = 50_000


def compact(s: str) -> str:
    # pypdf extracts "R E F : 1 2 3 4 5" with spaces between every char.
    # Remove a space when it precedes a non-space char, twice — collapses runs.
    prev = None
    while s != prev:
        prev = s
        s = re.sub(r'([A-Za-z0-9]) ([A-Za-z0-9])', r'\1\2', s)
    return s


def main():
    r = PdfReader(PDF)

    # Build recurring set: (name, size) that appear on multiple pages
    size_counter = Counter()
    for p in r.pages:
        try:
            for im in p.images:
                size_counter[(im.name, len(im.data))] += 1
        except Exception:
            pass
    recurring = {k for k, n in size_counter.items() if n > 1}

    # Gather per-page data: refs in reading order, photos in reading order
    per_page = []
    for i, p in enumerate(r.pages):
        try:
            raw = p.extract_text() or ''
        except Exception:
            raw = ''
        text = compact(raw)
        # Parse refs: "REF: XXXXX" — stop before case size (NN mm), pipe, or EOL.
        # Non-greedy capture; lookahead terminates at size or end.
        refs = re.findall(
            r'REF\s*[:：]\s*([A-Z0-9][A-Z0-9\-\./\s]*?)(?=\d{1,2}(?:\.\d)?\s*mm|\||\n|$)',
            text,
            re.IGNORECASE,
        )
        refs = [re.sub(r'\s+', '', r).rstrip('.').rstrip('/') for r in refs]
        refs = [r for r in refs if len(r) >= 3]

        photos = []
        try:
            for im in p.images:
                if (im.name, len(im.data)) in recurring:
                    continue
                if not im.name.lower().endswith('.png'):
                    continue
                if len(im.data) < MIN_PHOTO_BYTES:
                    continue
                photos.append(im)
        except Exception:
            pass
        per_page.append((i + 1, refs, photos))

    # Load watches.ts and build: ref → (slug, brand)
    ts = WATCHES_TS.read_text()
    watch_entries = re.findall(
        r'slug: "([^"]+)",\s+brand: "([^"]+)",\s+model: "([^"]+)",\s+reference: "([^"]*)",',
        ts,
    )
    by_ref = {}
    for slug, brand, model, ref in watch_entries:
        key = re.sub(r'[^A-Z0-9]', '', ref.upper())
        # Skip watches with empty references — they'd false-match pages where
        # text extraction failed (omega-cosmic is the one offender).
        if not key:
            continue
        by_ref[key] = (slug, brand, model, ref)

    # Hand-curated fuzzy overrides (PDF OCR errors vs XLSX references).
    OCR_FIXES = {
        'HA65120': 'H765120',  # Hamilton Aviation Pilot Pioneer — PDF shows HA65120, XLSX has H765120
    }

    # Pair: page-level reading-order pairing
    matches = {}   # slug → absolute image path
    unmatched_photos = []
    unmatched_refs = []
    report = []

    for page_num, refs, photos in per_page:
        if not refs and not photos:
            continue
        if not refs:
            for idx, im in enumerate(photos):
                dest = UNMATCHED_DIR / f'p{page_num:02d}_{idx}.png'
                dest.write_bytes(im.data)
                unmatched_photos.append(str(dest))
            report.append(f'P{page_num}: NO REFS — {len(photos)} photos stashed')
            continue

        # Match by position in reading order
        pairs = min(len(refs), len(photos))
        for i in range(pairs):
            ref_raw = refs[i]
            key = re.sub(r'[^A-Z0-9]', '', ref_raw.upper())
            entry = by_ref.get(key)

            if not entry and key in OCR_FIXES:
                entry = by_ref.get(OCR_FIXES[key])

            if not entry:
                # Try fuzzy: PDF sometimes has slight typos (e.g. HA65120 vs H765120)
                candidates = [k for k in by_ref if k.endswith(key[-5:]) or key.endswith(k[-5:])]
                if len(candidates) == 1:
                    entry = by_ref[candidates[0]]

            photo = photos[i]
            if entry:
                slug, brand, model, ref = entry
                if slug in matches:
                    # Already matched — stash this as bonus
                    dest = UNMATCHED_DIR / f'p{page_num:02d}_{i}_dup_{slug}.png'
                    dest.write_bytes(photo.data)
                    report.append(f'P{page_num}: DUP {ref} → {slug} (kept first)')
                    continue
                dest = OUT_DIR / f'{slug}.png'
                dest.write_bytes(photo.data)
                matches[slug] = dest
                report.append(f'P{page_num}: OK  {ref} → {slug}')
            else:
                dest = UNMATCHED_DIR / f'p{page_num:02d}_{i}_ref-{ref_raw}.png'
                dest.write_bytes(photo.data)
                unmatched_refs.append((page_num, ref_raw))
                report.append(f'P{page_num}: REF-NOT-IN-CATALOG  {ref_raw}')

        # Extra photos beyond refs → stash
        for j in range(pairs, len(photos)):
            dest = UNMATCHED_DIR / f'p{page_num:02d}_{j}_extra.png'
            dest.write_bytes(photos[j].data)
        # Extra refs beyond photos
        for j in range(pairs, len(refs)):
            report.append(f'P{page_num}: NO-PHOTO  {refs[j]}')

    # Write report
    lines = [
        f'# PDF Catalog Photo Extraction Report',
        f'PDF: {PDF}',
        f'Pages: {len(r.pages)}',
        f'Total watches in catalog: {len(by_ref)}',
        f'Matched (photo written): {len(matches)}',
        f'Unmatched XLSX watches: {len(by_ref) - len(matches)}',
        f'',
        f'## Detail',
    ] + report + [
        f'',
        f'## Watches WITHOUT a photo (still on brand placeholder):',
    ]
    missing_slugs = [s for s in by_ref.values() if s[0] not in matches]
    for slug, brand, model, ref in sorted(missing_slugs):
        lines.append(f'  - {brand} {model} ref. {ref}  (slug: {slug})')
    REPORT.write_text('\n'.join(lines), encoding='utf-8')

    print(f'MATCHED: {len(matches)} / {len(by_ref)} watches')
    print(f'  Photos → {OUT_DIR}')
    print(f'  Report  → {REPORT}')
    print(f'  Unmatched stash → {UNMATCHED_DIR}')


if __name__ == '__main__':
    main()
