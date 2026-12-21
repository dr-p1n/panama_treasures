#!/usr/bin/env python3
"""
Round-trip gate for the D1 inventory pipeline. No network, no wrangler.

    seed a throwaway SQLite (same migrations as D1) from src/data/watches.json
      -> scripts/export-d1-to-csv.py -> scripts/import-catalog-csv.py

Scenarios:
  A  unchanged D1 regenerates watches.ts, watches.json, public/_redirects and
     next.config.mjs BYTE-IDENTICAL to what is on disk (the acceptance gate);
  B  one price edit changes that piece's price and nothing else;
  C  a Sold flip changes that piece's status and nothing else;
  D  deleting a piece leaves every other id untouched (the legacy importer
     would have shifted them) and tombstones the removed slug.

The files the pipeline writes are snapshotted first and ALWAYS restored, so this
never leaves the working tree dirty. The baseline is what is on disk, so run it
on a clean checkout (CI) or after committing a legitimate regeneration.

    python3 scripts/test-d1-roundtrip.py        # npm run test:d1-roundtrip
"""
import json
import sqlite3
import subprocess
import sys
import tempfile
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
SCRIPTS = REPO / 'scripts'
GENERATED = [
    REPO / 'src' / 'data' / 'watches.ts',
    REPO / 'src' / 'data' / 'watches.json',
    REPO / 'public' / '_redirects',
    REPO / 'next.config.mjs',
]
OVERRIDES = REPO / 'scripts' / '_status-overrides.json'  # rewritten by the exporter; restored, not compared
SNAPSHOT = {p: p.read_bytes() for p in GENERATED + [OVERRIDES]}


def restore():
    for p, data in SNAPSHOT.items():
        p.write_bytes(data)


def run(*args):
    r = subprocess.run([sys.executable, *map(str, args)], cwd=REPO, capture_output=True, text=True)
    if r.returncode != 0:
        raise AssertionError(f'{args[0]} failed:\n{r.stdout}\n{r.stderr}')


def build_db(tmp: Path) -> Path:
    db = tmp / 'pt.db'
    conn = sqlite3.connect(db)
    for f in sorted((REPO / 'migrations').glob('*.sql')):
        conn.executescript(f.read_text(encoding='utf-8'))
    conn.close()
    run(SCRIPTS / 'seed-d1-from-watches.py', '--sqlite', db)
    return db


def regenerate(db: Path, tmp: Path):
    csv_path = tmp / 'd1-catalog.csv'
    run(SCRIPTS / 'export-d1-to-csv.py', '--sqlite', db, '--out', csv_path)
    run(SCRIPTS / 'import-catalog-csv.py', csv_path)


def watches_json():
    return {w['id']: w for w in json.loads((REPO / 'src/data/watches.json').read_text(encoding='utf-8'))}


def edit(db: Path, sql: str):
    conn = sqlite3.connect(db)
    conn.execute('PRAGMA foreign_keys = ON')
    with conn:
        conn.execute(sql)
    conn.close()


def scenario(name, fn):
    with tempfile.TemporaryDirectory() as t:
        tmp = Path(t)
        try:
            fn(tmp)
            print(f'ok   {name}')
            return True
        except AssertionError as e:
            print(f'FAIL {name}: {e}')
            return False
        finally:
            restore()


BASE = json.loads(SNAPSHOT[REPO / 'src/data/watches.json'])
BASE_BY_ID = {w['id']: w for w in BASE}
FIRST, SECOND, THIRD = BASE[0]['id'], BASE[1]['id'], BASE[2]['id']


def a_identity(tmp):
    regenerate(build_db(tmp), tmp)
    for p in GENERATED:
        if p.read_bytes() != SNAPSHOT[p]:
            raise AssertionError(f'{p.relative_to(REPO)} differs from what is on disk')


def b_price(tmp):
    db = build_db(tmp)
    edit(db, f"UPDATE items SET price_usd = price_usd + 100 WHERE id = '{FIRST}'")
    regenerate(db, tmp)
    got = watches_json()
    expect = {k: dict(v) for k, v in BASE_BY_ID.items()}
    expect[FIRST]['priceUsd'] += 100
    if got != expect:
        diff = [k for k in expect if got.get(k) != expect[k]]
        raise AssertionError(f'unexpected changes in {diff}')
    for p in GENERATED[2:]:
        if p.read_bytes() != SNAPSHOT[p]:
            raise AssertionError(f'{p.relative_to(REPO)} changed on a price edit')


def c_sold(tmp):
    db = build_db(tmp)
    edit(db, f"UPDATE items SET status = 'Sold' WHERE id = '{SECOND}'")
    regenerate(db, tmp)
    got = watches_json()
    expect = {k: dict(v) for k, v in BASE_BY_ID.items()}
    expect[SECOND]['status'] = 'Sold'
    expect[SECOND]['featured'] = False
    if got != expect:
        diff = [k for k in expect if got.get(k) != expect[k]]
        raise AssertionError(f'unexpected changes in {diff}')


