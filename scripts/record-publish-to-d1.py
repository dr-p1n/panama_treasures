#!/usr/bin/env python3
"""
Tell D1 what the public site was just published with.

The admin needs two facts it cannot see from inside a Worker:
  * meta.last_published_at  - when the export that produced this snapshot started
                              (edits made while the job ran stay "unpublished");
  * meta.published_state    - slug -> {s: status, p: price, b: box, a: papers} for every
                              piece that made it into src/data/watches.json, i.e. what is
                              really on the site. A piece in D1 that is not in this map was
                              dropped by the importer (no photo, price out of range, ...).

Run by .github/workflows/publish-inventory.yml after every publish, including the
"snapshot unchanged" runs, so the admin's "unpublished changes" banner clears.

    python3 scripts/record-publish-to-d1.py --at 1763000000000 [--sqlite PATH]

Without --sqlite it writes to the real D1 over Cloudflare's REST API from
CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN and D1_DATABASE_ID (same as the exporter).
"""
import argparse
import json
import os
import sqlite3
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
WATCHES_JSON = REPO / 'src' / 'data' / 'watches.json'

UPSERT = 'INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'


def published_state(watches) -> dict:
    return {
        w['slug']: {'s': w['status'], 'p': int(w['priceUsd']), 'b': bool(w['hasBox']), 'a': bool(w['hasPapers'])}
        for w in watches
    }


def write_sqlite(path: str, rows):
    conn = sqlite3.connect(path)
    with conn:
        for k, v in rows:
            conn.execute(UPSERT, (k, v))
    conn.close()


def write_d1(rows):
    try:
        account = os.environ['CLOUDFLARE_ACCOUNT_ID']
        # A secret pasted with a trailing line break is rejected by http.client ("Invalid header value"); Node ignores it. Strip it.
        token = os.environ['CLOUDFLARE_API_TOKEN'].strip()
        database = os.environ['D1_DATABASE_ID']
    except KeyError as e:
        raise SystemExit(f'Missing environment variable {e.args[0]} (need CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN, D1_DATABASE_ID)')
    for k, v in rows:
        req = urllib.request.Request(
            f'https://api.cloudflare.com/client/v4/accounts/{account}/d1/database/{database}/query',
            data=json.dumps({'sql': UPSERT, 'params': [k, v]}).encode(),
            headers={'Authorization': f'Bearer {token}', 'Content-Type': 'application/json'},
            method='POST',
        )
        try:
            with urllib.request.urlopen(req, timeout=60) as resp:
                body = json.load(resp)
        except urllib.error.HTTPError as e:
            raise SystemExit(f'D1 write failed: HTTP {e.code} {e.read().decode()[:400]}')
        if not body.get('success'):
            raise SystemExit(f'D1 write failed: {body.get("errors")}')


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--at', type=int, help='unix ms to record as last_published_at (default: now)')
    ap.add_argument('--watches', default=str(WATCHES_JSON))
    ap.add_argument('--sqlite', help='write to this SQLite file instead of the real D1')
    args = ap.parse_args()

    watches = json.loads(Path(args.watches).read_text(encoding='utf-8'))
    if not watches:
        raise SystemExit('watches.json is empty; refusing to record an empty publish.')
    at = args.at if args.at is not None else int(time.time() * 1000)
    rows = [
        ('published_state', json.dumps(published_state(watches), separators=(',', ':'), sort_keys=True)),
        ('last_published_at', str(at)),
    ]
    (write_sqlite(args.sqlite, rows) if args.sqlite else write_d1(rows))
    print(f'Recorded publish at {at} with {len(watches)} pieces', file=sys.stderr)


if __name__ == '__main__':
    main()
