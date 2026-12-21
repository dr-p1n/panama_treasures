// Migration 0036 (the grader CHECK goes away) on a database with collectibles already in it: rows, indexes and the link to items survive.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';

const dir = new URL('../../migrations/', import.meta.url);
const files = readdirSync(dir).sort();
const LAST = files.find((f) => f.startsWith('0036_'));

function before() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  for (const f of files) if (f < LAST) db.exec(readFileSync(new URL(f, dir), 'utf8'));
  return db;
}
const apply = (db) => db.exec(readFileSync(new URL(LAST, dir), 'utf8'));
const coin = (db, id, extra = {}) => {
  db.prepare(`INSERT INTO items (id, kind, slug, price_usd, sort_order, created_at, updated_at, line) VALUES (?, 'jewelry', ?, 100, 1, 1, 1, 'collectible')`).run(id, id);
  const row = { item_id: id, category: 'coin', title_es: 'Balboa 1931', ...extra };
  const cols = Object.keys(row);
  db.prepare(`INSERT INTO collectible_specs (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`).run(...Object.values(row));
};
const rows = (db) => db.prepare('SELECT * FROM collectible_specs ORDER BY item_id').all();
const indexes = (db) => db.prepare(`SELECT name, sql FROM sqlite_master WHERE type = 'index' AND tbl_name = 'collectible_specs' AND sql IS NOT NULL ORDER BY name`).all();

test('the migration file is 0036 and sits right after 0035', () => {
  assert.equal(files[files.indexOf(LAST) - 1].slice(0, 4), '0035');
});

test('existing pieces are copied unchanged and the three indexes come back', () => {
  const db = before();
  coin(db, 'pc-001', { title_en: 'Balboa', issuer_country: 'PA', denomination: '1 balboa', year_num: 1931, year_text: '1931', mint_mark: 'S', catalog_ref: 'KM 13', material: 'Plata',
    fineness: 900, weight_g: 26.73, diameter_mm: 38.1, grader: 'NGC', grade: 'MS 63', cert_number: '123', internal_code: 'M-1', details: '{"a":1}' });
  coin(db, 'pc-002');
  const was = { rows: rows(db), indexes: indexes(db) };
  apply(db);
  assert.deepEqual(rows(db), was.rows);
  assert.deepEqual(indexes(db), was.indexes);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
});

test('PMG is stored; the certificate stays unique per grader and deleting the item still removes its specs', () => {
  const db = before(); apply(db);
  coin(db, 'pc-001', { category: 'banknote', grader: 'PMG', grade: '66', cert_number: '9' });
  assert.throws(() => coin(db, 'pc-002', { grader: 'PMG', cert_number: '9' }), /UNIQUE/);
  db.prepare(`DELETE FROM items WHERE id = 'pc-001'`).run();
  assert.deepEqual(rows(db).filter((r) => r.item_id === 'pc-001'), []);
});
