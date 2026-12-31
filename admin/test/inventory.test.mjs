import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import worker from '../src/index.js';
import { parsePatch, diff, onSite, localReasons, PRICE_MIN, DEFAULT_EXCLUDED_BRANDS, fieldsFor } from '../src/lib/inventory.js';
import { memoryDb, seedWatches } from './helpers.mjs';

const T0 = 1_700_000_000_000;

// ── pure rules ──
test('the importer\'s drop rules in inventory.js match scripts/import-catalog-csv.py (drift fails here)', () => {
  const py = readFileSync(new URL('../../scripts/import-catalog-csv.py', import.meta.url), 'utf8');
  const block = py.match(/EXCLUDED_BRANDS = \{([^}]*)\}/)[1];
  const brands = [...block.matchAll(/'([^']+)'/g)].map((m) => m[1]).sort();
  assert.deepEqual([...DEFAULT_EXCLUDED_BRANDS].sort(), brands);
  assert.match(py, new RegExp(`if price < ${PRICE_MIN}:`));
  assert.doesNotMatch(py, /price > \d+/, 'no price ceiling in the importer');
});

test('roles decide which fields a patch may touch', () => {
  assert.deepEqual(fieldsFor('sales'), ['status', 'priceUsd', 'hasBox', 'hasPapers']);
  assert.ok(fieldsFor('editor').includes('model'));
  assert.ok(fieldsFor('owner').includes('brand'));
  assert.deepEqual(fieldsFor('nobody'), []);
});

test('parsePatch: valid values, coercions and rejections', () => {
  assert.deepEqual(parsePatch({ status: 'Sold', priceUsd: '1800', hasBox: 1 }, 'sales').d, { status: 'Sold', priceUsd: 1800, hasBox: true });
  assert.equal(parsePatch({ priceUsd: 1800.5 }, 'sales').err.fields.priceUsd, 'invalid');
  assert.equal(parsePatch({ priceUsd: -1 }, 'sales').err.fields.priceUsd, 'invalid');
  assert.equal(parsePatch({ priceUsd: '12abc' }, 'sales').err.fields.priceUsd, 'invalid');
  assert.equal(parsePatch({ status: 'sold' }, 'sales').err.fields.status, 'invalid');
  assert.equal(parsePatch({ hasBox: 'yes' }, 'sales').err.fields.hasBox, 'invalid');
  assert.equal(parsePatch({ movement: 'Solar' }, 'editor').err.fields.movement, 'invalid');
  assert.equal(parsePatch({ model: '   ' }, 'editor').err.fields.model, 'required');
  assert.equal(parsePatch({ caseSizeMm: '36,5' }, 'editor').d.caseSizeMm, 36.5);
  assert.equal(parsePatch({ caseSizeMm: 500 }, 'editor').err.fields.caseSizeMm, 'invalid');
  assert.equal(parsePatch({ model: '<b>Datejust</b>' }, 'editor').d.model, 'Datejust');
  assert.equal(parsePatch({}, 'sales').err.fields.body, 'empty');
  assert.equal(parsePatch([], 'sales').err.status, 400);
  assert.equal(parsePatch(null, 'sales').err.status, 400);
});

test('parsePatch: a field the role may not touch is 403, an unknown field is 400', () => {
  const denied = parsePatch({ status: 'Sold', model: 'X' }, 'sales');
  assert.deepEqual([denied.err.status, denied.err.code, denied.err.fields], [403, 'forbidden_field', { model: 'forbidden' }]);
  assert.equal(parsePatch({ slug: 'new-slug' }, 'owner').err.status, 400); // slugs are assigned once
  assert.equal(parsePatch({ id: 'pt-999' }, 'owner').err.status, 400);
  assert.equal(parsePatch({ sold_at: 1 }, 'owner').err.status, 400);
  assert.equal(parsePatch({ status: 'Sold' }, 'nobody').err.status, 403);
});

test('diff drops no-ops and names the D1 column', () => {
  const item = { status: 'Available', priceUsd: 100, hasBox: false, model: 'A' };
  const d = diff(item, { status: 'Available', priceUsd: 200, hasBox: false, model: 'B' });
  assert.deepEqual(d.map((c) => [c.field, c.column]), [['priceUsd', 'price_usd'], ['model', 'model']]);
});

