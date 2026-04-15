#!/usr/bin/env python3
"""
One-shot importer: CATALOGO RELOJES.xlsx → src/data/watches.ts

Usage:
    python3 scripts/import-catalog.py

Reads the XLSX at a hardcoded path (update CATALOG_PATH below if moved) and writes
the full 98-watch array to src/data/watches.ts, preserving the hand-written
helpers (getFeaturedWatches, getWatchBySlug, getRelatedWatches, formatPrice).

Re-run this whenever the client updates the catalog. The generated output is
committed alongside the site, not built at runtime.
"""
import zipfile
import xml.etree.ElementTree as ET
import re
import json
from pathlib import Path

CATALOG_PATH = '/Users/jelv/Desktop/backup 23.2.2026/DATRUM/PanamaTreasures/CATALOGO RELOJES.xlsx'
OUTPUT_PATH = Path(__file__).parent.parent / 'src' / 'data' / 'watches.ts'

# Halo pieces that appear in the homepage featured carousel
FEATURED_REFS = {
    '216570',      # Rolex Explorer II
    '2935',        # Cartier Santos
    '1803',        # Rolex Daydate
    '116234',      # Rolex Datejust
    '116660',      # Rolex Deepsea
    '1675',        # Rolex GMT-Master
}

# Canonical brand display names (proper casing)
BRAND_DISPLAY = {
    'BAUME & MERCIER': 'Baume & Mercier',
    'BLANCPAIN': 'Blancpain',
    'BULOVA': 'Bulova',
    'BVLGARI': 'Bvlgari',
    'CARTIER': 'Cartier',
    'CITIZEN': 'Citizen',
    'CONCORD': 'Concord',
    'CORUM': 'Corum',
    'EBEL': 'Ebel',
    'EDOX': 'Edox',
    'FREDERIQUE CONSTANT': 'Frederique Constant',
    'GIRARD PERREGAUX': 'Girard Perregaux',
    'HAMILTON': 'Hamilton',
    'LONGINES': 'Longines',
    'MIDO': 'Mido',
    'MONTBLANC': 'Montblanc',
    'MOVADO': 'Movado',
    'OMEGA': 'Omega',
    'ORIS': 'Oris',
    'ROLEX': 'Rolex',
    'SEIKO': 'Seiko',
    'TAG HEUER': 'TAG Heuer',
    'TISSOT': 'Tissot',
    'TUDOR': 'Tudor',
    'VICTORINOX': 'Victorinox',
}


def kebab(s: str) -> str:
    s = s.lower()
    s = re.sub(r'[^a-z0-9]+', '-', s)
    return s.strip('-')


def parse_xlsx(path: str):
    z = zipfile.ZipFile(path)
    ns = {'s': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}

    # Shared strings
    ss_root = ET.fromstring(z.read('xl/sharedStrings.xml'))
    shared = []
    for si in ss_root.findall('s:si', ns):
        parts = [t.text or '' for t in si.iter('{http://schemas.openxmlformats.org/spreadsheetml/2006/main}t')]
        shared.append(''.join(parts))

    # Sheet 1
    sheet_root = ET.fromstring(z.read('xl/worksheets/sheet1.xml'))

    def col_to_num(letter):
        n = 0
        for c in letter:
            if c.isalpha():
                n = n * 26 + (ord(c.upper()) - 64)
        return n

    rows = {}
    for row in sheet_root.iter('{http://schemas.openxmlformats.org/spreadsheetml/2006/main}row'):
        row_num = int(row.get('r'))
        cells = {}
        for c in row.findall('{http://schemas.openxmlformats.org/spreadsheetml/2006/main}c'):
            ref = c.get('r')
            letters = ''.join(ch for ch in ref if ch.isalpha())
            col = col_to_num(letters)
            t = c.get('t')
            v = c.find('{http://schemas.openxmlformats.org/spreadsheetml/2006/main}v')
            val = ''
            if t == 's' and v is not None:
                val = shared[int(v.text)]
            elif v is not None:
                val = v.text
            cells[col] = val
        rows[row_num] = cells
    return rows


def build_watches(rows):
    watches = []
    used_slugs = set()

    for r in sorted(rows.keys()):
        if r == 1:  # header
            continue
        cells = rows[r]
        raw_brand = (cells.get(1) or '').strip()
        if not raw_brand:
            continue
        reference = (cells.get(2) or '').strip()
        model = (cells.get(3) or '').strip()
        if not model:
            continue

        # Price (skip stray totals row: value 226175 in footer)
        try:
            price = float(cells.get(8) or 0)
        except (TypeError, ValueError):
            price = 0
        if price < 50 or price > 50000:
            continue

        brand = BRAND_DISPLAY.get(raw_brand.upper(), raw_brand.title())

        # Case size — round to 1 decimal, keep int if whole
        try:
            size_raw = float(cells.get(4) or 0)
            size = round(size_raw, 1)
            if size == int(size):
                size = int(size)
        except (TypeError, ValueError):
            size = 0

        movement_raw = (cells.get(5) or '').strip()
        movement = movement_raw if movement_raw in ('Automatic', 'Quartz', 'Mechanic') else 'Quartz'

        has_box = (cells.get(6) or '').strip().upper() == 'SI'
        has_papers = (cells.get(7) or '').strip().upper() == 'SI'

        # Slug
        parts = [kebab(brand), kebab(model)]
        if reference:
            parts.append(kebab(reference))
        slug = '-'.join(p for p in parts if p)
        base_slug = slug
        counter = 2
        while slug in used_slugs:
            slug = f'{base_slug}-{counter}'
            counter += 1
        used_slugs.add(slug)

        idx = len(watches) + 1
        watch_id = f'pt-{idx:03d}'

        placeholder = f'/images/watches/placeholder-{kebab(brand)}.svg'

        featured = reference in FEATURED_REFS

        watches.append({
            'id': watch_id,
            'slug': slug,
            'brand': brand,
            'model': model,
            'reference': reference,
            'movement': movement,
            'caseSizeMm': size,
            'priceUsd': int(round(price)),
            'hasBox': has_box,
            'hasPapers': has_papers,
            'images': [placeholder],
            'status': 'Available',
            'featured': featured,
        })

    return watches