def e_sold_day(tmp):
    # 02:00 UTC on the 16th is 21:00 on the 15th in Panama (UTC-5, no DST): the page must say the 15th.
    ms = 1794794400000
    db = build_db(tmp)
    edit(db, f"UPDATE items SET status = 'Sold', sold_at = {ms} WHERE id = '{SECOND}'")
    regenerate(db, tmp)
    got = watches_json()
    expect = {k: dict(v) for k, v in BASE_BY_ID.items()}
    expect[SECOND]['status'] = 'Sold'
    expect[SECOND]['featured'] = False
    expect[SECOND]['soldAt'] = '2026-11-15'
    if got != expect:
        diff = [k for k in expect if got.get(k) != expect[k]]
        raise AssertionError(f'unexpected changes in {diff}: {got.get(SECOND)}')


def d_removal(tmp):
    db = build_db(tmp)
    removed_slug = BASE_BY_ID[THIRD]['slug']
    edit(db, f"DELETE FROM items WHERE id = '{THIRD}'")
    regenerate(db, tmp)
    got = watches_json()
    expect = {k: v for k, v in BASE_BY_ID.items() if k != THIRD}
    if got != expect:
        diff = sorted(set(got) ^ set(expect)) or [k for k in expect if got.get(k) != expect[k]]
        raise AssertionError(f'ids shifted or data changed: {diff[:5]}')
    redirects = (REPO / 'public/_redirects').read_text(encoding='utf-8')
    if f'/product/{removed_slug}' not in redirects:
        raise AssertionError(f'no tombstone written for {removed_slug}')


def f_back_photo(tmp):
    """A back photo beside the front (catalog/<slug>.back.png) becomes the second entry of `images`; the front stays the cover and nothing else changes."""
    watch = BASE_BY_ID[FIRST]
    front = REPO / 'public' / watch['images'][0].lstrip('/')
    if not front.exists() or front.suffix != '.png':
        raise AssertionError(f'the first watch has no PNG photo to put a back beside: {front}')
    back = front.with_name(f'{watch["slug"]}.back.png')
    if back.exists():
        raise AssertionError(f'{back.name} already exists; the test would delete a real file')
    back.write_bytes(front.read_bytes())
    try:
        regenerate(build_db(tmp), tmp)
        got = watches_json()
    finally:
        back.unlink(missing_ok=True)
    mine = got[FIRST]
    want = [watch['images'][0], f'/images/watches/catalog/{watch["slug"]}.back.png']
    if mine['images'] != want:
        raise AssertionError(f'images should be [front, back], got {mine["images"]}')
    if len(mine.get('imageSizes', [])) != 2:
        raise AssertionError(f'imageSizes should measure both pictures, got {mine.get("imageSizes")}')
    expect = {k: dict(v) for k, v in BASE_BY_ID.items()}
    expect[FIRST]['images'] = want
    expect[FIRST]['imageSizes'] = mine['imageSizes']
    if got != expect:
        diff = [k for k in expect if got.get(k) != expect[k]]
        raise AssertionError(f'a back photo changed more than its own watch: {diff}')


def g_four_photos(tmp):
    """Back, side and detail photos beside the front become entries 2, 3 and 4 of `images`, in that order; the front stays the cover."""
    watch = BASE_BY_ID[FIRST]
    front = REPO / 'public' / watch['images'][0].lstrip('/')
    if not front.exists() or front.suffix != '.png':
        raise AssertionError(f'the first watch has no PNG photo to put photos beside: {front}')
    extras = [front.with_name(f'{watch["slug"]}.{part}.png') for part in ('detail', 'back', 'side')]  # created out of order on purpose
    for f in extras:
        if f.exists():
            raise AssertionError(f'{f.name} already exists; the test would delete a real file')
        f.write_bytes(front.read_bytes())
    try:
        regenerate(build_db(tmp), tmp)
        got = watches_json()
    finally:
        for f in extras:
            f.unlink(missing_ok=True)
    want = [watch['images'][0]] + [f'/images/watches/catalog/{watch["slug"]}.{part}.png' for part in ('back', 'side', 'detail')]
    if got[FIRST]['images'] != want:
        raise AssertionError(f'images should be [front, back, side, detail], got {got[FIRST]["images"]}')


if __name__ == '__main__':
    results = [
        scenario('A  unchanged D1 regenerates the committed files byte-for-byte', a_identity),
        scenario('B  one price edit changes only that price', b_price),
        scenario('C  a Sold flip changes only that status', c_sold),
        scenario('E  a Sold piece carries the Panama day it sold', e_sold_day),
        scenario('D  a deletion keeps every other id and writes a tombstone', d_removal),
        scenario('F  a back photo beside the front becomes the second image of that watch only', f_back_photo),
        scenario('G  back, side and detail photos follow the cover in that order', g_four_photos),
    ]
    sys.exit(0 if all(results) else 1)
