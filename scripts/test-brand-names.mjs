// Gate for how the site spells each brand. No Cloudflare: a local SQLite file and the real importer.
//   A  the exporter writes D1's brand_names as sorted JSON, and a second run changes nothing;
//   B  no brand_names table (migration 0020 not applied) is a clean no-op that leaves the file alone;
//   C  the importer: a brand that is not listed imports in title case (Breguet, Vacheron Constantin), a listed one takes the admin's spelling,
//      spaces and case in the CSV do not matter, and without the exported file the built-in map is used;
//   D  the switch: only `enabled: false` keeps a brand off the site (the five brands the code used to exclude start off, any brand can be
//      switched off or on), and there is no price ceiling.
//
//   node --test scripts/test-brand-names.mjs        # npm run test:brand-names
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { REPO } from './content-modules.mjs';

const work = mkdtempSync(join(tmpdir(), 'pt-brand-names-'));
test.after(() => rmSync(work, { recursive: true, force: true }));

function fixture(name, { migrations = true } = {}) {
  const root = join(work, name);
  mkdirSync(join(root, 'scripts'), { recursive: true });
  const path = join(work, `${name}.db`);
  const db = new DatabaseSync(path);
  const dir = join(REPO, 'migrations');
  for (const f of readdirSync(dir).sort()) {
    if (!migrations && /^00(20|21|22)/.test(f)) continue; // 0022 (country) needs the table 0020 creates
    db.exec(readFileSync(join(dir, f), 'utf8'));
  }
  return { root, path, db, out: join(root, 'scripts', '_brand-names.json') };
}
/** Run the exporter; returns what it printed (stderr and stdout) and throws if it exits non-zero. */
const exportNames = (f) => {
  const r = spawnSync(process.execPath, [join(REPO, 'scripts', 'export-brand-names-from-d1.mjs'), '--sqlite', f.path, '--root', f.root], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return `${r.stdout}${r.stderr}`;
};

test('A: the exporter writes every row as sorted JSON; a second run is identical', () => {
  const f = fixture('a');
  f.db.prepare(`INSERT INTO brand_names (key, display, updated_at, updated_by) VALUES ('JAEGER LECOULTRE', 'Jaeger-LeCoultre', 1, 'x@x.com')`).run();
  f.db.prepare(`DELETE FROM brand_names WHERE key = 'SEIKO'`).run(); // an owner removed one: it is not exported
  f.db.prepare(`UPDATE brand_names SET enabled = 0 WHERE key = 'HUBLOT'`).run(); // and switched another off
  f.db.close();
  exportNames(f);
  const first = readFileSync(f.out, 'utf8');
  const names = JSON.parse(first);
  assert.deepEqual(names['JAEGER LECOULTRE'], { display: 'Jaeger-LeCoultre', enabled: true });
  assert.deepEqual(names['TAG HEUER'], { display: 'TAG Heuer', enabled: true });
  assert.deepEqual(names.TISSOT, { display: 'Tissot', enabled: false }, 'the brands the code used to exclude start switched off');
  assert.equal(names.HUBLOT.enabled, false);
  assert.equal('SEIKO' in names, false);
  assert.deepEqual(Object.keys(names), [...Object.keys(names)].sort());
  assert.ok(first.endsWith('}\n'));
  exportNames(f);
  assert.equal(readFileSync(f.out, 'utf8'), first);
});

test('B: no brand_names table leaves the file as it was and exits 0', () => {
  const f = fixture('b', { migrations: false });
  f.db.close();
  writeFileSync(f.out, '{"ROLEX": "Rolex"}\n');
  exportNames(f);
  assert.equal(readFileSync(f.out, 'utf8'), '{"ROLEX": "Rolex"}\n');
  const none = fixture('b2', { migrations: false });
  none.db.close();
  exportNames(none);
  assert.equal(existsSync(none.out), false);
});

test('B2: brand_names without the `enabled` column (0021 not applied) exports nothing: the excluded brands must not come back on', () => {
  const f = fixture('b3', { migrations: false });
  f.db.exec(readFileSync(join(REPO, 'migrations', '0020_brand_names.sql'), 'utf8'));
  f.db.close();
  writeFileSync(f.out, '{"TISSOT": {"display": "Tissot", "enabled": false}}\n');
  assert.match(exportNames(f), /not exported|migrations 0020 and 0021/i);
  assert.equal(readFileSync(f.out, 'utf8'), '{"TISSOT": {"display": "Tissot", "enabled": false}}\n');
});

/** Run the real importer's build_watches on a CSV of brands, with a given names file (or none). Returns brand per piece. */
function importBrands(rows, names, price = '$9,000') {
  const dir = mkdtempSync(join(work, 'imp-'));
  const csv = join(dir, 'c.csv');
  writeFileSync(csv, `Marca,Referencia,Modelo,Size,Movement,Caja,Papeles,Precio\n${rows.map(([b, ref]) => `${b},${ref},Modelo,38,Automatic,Si,Si,"${price}"`).join('\n')}\n`);
  const namesPath = join(dir, 'names.json');
  if (names) writeFileSync(namesPath, JSON.stringify(names));
  const py = `
import importlib.util, json, sys
from pathlib import Path
spec = importlib.util.spec_from_file_location('imp', ${JSON.stringify(join(REPO, 'scripts', 'import-catalog-csv.py'))})
m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
m.BRAND_NAMES_PATH = Path(${JSON.stringify(namesPath)})
import io, contextlib
with contextlib.redirect_stdout(io.StringIO()):
    # a status override forces a piece in without a photo on disk: only the brand spelling is under test here
    slugs = {s: 'Available' for s in json.loads(${JSON.stringify(JSON.stringify(rows.map(([b, ref]) => `${b.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-modelo-${ref.toLowerCase()}`)))})}
    out = m.build_watches(Path(${JSON.stringify(csv)}), {}, slugs)
print(json.dumps([w['brand'] for w in out]))`;
  return JSON.parse(execFileSync('python3', ['-I', '-c', py], { encoding: 'utf8' }));
}

test('C1: a brand that is not listed imports in title case; spaces and case in the CSV do not matter', () => {
  const brands = importBrands([['breguet', '5177'], ['VACHERON-constantin', '1'], ['Rolex', '2']], { ROLEX: 'Rolex' });
  assert.deepEqual(brands, ['Breguet', 'Vacheron-Constantin', 'Rolex']);
});

test('C2: a listed brand takes the spelling the admin saved, however it is typed', () => {
  const names = { 'JAEGER LECOULTRE': 'Jaeger-LeCoultre', 'VACHERON CONSTANTIN': 'Vacheron Constantin' };
  const out = importBrands([['jaeger   lecoultre', '1'], ['VACHERON constantin', '2']], names);
  assert.deepEqual(out, ['Jaeger-LeCoultre', 'Vacheron Constantin']);
});

test('C3: without the exported file the built-in map is used (TAG Heuer, IWC), so nothing changes until the first export', () => {
  assert.deepEqual(importBrands([['tag heuer', '1'], ['iwc', '2'], ['Breguet', '3']], null), ['TAG Heuer', 'IWC', 'Breguet']);
});

test('C4: without the exported file the five built-in excluded brands are still dropped', () => {
  assert.deepEqual(importBrands([['tissot', '1'], ['Breguet', '2']], null), ['Breguet']);
});

const entry = (display, enabled) => ({ display, enabled });

test('D1: the exported switch decides: a brand off is dropped, a brand the code used to exclude is sold once it is on', () => {
  const names = { TISSOT: entry('Tissot', true), SEIKO: entry('Seiko', false), BREGUET: entry('Breguet', true) };
  assert.deepEqual(importBrands([['Tissot', '1'], ['seiko', '2'], ['Breguet', '3']], names), ['Tissot', 'Breguet']);
});

test('D2: a brand with no entry is sold (nothing has to be registered), and switching one off needs only its key', () => {
  assert.deepEqual(importBrands([['Vacheron Constantin', '1'], ['Casio', '2']], { CASIO: entry('Casio', false) }), ['Vacheron Constantin']);
});

test('D3: no price ceiling: $120,000 and $2,500,000 import; a price under $50 is still dropped', () => {
  assert.deepEqual(importBrands([['Patek Philippe', '1']], null, '$120,000'), ['Patek Philippe']);
  assert.deepEqual(importBrands([['Patek Philippe', '1']], null, '$2,500,000'), ['Patek Philippe']);
  assert.deepEqual(importBrands([['Patek Philippe', '1']], null, '$20'), []);
});
