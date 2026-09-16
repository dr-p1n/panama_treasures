#!/usr/bin/env python3
"""
Edit one cell of the catalog CSV (price / box / papers) or one entry of the
status overrides file (sold / reserved), then re-run the importer so
src/data/watches.ts stays in sync.

Called by scripts/admin-server.mjs when a user saves an edit in the GUI.

Usage:
    python3 scripts/edit-catalog-row.py --slug <slug> --field <name> --value <v>

Allowed fields:
    price       -> Precio column in CSV (numeric string, e.g. "1700" or "1700.00")
    hasBox      -> Caja column in CSV ("SI" or "NO")
    hasPapers   -> Papeles column in CSV ("SI" or "NO")
    status      -> scripts/_status-overrides.json ("Available", "Reserved", or "Sold")
"""
import argparse
import csv
import json
import subprocess
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
CATALOG_SOURCE = REPO / 'scripts' / '_catalog-source.json'
CSV_PATH = REPO / json.loads(CATALOG_SOURCE.read_text(encoding='utf-8'))['csv']
WATCHES_JSON = REPO / 'src' / 'data' / 'watches.json'
STATUS_OVERRIDES = REPO / 'scripts' / '_status-overrides.json'
IMPORTER = REPO / 'scripts' / 'import-catalog-csv.py'

CSV_COLUMN = {
    'price': 'Precio',
    'hasBox': 'Caja',
    'hasPapers': 'Papeles',
}
SINO_FIELDS = {'hasBox', 'hasPapers'}
STATUS_VALUES = {'Available', 'Reserved', 'Sold'}


def die(msg: str, code: int = 1):
    print(f'ERROR: {msg}', file=sys.stderr)
    sys.exit(code)


def load_watch(slug: str) -> dict:
    if not WATCHES_JSON.exists():
        die(f'{WATCHES_JSON} missing — run the importer first')
    data = json.loads(WATCHES_JSON.read_text(encoding='utf-8'))
    for w in data:
        if w['slug'] == slug:
            return w
    die(f'slug not found in watches.json: {slug}')


def format_price(raw: str) -> str:
    try:
        amount = float(raw.replace(',', '').replace('$', '').strip())
    except ValueError:
        die(f'price must be numeric, got: {raw!r}')
    # Match existing CSV convention: leading + trailing space around dollar value
    return f' ${amount:,.2f} '


def edit_csv(slug: str, field: str, value: str):
    watch = load_watch(slug)
    brand = watch['brand']
    reference = watch['reference']

    with CSV_PATH.open(encoding='utf-8', newline='') as f:
        rows = list(csv.reader(f))
    if not rows:
        die('CSV is empty')
    header = rows[0]
    try:
        col_idx = header.index(CSV_COLUMN[field])
    except ValueError:
        die(f'column {CSV_COLUMN[field]!r} not found in CSV header')
    try:
        marca_idx = header.index('Marca')
        ref_idx = header.index('Referencia')
    except ValueError:
        die('CSV missing Marca or Referencia column')

    # Match by (Marca, Referencia) — case-insensitive on Marca because CSV uses uppercase.
    matches = [
        i for i, row in enumerate(rows[1:], start=1)
        if len(row) > max(marca_idx, ref_idx)
        and row[marca_idx].strip().lower() == brand.lower()
        and row[ref_idx].strip() == reference
    ]
    if len(matches) == 0:
        die(f'no CSV row matches brand={brand!r} ref={reference!r}')
    if len(matches) > 1:
        die(f'multiple CSV rows match brand={brand!r} ref={reference!r}: {matches}')
    row_idx = matches[0]

    if field == 'price':
        new_cell = format_price(value)
    elif field in SINO_FIELDS:
        if value not in ('SI', 'NO'):
            die(f'{field} value must be "SI" or "NO", got: {value!r}')
        new_cell = value
    else:
        die(f'internal: unhandled field {field!r}')

    old_cell = rows[row_idx][col_idx]
    if old_cell == new_cell:
        print(f'no change: {brand} {reference} {field} already {new_cell!r}')
        return False
    rows[row_idx][col_idx] = new_cell

    with CSV_PATH.open('w', encoding='utf-8', newline='') as f:
        csv.writer(f).writerows(rows)
    print(f'CSV: {brand} {reference} {field}: {old_cell!r} -> {new_cell!r}')
    return True


def edit_status(slug: str, value: str):
    if value not in STATUS_VALUES:
        die(f'status must be one of {sorted(STATUS_VALUES)}, got: {value!r}')
    if not STATUS_OVERRIDES.exists():
        die(f'{STATUS_OVERRIDES} missing')
    data = json.loads(STATUS_OVERRIDES.read_text(encoding='utf-8'))
    overrides = data.setdefault('overrides', {})
    prev = overrides.get(slug)
    if value == 'Available':
        # Available is the default — remove any override
        if slug not in overrides:
            print(f'no change: {slug} already Available (no override)')
            return False
        del overrides[slug]
    else:
        if prev == value:
            print(f'no change: {slug} already {value}')
            return False
        overrides[slug] = value
    STATUS_OVERRIDES.write_text(json.dumps(data, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
    print(f'status-overrides: {slug}: {prev!r} -> {value!r}')
    return True


def run_importer():
    print('--- running importer ---')
    result = subprocess.run(
        ['python3', str(IMPORTER)],
        cwd=str(REPO),
        capture_output=True,
        text=True,
    )
    sys.stdout.write(result.stdout)
    sys.stderr.write(result.stderr)
    if result.returncode != 0:
        die(f'importer failed with exit {result.returncode}', code=result.returncode)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--slug', required=True)
    ap.add_argument('--field', required=True, choices=['price', 'hasBox', 'hasPapers', 'status'])
    ap.add_argument('--value', required=True)
    args = ap.parse_args()

    if args.field == 'status':
        changed = edit_status(args.slug, args.value)
    else:
        changed = edit_csv(args.slug, args.field, args.value)

    if changed:
        run_importer()


if __name__ == '__main__':
    main()