test('onSite: local drop reasons, live, pending, unknown, and the inferred no_photo', () => {
  const base = { slug: 's', status: 'Available', priceUsd: 1000, brand: 'Rolex', model: 'X', hasBox: false, hasPapers: false, updatedAt: T0 };
  assert.deepEqual(localReasons({ ...base, priceUsd: 49 }), ['price_out_of_range']);
  assert.deepEqual(localReasons({ ...base, priceUsd: 50001 }), [], 'no price ceiling');
  assert.deepEqual(localReasons({ ...base, priceUsd: 2_500_000 }), []);
  assert.deepEqual(localReasons({ ...base, priceUsd: 50 }), []);
  assert.deepEqual(localReasons({ ...base, brand: 'citizen', model: ' ' }), ['no_model', 'excluded_brand']);
  // Seiko was excluded until Dec 2026; it is a normal brand now, and the other five stay out.
  assert.deepEqual(localReasons({ ...base, brand: 'Seiko', model: 'Presage' }), []);
  assert.deepEqual([...DEFAULT_EXCLUDED_BRANDS].sort(), ['BULOVA', 'CITIZEN', 'EDOX', 'TISSOT', 'VICTORINOX']);
  // The switched-off brands come from the admin's list (D1), not from a constant: whatever is passed is what counts.
  assert.deepEqual(localReasons({ ...base, brand: 'Seiko' }, new Set(['SEIKO'])), ['excluded_brand']);
  assert.deepEqual(localReasons({ ...base, brand: 'tissot' }, new Set()), [], 'switched back on');
  assert.deepEqual(localReasons({ ...base, brand: ' Tag   Heuer ' }, new Set(['TAG HEUER'])), ['excluded_brand'], 'spaces and case do not matter');
  const pub = { s: { s: 'Available', p: 1000, b: false, a: false } };
  assert.equal(onSite(base, pub, T0).state, 'live');
  assert.equal(onSite({ ...base, priceUsd: 1200 }, pub, T0).state, 'pending');
  assert.equal(onSite({ ...base, status: 'Sold' }, pub, T0).state, 'pending');
  assert.equal(onSite({ ...base, hasBox: true }, pub, T0).state, 'pending');
  assert.equal(onSite(base, null, null).state, 'unknown');
  assert.deepEqual(onSite({ ...base, slug: 'missing' }, pub, T0), { state: 'off', reasons: ['no_photo'] });
  assert.deepEqual(onSite({ ...base, slug: 'missing', status: 'Sold' }, pub, T0), { state: 'off', reasons: ['not_published'] });
  // Edited after the last publish: the next publish decides, so it is pending, not "no photo".
  assert.deepEqual(onSite({ ...base, slug: 'missing', updatedAt: T0 + 1 }, pub, T0), { state: 'pending', isNew: true });
  // A local reason wins over everything, even a piece that is in the snapshot.
  assert.equal(onSite({ ...base, priceUsd: 10 }, pub, T0).state, 'off');
});

