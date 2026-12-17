// Migration 0018 against a database that already has history: the sales and clicks that existed before it are carried over, not lost or invented.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';

const dir = new URL('../../migrations/', import.meta.url);
const files = readdirSync(dir).sort();
const LAST = files.find((f) => f.startsWith('0018_'));

function before() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  for (const f of files) if (f < LAST) db.exec(readFileSync(new URL(f, dir), 'utf8'));
  return db;
}
const apply = (db) => db.exec(readFileSync(new URL(LAST, dir), 'utf8'));
const item = (db, id, status, price, soldAt) => db.prepare(`INSERT INTO items (id, kind, slug, status, price_usd, sort_order, created_at, updated_at, sold_at) VALUES (?, 'watch', ?, ?, ?, 1, 1, 1, ?)`).run(id, id, status, price, soldAt ?? null);
const camp = (db, id, status, s, e) => db.prepare(`INSERT INTO campaigns (id, slug, status, starts_at, ends_at, created_at, updated_at, updated_by) VALUES (?, ?, ?, ?, ?, 1, 1, 'x')`).run(id, id, status, s, e);
const listed = (db, c, i, price) => db.prepare(`INSERT INTO campaign_items (campaign_id, item_id, position, price_usd) VALUES (?, ?, 1, ?)`).run(c, i, price);

test('the migration file is 0018 and sits right after 0017', () => {
  assert.equal(LAST, '0018_campaign_sales_spend.sql');
  assert.equal(files[files.indexOf(LAST) - 1].slice(0, 4), '0017');
});

test('existing Sold pieces become sales: inside a published campaign window they are attributed (and pending), the rest are plain', () => {
  const db = before();
  camp(db, 'cmp-001', 'archived', 1000, 2000);   // ended and archived: it still gets its sales
  camp(db, 'cmp-002', 'draft', 1000, 2000);      // a draft never claims anything
  item(db, 'pt-001', 'Sold', 900, 1500); listed(db, 'cmp-001', 'pt-001', 700);
  item(db, 'pt-002', 'Sold', 400, 1500); listed(db, 'cmp-001', 'pt-002', null);
  item(db, 'pt-003', 'Sold', 300, 1500);                                     // sold in the window but not listed
  item(db, 'pt-004', 'Sold', 200, 5000); listed(db, 'cmp-001', 'pt-004', 100); // listed but sold after the window
  item(db, 'pt-005', 'Sold', 100, null);                                     // Sold without a date: nothing to place in time
  item(db, 'pt-006', 'Available', 100, null);
  item(db, 'pt-007', 'Sold', 50, 1500); listed(db, 'cmp-002', 'pt-007', 10);  // only a draft lists it
  apply(db);
  const rows = Object.fromEntries(db.prepare(`SELECT * FROM item_sales`).all().map((r) => [r.item_id, { ...r }]));
  assert.deepEqual(Object.keys(rows).sort(), ['pt-001', 'pt-002', 'pt-003', 'pt-004', 'pt-007']);
  assert.deepEqual([rows['pt-001'].campaign_id, rows['pt-001'].price_usd, rows['pt-001'].list_price_usd, rows['pt-001'].confirmed_at], ['cmp-001', 700, 700, null]);
  assert.deepEqual([rows['pt-002'].campaign_id, rows['pt-002'].price_usd], ['cmp-001', 400], 'a NULL campaign price means the catalog price');
  for (const id of ['pt-003', 'pt-004', 'pt-007']) {
    assert.equal(rows[id].campaign_id, null, id);
    assert.equal(rows[id].confirmed_at, 1500 * (id === 'pt-004' ? 10 / 3 : 1), id); // nothing to confirm
  }
  assert.ok(Object.values(rows).every((r) => r.origin === 'backfill' && r.voided_at === null));
});

test('two campaigns that overlap: the one that started last gets the old sale', () => {
  const db = before();
  camp(db, 'cmp-001', 'ready', 1000, 3000);
  camp(db, 'cmp-002', 'ready', 1200, 3000);
  item(db, 'pt-001', 'Sold', 900, 1500); listed(db, 'cmp-001', 'pt-001', 800); listed(db, 'cmp-002', 'pt-001', 700);
  apply(db);
  assert.deepEqual({ ...db.prepare(`SELECT campaign_id, price_usd FROM item_sales`).get() }, { campaign_id: 'cmp-002', price_usd: 700 });
});

test('WhatsApp clicks of the campaign channel get their campaign only when exactly one published window matches', () => {
  const db = before();
  camp(db, 'cmp-001', 'archived', 1000, 2000);
  camp(db, 'cmp-002', 'ready', 5000, 7000);
  camp(db, 'cmp-003', 'ready', 5500, 6000); // overlaps cmp-002
  const q = db.prepare(`INSERT INTO enquiries (channel, created_at) VALUES (?, ?)`);
  q.run('campaign', 1500); q.run('campaign', 5200); q.run('campaign', 5700); q.run('campaign', 9000); q.run('home', 1500);
  apply(db);
  const got = db.prepare(`SELECT created_at, channel, campaign_id FROM enquiries ORDER BY id`).all().map((r) => ({ ...r }));
  assert.deepEqual(got.map((r) => r.campaign_id), ['cmp-001', 'cmp-002', null, null, null]);
});

