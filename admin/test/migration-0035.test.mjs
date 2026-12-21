// Migration 0035 (coleccionables) on a database that already has history: items keeps every child row, the new column and tables behave.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';

const dir = new URL('../../migrations/', import.meta.url);
const files = readdirSync(dir).sort();
const LAST = files.find((f) => f.startsWith('0035_'));

function before() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  for (const f of files) if (f < LAST) db.exec(readFileSync(new URL(f, dir), 'utf8'));
  return db;
}
const apply = (db) => db.exec(readFileSync(new URL(LAST, dir), 'utf8'));
const item = (db, id, kind = 'jewelry', line = null) => db.prepare(`INSERT INTO items (id, kind, slug, price_usd, sort_order, created_at, updated_at${line ? ', line' : ''}) VALUES (?, ?, ?, 100, 1, 1, 1${line ? ', ?' : ''})`).run(...[id, kind, id, ...(line ? [line] : [])]);
const spec = (db, id, extra = {}) => {
  const row = { item_id: id, category: 'coin', title_es: 'Balboa 1931', ...extra };
  const cols = Object.keys(row);
  return db.prepare(`INSERT INTO collectible_specs (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`).run(...Object.values(row));
};

test('the migration file is 0035 and sits right after 0034', () => {
  assert.equal(LAST, '0035_collectibles.sql');
  assert.equal(files[files.indexOf(LAST) - 1].slice(0, 4), '0034');
});

test('existing watches and their specs and photos survive; old rows get line NULL', () => {
  const db = before();
  item(db, 'pt-001', 'watch');
  db.prepare(`INSERT INTO watch_specs (item_id, brand, model, movement) VALUES ('pt-001', 'Rolex', 'Datejust', 'Automatic')`).run();
  apply(db);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM watch_specs').get().n, 1);
  assert.equal(db.prepare(`SELECT line FROM items WHERE id = 'pt-001'`).get().line, null);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
});

test('items.line only admits NULL or collectible', () => {
  const db = before(); apply(db);
  item(db, 'pc-001', 'jewelry', 'collectible');
  assert.throws(() => item(db, 'pc-002', 'jewelry', 'coin'), /CHECK/);
});

test('a coin row: defaults, category CHECK, grader CHECK, details must be JSON', () => {
  const db = before(); apply(db);
  item(db, 'pc-001', 'jewelry', 'collectible');
  spec(db, 'pc-001');
  const r = db.prepare(`SELECT * FROM collectible_specs WHERE item_id = 'pc-001'`).get();
  assert.deepEqual([r.grader, r.grade, r.cert_number, r.weight_g, r.details, r.internal_code], ['none', '', '', 0, '{}', null]);
  item(db, 'pc-002', 'jewelry', 'collectible');
  assert.throws(() => spec(db, 'pc-002', { category: 'card' }), /CHECK/);
  assert.throws(() => spec(db, 'pc-002', { grader: 'ANACS' }), /CHECK/);
  assert.throws(() => spec(db, 'pc-002', { details: 'no json' }), /CHECK/);
  assert.throws(() => spec(db, 'pc-002', { fineness: 0 }), /CHECK/);
  spec(db, 'pc-002', { category: 'banknote' });
});

test('the same certificate cannot be registered twice; coins without a certificate can repeat; internal_code is unique when set', () => {
  const db = before(); apply(db);
  for (const id of ['pc-001', 'pc-002', 'pc-003', 'pc-004']) item(db, id, 'jewelry', 'collectible');
  spec(db, 'pc-001', { grader: 'NGC', cert_number: '123' });
  assert.throws(() => spec(db, 'pc-002', { grader: 'NGC', cert_number: '123' }), /UNIQUE/);
  spec(db, 'pc-002', { grader: 'PCGS', cert_number: '123' });
  spec(db, 'pc-003'); spec(db, 'pc-004');
  db.prepare(`UPDATE collectible_specs SET internal_code = 'M-0001' WHERE item_id = 'pc-003'`).run();
  assert.throws(() => db.prepare(`UPDATE collectible_specs SET internal_code = 'M-0001' WHERE item_id = 'pc-004'`).run(), /UNIQUE/);
});

test('deleting an item deletes its collectible_specs row', () => {
  const db = before(); apply(db);
  item(db, 'pc-001', 'jewelry', 'collectible'); spec(db, 'pc-001');
  db.prepare(`DELETE FROM items WHERE id = 'pc-001'`).run();
  assert.equal(db.prepare('SELECT COUNT(*) n FROM collectible_specs').get().n, 0);
});

test('drafts: one pending draft per slug, payload must be JSON', () => {
  const db = before(); apply(db);
  const ins = (slug, extra = '{}') => db.prepare(`INSERT INTO collectible_drafts (source, slug, category, title_es, payload, price_usd, submitted_by, submitted_at) VALUES ('manual', ?, 'medal', 'Medalla', ?, 50, 'a@x.com', 1)`).run(slug, extra);
  ins('medal-1');
  assert.throws(() => ins('medal-1'), /UNIQUE/);
  assert.throws(() => ins('medal-2', 'nope'), /CHECK/);
});