// ── API ──
const call = (db, email, path, init = {}, extra = {}) => worker.fetch(
  new Request(`http://localhost:8788${path}`, { ...init, headers: { 'X-Dev-Email': email, 'X-Requested-With': 'admin', ...(init.headers || {}) } }),
  { DEV_ADMIN_EMAIL: 'owner@localhost', DB: db, ...extra },
);
const patch = (db, email, id, body, extra) => call(db, email, `/admin/api/inventory/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, extra);

function fixture() {
  const db = memoryDb();
  seedWatches(db, T0);
  db.raw.exec(`INSERT INTO admin_users (email, role) VALUES ('sales@x.com','sales'), ('ed@x.com','editor')`);
  return db;
}
const events = (db, id) => db.raw.prepare('SELECT field, old_value, new_value, actor FROM item_events WHERE item_id = ? ORDER BY id').all(id).map((r) => ({ ...r }));
const meta = (db, k) => db.raw.prepare('SELECT value FROM meta WHERE key = ?').get(k)?.value;

test('GET /inventory lists the watches in catalog order, camelCase, with onSite', async () => {
  const db = fixture();
  const res = await call(db, 'sales@x.com', '/admin/api/inventory');
  assert.equal(res.status, 200);
  const { items, publish } = await res.json();
  assert.deepEqual(items.map((i) => i.id), ['pt-001', 'pt-002', 'pt-003', 'pt-004', 'pt-005', 'pt-006']);
  assert.deepEqual([items[0].priceUsd, items[0].hasBox, items[0].caseSizeMm, items[0].brand], [9000, true, 36, 'Rolex']);
  // Nothing recorded as published yet: only local reasons can be stated.
  assert.equal(items[0].onSite.state, 'unknown');
  assert.deepEqual(items[3].onSite, { state: 'off', reasons: ['excluded_brand'] });
  assert.deepEqual(items[4].onSite.reasons.sort(), ['excluded_brand', 'price_out_of_range']);
  assert.equal(publish.unpublished, true); // last_change_at set, never published
  assert.equal(publish.configured, false);
});

test('GET /inventory with a recorded publish: live, pending and no_photo are told apart', async () => {
  const db = fixture();
  const state = {
    'rolex-datejust-116200': { s: 'Available', p: 9000, b: true, a: true },
    'omega-seamaster-1': { s: 'Available', p: 3000, b: false, a: false }, // price differs from D1 (3200)
    'cartier-tank-3765': { s: 'Sold', p: 4100, b: true, a: false },
  };
  db.raw.prepare(`INSERT INTO meta (key, value) VALUES ('published_state', ?), ('last_published_at', ?)`).run(JSON.stringify(state), String(T0));
  const { items, publish } = await (await call(db, 'sales@x.com', '/admin/api/inventory')).json();
  const by = Object.fromEntries(items.map((i) => [i.id, i.onSite]));
  assert.equal(by['pt-001'].state, 'live');
  assert.equal(by['pt-002'].state, 'pending');
  assert.equal(by['pt-003'].state, 'live');
  assert.deepEqual(by['pt-006'], { state: 'off', reasons: ['no_photo'] });
  assert.equal(publish.unpublished, false); // last_change_at == last_published_at
});

test('GET /inventory/:id returns the piece and its events, newest first; bad ids are 404', async () => {
  const db = fixture();
  await patch(db, 'sales@x.com', 'pt-001', { priceUsd: 8500 });
  const res = await call(db, 'sales@x.com', '/admin/api/inventory/pt-001');
  const { item, events: ev } = await res.json();
  assert.equal(item.priceUsd, 8500);
  assert.deepEqual([ev[0].field, ev[0].old, ev[0].new, ev[0].actor], ['price_usd', '9000', '8500', 'sales@x.com']);
  assert.equal((await call(db, 'sales@x.com', '/admin/api/inventory/pt-999')).status, 404);
  assert.equal((await call(db, 'sales@x.com', '/admin/api/inventory/..%2Fusers')).status, 403); // a '..' is never a real route: owner-only, so 403 for sales
  assert.equal((await call(db, 'sales@x.com', "/admin/api/inventory/pt-001'%20OR%201=1")).status, 404);
});

test('PATCH: a price change writes the item, one event, updated_at and last_change_at', async () => {
  const db = fixture();
  const res = await patch(db, 'sales@x.com', 'pt-002', { priceUsd: 2900 });
  assert.equal(res.status, 200);
  const out = await res.json();
  assert.deepEqual(out.changed, ['priceUsd']);
  assert.equal(out.item.priceUsd, 2900);
  assert.ok(out.item.updatedAt > T0);
  assert.deepEqual(events(db, 'pt-002'), [{ field: 'price_usd', old_value: '3200', new_value: '2900', actor: 'sales@x.com' }]);
  assert.equal(meta(db, 'last_change_at'), String(out.item.updatedAt));
});

test('PATCH: Sold sets sold_at, leaving Sold clears it, and the audit trail records both', async () => {
  const db = fixture();
  const sold = await (await patch(db, 'sales@x.com', 'pt-001', { status: 'Sold' })).json();
  assert.equal(sold.item.soldAt, sold.item.updatedAt);
  const back = await (await patch(db, 'sales@x.com', 'pt-001', { status: 'Available' })).json();
  assert.equal(back.item.soldAt, null);
  assert.deepEqual(events(db, 'pt-001').map((e) => [e.field, e.old_value, e.new_value]), [['status', 'Available', 'Sold'], ['status', 'Sold', 'Available']]);
  // Reserved is not Sold: sold_at stays empty.
  const res = await (await patch(db, 'sales@x.com', 'pt-002', { status: 'Reserved' })).json();
  assert.equal(res.item.soldAt, null);
});

test('PATCH: several fields in one save are one batch with one event each; booleans are stored 1/0', async () => {
  const db = fixture();
  const out = await (await patch(db, 'ed@x.com', 'pt-002', { hasBox: true, hasPapers: true, model: 'Seamaster 300', movement: 'Automatic', caseSizeMm: '41' })).json();
  assert.deepEqual(out.changed.sort(), ['caseSizeMm', 'hasBox', 'hasPapers', 'model', 'movement']);
  assert.deepEqual({ ...db.raw.prepare('SELECT has_box, has_papers, model, movement, case_size_mm FROM watch_specs WHERE item_id = ?').get('pt-002') },
    { has_box: 1, has_papers: 1, model: 'Seamaster 300', movement: 'Automatic', case_size_mm: 41 });
  assert.equal(events(db, 'pt-002').length, 5);
  assert.deepEqual(events(db, 'pt-002').find((e) => e.field === 'has_box'), { field: 'has_box', old_value: '0', new_value: '1', actor: 'ed@x.com' });
});

test('PATCH: a no-op writes nothing (no event, no last_change_at bump)', async () => {
  const db = fixture();
  const res = await patch(db, 'sales@x.com', 'pt-002', { priceUsd: 3200, status: 'Available' });
  assert.equal(res.status, 200);
  assert.deepEqual((await res.json()).changed, []);
  assert.equal(events(db, 'pt-002').length, 0);
  assert.equal(meta(db, 'last_change_at'), String(T0));
});

test('PATCH: sales cannot change specs (403), nobody can change a slug or id (400); nothing is written', async () => {
  const db = fixture();
  const r1 = await patch(db, 'sales@x.com', 'pt-002', { priceUsd: 1, model: 'Hacked' });
  assert.equal(r1.status, 403);
  assert.equal((await r1.json()).error, 'forbidden_field');
  assert.equal((await patch(db, 'ed@x.com', 'pt-002', { slug: 'x' })).status, 400);
  assert.equal(db.raw.prepare('SELECT price_usd FROM items WHERE id = ?').get('pt-002').price_usd, 3200);
  assert.equal(events(db, 'pt-002').length, 0);
});

test('PATCH: invalid values are 400 with the field named, and nothing is written', async () => {
  const db = fixture();
  const res = await patch(db, 'sales@x.com', 'pt-002', { priceUsd: 'free', status: 'Gone' });
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.deepEqual(body.fields, { priceUsd: 'invalid', status: 'invalid' });
  assert.match(body.message, /Revise/);
  assert.equal(events(db, 'pt-002').length, 0);
  assert.equal((await patch(db, 'sales@x.com', 'pt-999', { priceUsd: 5000 })).status, 404);
});

test('PATCH: SQL-looking input is stored as text, never executed', async () => {
  const db = fixture();
  const evil = "x'); DROP TABLE items; --";
  await patch(db, 'ed@x.com', 'pt-002', { model: evil });
  assert.equal(db.raw.prepare('SELECT COUNT(*) AS n FROM items').get().n, 6);
  assert.equal(db.raw.prepare('SELECT model FROM watch_specs WHERE item_id = ?').get('pt-002').model, evil);
});

test('PATCH: a stale expectedUpdatedAt is 409 with the current piece, and writes nothing', async () => {
  const db = fixture();
  await patch(db, 'sales@x.com', 'pt-002', { priceUsd: 3000 });
  const stale = await patch(db, 'ed@x.com', 'pt-002', { priceUsd: 2000, expectedUpdatedAt: T0 });
  assert.equal(stale.status, 409);
  const body = await stale.json();
  assert.equal(body.error, 'conflict');
  assert.equal(body.item.priceUsd, 3000);
  assert.equal(db.raw.prepare('SELECT price_usd FROM items WHERE id = ?').get('pt-002').price_usd, 3000);
  // With the fresh stamp it goes through.
  assert.equal((await patch(db, 'ed@x.com', 'pt-002', { priceUsd: 2000, expectedUpdatedAt: body.item.updatedAt })).status, 200);
});

test('PATCH: an edit that lands between the read and the write is refused whole (guarded batch)', async () => {
  const db = fixture();
  // Wrap batch: simulate another editor winning the race right before our batch runs.
  const realBatch = db.batch;
  db.batch = async (stmts) => {
    db.raw.prepare('UPDATE items SET price_usd = 111, updated_at = updated_at + 5 WHERE id = ?').run('pt-002');
    return realBatch(stmts);
  };
  const res = await patch(db, 'sales@x.com', 'pt-002', { priceUsd: 2500, hasBox: true });
  assert.equal(res.status, 409);
  assert.equal(db.raw.prepare('SELECT price_usd FROM items WHERE id = ?').get('pt-002').price_usd, 111);
  assert.equal(events(db, 'pt-002').length, 0);
  assert.equal(db.raw.prepare('SELECT has_box FROM watch_specs WHERE item_id = ?').get('pt-002').has_box, 0);
  assert.equal(meta(db, 'last_change_at'), String(T0));
});

test('PATCH: warnings tell the editor when a saved piece will not reach the site', async () => {
  const db = fixture();
  const out = await (await patch(db, 'sales@x.com', 'pt-002', { priceUsd: 40 })).json();
  assert.deepEqual(out.warnings, ['off_site:price_out_of_range']);
  assert.equal(out.item.onSite.state, 'off'); // saved, and explained
});

test('PATCH needs JSON: wrong content type 415, oversize 413, broken JSON 400', async () => {
  const db = fixture();
  const raw = (body, type) => call(db, 'sales@x.com', '/admin/api/inventory/pt-002', { method: 'PATCH', headers: type ? { 'Content-Type': type } : {}, body });
  assert.equal((await raw('priceUsd=1', 'application/x-www-form-urlencoded')).status, 415);
  assert.equal((await raw('{"priceUsd":', 'application/json')).status, 400);
  assert.equal((await raw(JSON.stringify({ model: 'x'.repeat(20000) }), 'application/json')).status, 413);
});

test('the inventory API needs a database binding (503, never a crash)', async () => {
  const res = await call(undefined, 'owner@localhost', '/admin/api/inventory', {}, { DB: undefined });
  assert.equal(res.status, 503);
  assert.equal((await res.json()).error, 'db_not_configured');
});
