#!/usr/bin/env python3
"""
Build an 8-column catalog CSV from a Panama Treasures PDF catalog.

Used when the team sends a new monthly PDF but the spreadsheet hasn't
landed yet. The PDF structure (verified for May 2026 and June 2026) is:

  Page 1   — cover image
  Page 2   — "¿Quiénes Somos?" blurb
  Page 3   — brand index (ÍNDICE) listing every brand in section order
  Page 4   — blank-text page (brand-1 cover image)
  Page 5+  — brand-1 watch pages (model / mm / REF / Automático|Quartz / PRECIO)
  ...
  Last     — contact info

Brand transitions are detected by pdftotext returning empty text on the
brand-cover page (the cover is a rendered image, not extractable text) —
or, from June 10 2026 on, a lone "INICIO" nav link. The brand order comes
from the ÍNDICE page, so a changed brand lineup needs no script edits.
Each PRECIO line is a reliable watch terminator on watch pages, so the
parser slices each page into per-watch blocks.

Caja and Papeles default to NO — the PDF doesn't reliably encode them
in text (icons live on the image side), and per project memory we
don't auto-flip them. User edits per-row later if needed.

Usage:
    python3 scripts/build-csv-from-pdf.py <input-pdf> <output-csv>
"""
import csv
import re
import subprocess
import sys
from pathlib import Path

# The brand list is read from the catalog's ÍNDICE page, which lists every
# brand in section order. Entries become the UPPERCASE keys that
# scripts/import-catalog-csv.py uses (matches its BRAND_DISPLAY map). The PDF
# index spells "Blvgari" (typo) and "Tag" (incomplete) — normalize here.
INDEX_PAGE = 3
INDEX_BRAND_FIXES = {
    'BLVGARI': 'BVLGARI',
    'TAG': 'TAG HEUER',
}
# Non-brand tokens that appear on the index page.
INDEX_NOISE = {'ÍNDICE', 'INDICE', 'INICIO'}
# Brand covers render as image-only pages; from June 10 on they also carry a
# single "INICIO" nav link in text. Either counts as a cover.
COVER_TOKENS = {'', 'INICIO'}

# Pages before the first brand cover, and the last watch page. The contact-info
# page (final) is always blank-text-ish too, so we cap at END_PAGE rather than
# letting the brand-transition counter run past 17.
START_PAGE = 4
PRECIO_RX = re.compile(r'PRECIO[.\s]*\$\s*([\d,]+(?:\.\d{2})?)')
# REF terminator must include all three movement keywords (and English/Spanish
# spellings) plus PRECIO as ultimate fallback — otherwise REFs eat the movement
# keyword (e.g. "REF: 590004 Mechanic" → "590004Mechanic").
REF_RX = re.compile(
    r'REF\s*[:：]?\s*(.+?)(?=Autom\w*|Quartz|Mechanic|PRECIO|$)',
    re.IGNORECASE | re.DOTALL,
)
SIZE_RX = re.compile(r'(\d{1,2}(?:\.\d)?)\s*mm', re.IGNORECASE)
MM_STRIP_RX = re.compile(r'\d{1,2}(?:\.\d)?\s*mm', re.IGNORECASE)
MOVEMENT_AS_REF_GUARD = {'quartz', 'mechanic', 'automatic', 'automatico', 'automático'}


def pdf_page_count(pdf: str) -> int:
    """Read /MediaBox count via pdfinfo (preferred) or fall back to pdftotext probe."""
    try:
        out = subprocess.run(
            ['pdfinfo', pdf], capture_output=True, text=True, check=True
        ).stdout
        m = re.search(r'^Pages:\s*(\d+)', out, re.MULTILINE)
        if m:
            return int(m.group(1))
    except (subprocess.CalledProcessError, FileNotFoundError):
        pass
    # Fallback: probe forward until pdftotext errors
    for p in range(1, 1000):
        r = subprocess.run(
            ['pdftotext', '-f', str(p), '-l', str(p), pdf, '-'],
            capture_output=True, text=True
        )
        if r.returncode != 0:
            return p - 1
    return 0


def pdf_page_text(pdf: str, page_num: int) -> str:
    res = subprocess.run(
        ['pdftotext', '-layout', '-f', str(page_num), '-l', str(page_num), pdf, '-'],
        capture_output=True, text=True, check=True
    )
    return res.stdout


def brands_from_index(pdf: str) -> list:
    """Read the brand section order from the catalog's ÍNDICE page."""
    text = pdf_page_text(pdf, INDEX_PAGE).replace('\x0c', '')
    brands = []
    for line in text.split('\n'):
        token = line.strip()
        if not token or token.upper() in INDEX_NOISE:
            continue
        up = token.upper()
        brands.append(INDEX_BRAND_FIXES.get(up, up))
    return brands