def ts_value(v):
    if isinstance(v, bool):
        return 'true' if v else 'false'
    if isinstance(v, (int, float)):
        return str(v)
    if isinstance(v, list):
        inner = ', '.join(ts_value(x) for x in v)
        return f'[{inner}]'
    # string — JSON.dumps handles escaping + quotes
    return json.dumps(v, ensure_ascii=False)


def emit_ts(watches) -> str:
    lines = []
    lines.append('// AUTO-GENERATED from CATALOGO RELOJES.xlsx by scripts/import-catalog.py.')
    lines.append('// Hand edits to the `watches` array will be overwritten on next import.')
    lines.append('// Hand-written helpers below the array are safe to edit.')
    lines.append('')
    lines.append('export interface Watch {')
    lines.append('  id: string;')
    lines.append('  slug: string;')
    lines.append('  brand: string;')
    lines.append('  model: string;')
    lines.append('  reference: string;')
    lines.append('  year?: number;')
    lines.append("  condition?: 'Mint' | 'Excellent' | 'Good';")
    lines.append("  movement: 'Automatic' | 'Quartz' | 'Mechanic';")
    lines.append('  caseSizeMm: number;')
    lines.append('  priceUsd: number;')
    lines.append('  hasBox: boolean;')
    lines.append('  hasPapers: boolean;')
    lines.append('  descriptionEs?: string;')
    lines.append('  descriptionEn?: string;')
    lines.append('  images: string[];')
    lines.append("  category?: 'Sport' | 'Dress' | 'Vintage' | 'Complication';")
    lines.append("  status: 'Available' | 'Sold' | 'Reserved';")
    lines.append('  stripePaymentLink?: string;')
    lines.append('  featured?: boolean;')
    lines.append('}')
    lines.append('')
    lines.append('export const watches: Watch[] = [')

    key_order = [
        'id', 'slug', 'brand', 'model', 'reference', 'movement', 'caseSizeMm',
        'priceUsd', 'hasBox', 'hasPapers', 'images', 'status', 'featured',
    ]
    for w in watches:
        lines.append('  {')
        for k in key_order:
            if k not in w:
                continue
            v = w[k]
            # Drop featured when false to keep output clean
            if k == 'featured' and v is False:
                continue
            if k == 'status':
                lines.append(f"    status: 'Available',")
            elif k == 'movement':
                lines.append(f"    movement: '{v}',")
            else:
                lines.append(f'    {k}: {ts_value(v)},')
        lines.append('  },')
    lines.append('];')
    lines.append('')
    lines.append('export function getFeaturedWatches(): Watch[] {')
    lines.append('  return watches.filter(w => w.featured && w.status === \'Available\').slice(0, 4);')
    lines.append('}')
    lines.append('')
    lines.append('export function getWatchBySlug(slug: string): Watch | undefined {')
    lines.append('  return watches.find(w => w.slug === slug);')
    lines.append('}')
    lines.append('')
    lines.append('export function getRelatedWatches(watch: Watch, count = 3): Watch[] {')
    lines.append('  return watches')
    lines.append('    .filter(w => w.id !== watch.id && w.status === \'Available\' && (w.brand === watch.brand || w.category === watch.category))')
    lines.append('    .slice(0, count);')
    lines.append('}')
    lines.append('')
    lines.append('export function formatPrice(usd: number): string {')
    lines.append('  return `$${usd.toLocaleString(\'en-US\')} USD`;')
    lines.append('}')
    lines.append('')
    return '\n'.join(lines)


def main():
    print(f'Reading {CATALOG_PATH}')
    rows = parse_xlsx(CATALOG_PATH)
    watches = build_watches(rows)
    print(f'Built {len(watches)} watches')

    # Summary
    from collections import Counter
    by_brand = Counter(w['brand'] for w in watches)
    print('Top brands:', sorted(by_brand.items(), key=lambda x: -x[1])[:8])
    featured = [w for w in watches if w.get('featured')]
    print(f'Featured pieces ({len(featured)}):')
    for w in featured:
        print(f'  - {w["brand"]} {w["model"]} ref. {w["reference"]}')

    ts = emit_ts(watches)
    OUTPUT_PATH.write_text(ts, encoding='utf-8')
    print(f'Wrote {OUTPUT_PATH}')


if __name__ == '__main__':
    main()
