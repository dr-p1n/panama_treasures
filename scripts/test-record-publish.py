#!/usr/bin/env python3
"""Gate for scripts/record-publish-to-d1.py (no network): it writes the two meta keys, overwrites on a rerun, and refuses an empty catalog."""
import json
import sqlite3
import subprocess
import sys
import tempfile
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
SCRIPT = REPO / 'scripts' / 'record-publish-to-d1.py'


def run(*args, expect_ok=True):
    r = subprocess.run([sys.executable, str(SCRIPT), *map(str, args)], cwd=REPO, capture_output=True, text=True)
    assert (r.returncode == 0) == expect_ok, f'unexpected exit {r.returncode}: {r.stderr}'
    return r


def meta(db):
    conn = sqlite3.connect(db)
    out = dict(conn.execute('SELECT key, value FROM meta'))
    conn.close()
    return out


with tempfile.TemporaryDirectory() as tmp:
    tmp = Path(tmp)
    db = tmp / 'pt.db'
    conn = sqlite3.connect(db)
    for f in sorted((REPO / 'migrations').glob('*.sql')):
        conn.executescript(f.read_text(encoding='utf-8'))
    conn.execute("INSERT INTO meta (key, value) VALUES ('last_change_at', '5')")
    conn.commit()
    conn.close()

    run('--sqlite', db, '--at', 1700000000000)
    m = meta(db)
    state = json.loads(m['published_state'])
    watches = json.loads((REPO / 'src' / 'data' / 'watches.json').read_text(encoding='utf-8'))
    assert m['last_published_at'] == '1700000000000' and m['last_change_at'] == '5'
    assert len(state) == len(watches) and all(set(v) == {'s', 'p', 'b', 'a'} for v in state.values())
    w = watches[0]
    assert state[w['slug']] == {'s': w['status'], 'p': int(w['priceUsd']), 'b': bool(w['hasBox']), 'a': bool(w['hasPapers'])}
    print('ok   writes last_published_at and published_state, leaves last_change_at alone')

    run('--sqlite', db, '--at', 1700000099999)
    assert meta(db)['last_published_at'] == '1700000099999'
    print('ok   a rerun overwrites instead of failing')

    empty = tmp / 'empty.json'
    empty.write_text('[]')
    run('--sqlite', db, '--watches', empty, expect_ok=False)
    assert meta(db)['last_published_at'] == '1700000099999'
    print('ok   refuses an empty catalog and writes nothing')