test('constraints: one open sale per piece, channel and money rules, spend date shape', () => {
  const db = before();
  apply(db);
  const sale = (extra = '') => db.prepare(`INSERT INTO item_sales (item_id, sold_at, list_price_usd, price_usd, created_by, created_at, updated_at${extra ? ', voided_at' : ''}) VALUES ('pt-001', 1, 10, 10, 'x', 1, 1${extra ? ', 5' : ''})`).run();
  sale();
  assert.throws(() => sale(), /UNIQUE/);
  sale('voided'); // a voided one beside it is fine
  assert.throws(() => db.prepare(`INSERT INTO item_sales (item_id, sold_at, list_price_usd, price_usd, channel, created_by, created_at, updated_at) VALUES ('pt-2', 1, 1, 1, 'radio', 'x', 1, 1)`).run(), /CHECK/);
  assert.throws(() => db.prepare(`INSERT INTO item_sales (item_id, sold_at, list_price_usd, price_usd, created_by, created_at, updated_at) VALUES ('pt-2', 1, 1, -1, 'x', 1, 1)`).run(), /CHECK/);
  const spend = (date, cents) => db.prepare(`INSERT INTO campaign_spend (campaign_id, spent_on, channel, amount_cents, created_by, created_at, updated_by, updated_at) VALUES ('cmp-001', ?, 'meta', ?, 'x', 1, 'x', 1)`).run(date, cents);
  spend('2026-12-01', 1250);
  assert.throws(() => spend('1/12/2026', 1250), /CHECK/);
  assert.throws(() => spend('2026-12-01', 0), /CHECK/);
});

// ── Coleccionables (the third catalog) live in this same migration, so one step ships them with the campaign log ──
const watchSpecs = (db, id) => db.prepare(`INSERT INTO watch_specs (item_id, brand, model, movement) VALUES (?, 'Rolex', 'x', 'Automatic')`).run(id);

test('0018 adds collectible_specs and collectible_drafts, and leaves items, watches and jewelry exactly as they were', () => {
  const db = before();
  item(db, 'pt-001', 'Available', 900); watchSpecs(db, 'pt-001');
  db.prepare(`INSERT INTO items (id, kind, slug, status, price_usd, sort_order, created_at, updated_at) VALUES ('pj-001', 'jewelry', 'ring-a', 'Available', 100, 2, 1, 1)`).run();
  db.prepare(`INSERT INTO jewelry_specs (item_id, category, title_es) VALUES ('pj-001', 'ring', 'Anillo')`).run();
  const itemsSql = db.prepare(`SELECT sql FROM sqlite_master WHERE name = 'items'`).get().sql;
  apply(db);
  assert.equal(db.prepare(`SELECT sql FROM sqlite_master WHERE name = 'items'`).get().sql, itemsSql, 'items is never rebuilt (its DROP would cascade)');
  assert.equal(db.prepare(`SELECT COUNT(*) n FROM watch_specs`).get().n, 1);
  assert.equal(db.prepare(`SELECT COUNT(*) n FROM jewelry_specs`).get().n, 1);
  for (const t of ['collectible_specs', 'collectible_drafts']) assert.equal(db.prepare(`SELECT COUNT(*) n FROM sqlite_master WHERE type = 'table' AND name = ?`).get(t).n, 1, t);
});

test('collectible_specs: one row per item, only the four categories and four conditions, cascade with the item; the pending slug is unique', () => {
  const db = before();
  apply(db);
  const add = (id, over = {}) => {
    db.prepare(`INSERT INTO items (id, kind, slug, status, price_usd, sort_order, created_at, updated_at) VALUES (?, 'jewelry', ?, 'Available', 85, 1, 1, 1)`).run(id, id);
    const c = { category: 'coin', condition: 'excellent', ...over };
    db.prepare(`INSERT INTO collectible_specs (item_id, category, title_es, material, weight_g, year_text, condition) VALUES (?, ?, 'Morgan', 'Plata .900', 26.7, '1921', ?)`).run(id, c.category, c.condition);
  };
  add('pc-001');
  assert.throws(() => add('pc-002', { category: 'ring' }), /CHECK/);
  assert.throws(() => add('pc-003', { condition: 'mint' }), /CHECK/);
  const row = db.prepare(`SELECT * FROM collectible_specs WHERE item_id = 'pc-001'`).get();
  assert.deepEqual([row.material, row.weight_g, row.year_text, row.condition, row.has_box, row.has_certificate], ['Plata .900', 26.7, '1921', 'excellent', 0, 0]);
  db.prepare(`DELETE FROM items WHERE id = 'pc-001'`).run();
  assert.equal(db.prepare(`SELECT COUNT(*) n FROM collectible_specs`).get().n, 0);

  const draft = (status) => db.prepare(`INSERT INTO collectible_drafts (status, source, slug, category, title_es, price_usd, submitted_by, submitted_at) VALUES (?, 'manual', 'coin-x', 'coin', 'X', 5, 'a@x.com', 1)`).run(status);
  draft('pending');
  assert.throws(() => draft('pending'), /UNIQUE/);
  draft('rejected');
});
