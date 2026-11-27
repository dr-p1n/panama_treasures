#!/usr/bin/env python3
"""
One-off (idempotent) seed: src/data/watches.json -> D1 inventory tables.

Preserves each piece's id and slug, which is the whole point: D1 assigns them
once and the importer then honours them, so enquiries, compare links and Search
Console never see an id move.

    # write SQL, then apply it to the real database (Phase 0 must be done):
    python3 scripts/seed-d1-from-watches.py --out /tmp/seed.sql
    npx wrangler d1 execute pt-inventory --remote --config wrangler.d1.toml --file /tmp/seed.sql

    # or load straight into a local SQLite file (tests, experiments):
    python3 scripts/seed-d1-from-watches.py --sqlite /tmp/pt.db

Every statement is INSERT OR IGNORE: re-running adds nothing and never overwrites
an edit made in D1 since. Migrations must already be applied.
"""
import argparse
import json
from datetime import datetime, timezone
import sqlite3
import sys
import time
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
WATCHES_JSON = REPO / 'src' / 'data' / 'watches.json'


def q(value) -> str:
    """SQL literal for a string/number/None."""
    if value is None:
        return 'NULL'
    if isinstance(value, bool):
        return '1' if value else '0'
    if isinstance(value, (int, float)):
        return repr(value)
    return "'" + str(value).replace("'", "''") + "'"


def build_statements(watches, now_ms: int):
    stmts = []
    for order, w in enumerate(watches, start=1):
        # A Sold piece keeps the Panama day it already carries in watches.json (noon, so no time zone edge moves it);
        # only a Sold piece with no day yet is stamped "now". Without this the round-trip gate passed only on the
        # same Panama day as the newest soldAt and failed the publish workflow from the next day on.
        sold_at = None
        if w['status'] == 'Sold':
            day = w.get('soldAt')
            sold_at = int(datetime.strptime(day, '%Y-%m-%d').replace(tzinfo=timezone.utc).timestamp() * 1000) + 17 * 3600 * 1000 if day else now_ms
        stmts.append(
            'INSERT OR IGNORE INTO items (id, kind, slug, status, price_usd, sort_order, created_at, updated_at, sold_at) '
            f"VALUES ({q(w['id'])}, 'watch', {q(w['slug'])}, {q(w['status'])}, {q(int(w['priceUsd']))}, "
            f'{order}, {now_ms}, {now_ms}, {q(sold_at)});'
        )
        stmts.append(
            'INSERT OR IGNORE INTO watch_specs (item_id, brand, model, reference, movement, case_size_mm, has_box, has_papers) '
            f"VALUES ({q(w['id'])}, {q(w['brand'])}, {q(w['model'])}, {q(w.get('reference', ''))}, {q(w['movement'])}, "
            f"{q(w['caseSizeMm'])}, {q(bool(w['hasBox']))}, {q(bool(w['hasPapers']))});"
        )
        # Only log a 'created' event when the item row was actually inserted now.
        stmts.append(
            'INSERT INTO item_events (item_id, field, old_value, new_value, actor, at) '
            f"SELECT {q(w['id'])}, 'created', NULL, {q(w['slug'])}, 'seed', {now_ms} "
            f"WHERE NOT EXISTS (SELECT 1 FROM item_events WHERE item_id = {q(w['id'])} AND field = 'created');"
        )
    stmts.append(
        f"INSERT OR IGNORE INTO meta (key, value) VALUES ('last_change_at', '{now_ms}');"
    )
    return stmts


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--watches', default=str(WATCHES_JSON), help='watches.json to read')
    ap.add_argument('--out', help='write SQL to this file instead of stdout')
    ap.add_argument('--sqlite', help='apply directly to this SQLite file (migrations already applied)')
    args = ap.parse_args()

    watches = json.loads(Path(args.watches).read_text(encoding='utf-8'))
    stmts = build_statements(watches, int(time.time() * 1000))

    if args.sqlite:
        conn = sqlite3.connect(args.sqlite)
        with conn:
            for s in stmts:
                conn.execute(s)
        n = conn.execute('SELECT COUNT(*) FROM items').fetchone()[0]
        print(f'Seeded {args.sqlite}: {n} items', file=sys.stderr)
        return
    sql = '\n'.join(stmts) + '\n'
    if args.out:
        Path(args.out).write_text(sql, encoding='utf-8')
        print(f'Wrote {args.out}: {len(watches)} watches', file=sys.stderr)
    else:
        sys.stdout.write(sql)


if __name__ == '__main__':
    main()
