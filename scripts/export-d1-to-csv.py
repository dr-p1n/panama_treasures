#!/usr/bin/env python3
"""
Export D1 inventory -> the CSV shape scripts/import-catalog-csv.py reads.

The importer stays the generator of watches.ts/json and the tombstone redirects;
this script only changes what feeds it. Output columns:

    Marca, Referencia, Modelo, Size (MM), Movement, Caja, Papeles, Precio, Id, Slug

(the first eight are the legacy catalog columns, Id and Slug are the optional
extras the importer honours). It also rewrites the `overrides` map in
scripts/_status-overrides.json from item statuses, keeping the file's other keys.

Sources:
    --sqlite PATH   a local SQLite file (tests)
    (default)       the real D1 over Cloudflare's REST API, from environment:
                    CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN, D1_DATABASE_ID

    python3 scripts/export-d1-to-csv.py --out /tmp/d1-catalog.csv
    python3 scripts/import-catalog-csv.py /tmp/d1-catalog.csv
"""
import argparse
from datetime import datetime, timezone
import csv
import json
import os
import sqlite3
import sys
import urllib.error
import urllib.request
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
OVERRIDES_PATH = REPO / 'scripts' / '_status-overrides.json'

QUERY = """
SELECT i.id, i.slug, i.status, i.price_usd, i.sold_at,
       w.brand, w.model, w.reference, w.movement, w.case_size_mm, w.has_box, w.has_papers
FROM items i
JOIN watch_specs w ON w.item_id = i.id
WHERE i.kind = 'watch'
ORDER BY i.sort_order, i.id
"""

HEADER = ['Marca', 'Referencia', 'Modelo', 'Size (MM)', 'Movement', 'Caja', 'Papeles', 'Precio', 'Id', 'Slug', 'Vendido']


def fetch_sqlite(path: str):
    conn = sqlite3.connect(path)
    conn.row_factory = sqlite3.Row
    return [dict(r) for r in conn.execute(QUERY)]


def fetch_d1():
    try:
        account = os.environ['CLOUDFLARE_ACCOUNT_ID']
        # A secret pasted with a trailing line break is rejected by http.client ("Invalid header value"); Node ignores it. Strip it.
        token = os.environ['CLOUDFLARE_API_TOKEN'].strip()
        database = os.environ['D1_DATABASE_ID']
    except KeyError as e:
        raise SystemExit(f'Missing environment variable {e.args[0]} (need CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN, D1_DATABASE_ID)')
    req = urllib.request.Request(
        f'https://api.cloudflare.com/client/v4/accounts/{account}/d1/database/{database}/query',
        data=json.dumps({'sql': QUERY}).encode(),
        headers={'Authorization': f'Bearer {token}', 'Content-Type': 'application/json'},
        method='POST',
    )
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            body = json.load(resp)
    except urllib.error.HTTPError as e:
        raise SystemExit(f'D1 query failed: HTTP {e.code} {e.read().decode()[:400]}')
    if not body.get('success'):
        raise SystemExit(f'D1 query failed: {body.get("errors")}')
    return body['result'][0]['results']


def fmt_size(v) -> str:
    v = float(v or 0)
    return str(int(v)) if v == int(v) else repr(v)


def sold_day(r) -> str:
    """The Panama calendar day (UTC-5, no DST) a piece was marked Sold, as YYYY-MM-DD; empty for any other status."""
    ms = r.get('sold_at')
    if r['status'] != 'Sold' or not ms:
        return ''
    return datetime.fromtimestamp(int(ms) / 1000 - 5 * 3600, tz=timezone.utc).strftime('%Y-%m-%d')


def to_row(r) -> list:
    return [
        r['brand'], r['reference'] or '', r['model'], fmt_size(r['case_size_mm']), r['movement'],
        'SI' if r['has_box'] else 'NO', 'SI' if r['has_papers'] else 'NO',
        str(int(r['price_usd'])), r['id'], r['slug'], sold_day(r),
    ]


def write_overrides(rows, path: Path):
    existing = json.loads(path.read_text(encoding='utf-8')) if path.exists() else {}
    existing['overrides'] = {r['slug']: r['status'] for r in rows if r['status'] != 'Available'}
    path.write_text(json.dumps(existing, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--out', required=True, help='CSV path to write')
    ap.add_argument('--sqlite', help='read from this SQLite file instead of the real D1')
    ap.add_argument('--overrides', default=str(OVERRIDES_PATH), help='status overrides file to rewrite')
    args = ap.parse_args()

    rows = fetch_sqlite(args.sqlite) if args.sqlite else fetch_d1()
    if not rows:
        raise SystemExit('Export returned 0 watches; refusing to write an empty catalog.')

    with open(args.out, 'w', encoding='utf-8', newline='') as f:
        w = csv.writer(f, lineterminator='\n')
        w.writerow(HEADER)
        for r in rows:
            w.writerow(to_row(r))
    write_overrides(rows, Path(args.overrides))
    sold = sum(1 for r in rows if r['status'] != 'Available')
    print(f'Exported {len(rows)} watches ({sold} not Available) -> {args.out}', file=sys.stderr)


if __name__ == '__main__':
    main()