def parse_block(block: str, brand: str):
    """Extract a single watch's fields from a text block ending before PRECIO."""
    lines = [l.strip() for l in block.split('\n') if l.strip()]
    if not lines:
        return None

    # Model = first non-empty line that isn't size, REF, or movement noise.
    model = ''
    for line in lines:
        if re.match(r'^\d{1,2}(?:\.\d)?\s*(x\s*\d|mm)', line, re.IGNORECASE):
            continue
        if line.lower().startswith('ref'):
            continue
        if re.match(r'^(autom[aá]tico|quartz)\b', line, re.IGNORECASE):
            continue
        model = line
        break
    if not model:
        return None

    # Size — first NN mm match in the block (handles "32 x 34 mm" → 34)
    size_m = SIZE_RX.search(block)
    size = size_m.group(1) if size_m else ''

    # REF — multi-line tolerant. Capture until movement keyword; strip embedded
    # "NN mm" markers and all whitespace.
    ref_clean = ''
    ref_m = REF_RX.search(block)
    if ref_m:
        ref_raw = ref_m.group(1)
        ref_clean = MM_STRIP_RX.sub('', ref_raw)
        ref_clean = ref_clean.replace('|', '')
        ref_clean = re.sub(r'\s+', '', ref_clean).rstrip('.').rstrip('/').strip()
        # If "REF:" was empty on the page, the non-greedy capture grabs the
        # following movement word — discard that.
        if ref_clean.lower() in MOVEMENT_AS_REF_GUARD:
            ref_clean = ''

    # Movement (Spanish "Automático" or English "Automatic")
    if re.search(r'autom\w*', block, re.IGNORECASE):
        movement = 'Automatic'
    elif re.search(r'mechanic', block, re.IGNORECASE):
        movement = 'Mechanic'
    elif re.search(r'quartz', block, re.IGNORECASE):
        movement = 'Quartz'
    else:
        movement = 'Quartz'

    # Strip brand prefix from model for cleaner slugs (e.g. "cartier tank" → "tank")
    brand_lc = brand.lower()
    model_lc = model.lower()
    if model_lc.startswith(brand_lc + ' '):
        model = model[len(brand_lc) + 1:].strip()
    else:
        # Try first word of brand only (handles "BAUME & MERCIER" → strip "baume")
        first_word = brand_lc.split()[0]
        if first_word != brand_lc and model_lc.startswith(first_word + ' '):
            model = model[len(first_word) + 1:].strip()

    return {
        'brand': brand,
        'model': model,
        'reference': ref_clean,
        'size': size,
        'movement': movement,
    }


def main():
    if len(sys.argv) < 3:
        print('Usage: python3 build-csv-from-pdf.py <input-pdf> <output-csv>')
        sys.exit(2)
    pdf = sys.argv[1]
    out_csv = Path(sys.argv[2])

    n_pages = pdf_page_count(pdf)
    if n_pages == 0:
        print(f'Could not determine page count for {pdf}')
        sys.exit(1)
    print(f'PDF: {pdf} ({n_pages} pages)')

    brands_in_order = brands_from_index(pdf)
    print(f'Brands from ÍNDICE page ({len(brands_in_order)}): '
          f'{", ".join(brands_in_order)}')

    rows = []
    brand_idx = -1
    cur_brand = None
    transitions = []

    for p in range(START_PAGE, n_pages + 1):
        text = pdf_page_text(pdf, p)
        # Strip whitespace AND form-feeds to test "is this a brand cover?"
        stripped = text.replace('\x0c', '').strip()

        if stripped.upper() in COVER_TOKENS:
            # Brand cover or trailing contact-info page.
            brand_idx += 1
            if 0 <= brand_idx < len(brands_in_order):
                cur_brand = brands_in_order[brand_idx]
                transitions.append((p, cur_brand))
            else:
                cur_brand = None
            continue

        if cur_brand is None:
            # Non-empty page before first cover or after last brand — skip
            continue

        # Slice into per-watch blocks by PRECIO terminator
        prev_end = 0
        for m in PRECIO_RX.finditer(text):
            block = text[prev_end:m.start()]
            price_str = m.group(1).replace(',', '')
            parsed = parse_block(block, cur_brand)
            if parsed is None:
                print(f'  WARN p{p}: block did not parse — '
                      f'first 60 chars: {block.strip()[:60]!r}')
                prev_end = m.end()
                continue
            parsed['price'] = price_str
            parsed['page'] = p
            rows.append(parsed)
            prev_end = m.end()

    print(f'\nBrand transitions detected ({len(transitions)}):')
    for page, brand in transitions:
        print(f'  page {page:2d} -> {brand}')

    if len(transitions) != len(brands_in_order):
        print(f'\nWARN: expected {len(brands_in_order)} brand transitions, '
              f'got {len(transitions)}. CSV may be off.')

    # Summary by brand
    from collections import Counter
    by_brand = Counter(r['brand'] for r in rows)
    print('\nWatches by brand:')
    for b in brands_in_order:
        print(f'  {b:20s} {by_brand.get(b, 0):3d}')
    print(f'\nTotal: {len(rows)} watches')

    # Sanity: rows with missing required fields
    missing = [r for r in rows if not r['reference'] or not r['model'] or not r['price']]
    if missing:
        print(f'\nWARN: {len(missing)} rows missing required field(s):')
        for r in missing[:10]:
            print(f'  p{r["page"]}: brand={r["brand"]} model={r["model"]!r} '
                  f'ref={r["reference"]!r} price={r["price"]!r}')

    # Write CSV (matches the format scripts/import-catalog-csv.py expects).
    out_csv.parent.mkdir(parents=True, exist_ok=True)
    with out_csv.open('w', encoding='utf-8', newline='') as f:
        w = csv.writer(f)
        w.writerow(['Marca', 'Referencia', 'Modelo', 'Size (MM)', 'Movement', 'Caja', 'Papeles', 'Precio'])
        for r in rows:
            # Importer expects price as "$N,NNN" or "$N,NNN.NN"; emit raw $ + digits.
            price_disp = f'${r["price"]}'
            w.writerow([
                r['brand'],
                r['reference'],
                r['model'],
                r['size'],
                r['movement'],
                'NO',
                'NO',
                price_disp,
            ])
    print(f'\nWrote {out_csv} ({len(rows)} data rows)')


if __name__ == '__main__':
    main()
