// Joyas y gemas (the second catalog): validation, who may do what, ids that are never reused, the history, the photo,
// and that nothing leaks into the watch inventory.
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { parseNewJewel, parsePatch, slugFor, kindOf, CATEGORIES } from '../src/lib/jewelry.js';
import { tabsFor, can } from '../src/lib/roles.js';
import { filterJewels, jewelEventLine, jewelFieldErrors } from '../public/admin/jewelry-format.js';
import { memoryDb, seedWatches } from './helpers.mjs';

const T0 = 1_700_000_000_000;
const pad = (head, n = 64) => { const b = new Uint8Array(n); b.set(head); return b; };
const ascii = (s) => [...s].map((c) => c.charCodeAt(0));
const JPEG = pad([0xff, 0xd8, 0xff, 0xe0]);
const WEBP = pad([...ascii('RIFF'), 1, 2, 3, 4, ...ascii('WEBP')]);
const fakeBucket = () => { const objects = new Map(); return { objects, put: async (k, b, o) => { objects.set(k, { b, o }); }, delete: async (k) => { objects.delete(k); } }; };

function fixture() {
  const db = memoryDb();
  seedWatches(db, T0);
  db.raw.exec(`INSERT INTO admin_users (email, role) VALUES ('sales@x.com','sales'), ('ed@x.com','editor'), ('ow@x.com','owner')`);
  const env = { DEV_ADMIN_EMAIL: 'owner@localhost', DB: db, PHOTOS: fakeBucket() };
  const call = (email, path, init = {}) => worker.fetch(
    new Request(`http://localhost:8788${path}`, { ...init, headers: { 'X-Dev-Email': email, 'X-Requested-With': 'admin', ...(init.headers || {}) } }), env);
  const send = (method) => (email, path, body) => call(email, path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { db, env, call, post: send('POST'), patch: send('PATCH'), del: send('DELETE') };
}

const RING = { category: 'ring', titleEs: 'Anillo solitario', titleEn: 'Solitaire ring', reference: 'J-001', material: 'Oro 18k', weightG: '3,2', stones: 'Diamante 0.50 ct', priceUsd: 1200, hasBox: true, hasCertificate: false };

test('slug and kind: category, Spanish title (accents folded), reference; a gem is its own kind', () => {
  assert.equal(slugFor({ category: 'ring', titleEs: 'Anillo solitario Ñ', reference: 'J-001' }), 'ring-anillo-solitario-n-j-001');
  assert.equal(kindOf('gem'), 'gem');
  assert.ok(CATEGORIES.filter((c) => c !== 'gem').every((c) => kindOf(c) === 'jewelry'));
});

test('parseNewJewel: owner only, required fields, defaults, unknown fields, weight with a comma', () => {
  assert.equal(parseNewJewel(RING, 'editor').err.status, 403);
  assert.equal(parseNewJewel(RING, 'sales').err.status, 403);
  const ok = parseNewJewel(RING, 'owner').d;
  assert.deepEqual([ok.slug, ok.weightG, ok.status, ok.hasCertificate], ['ring-anillo-solitario-j-001', 3.2, 'Available', false]);
  const bad = parseNewJewel({ category: 'watch', titleEs: '', priceUsd: 'x', hasBox: 'maybe', weightG: '-1' }, 'owner').err;
  assert.deepEqual(Object.keys(bad.fields).sort(), ['category', 'hasBox', 'priceUsd', 'titleEs', 'weightG']);
  assert.equal(parseNewJewel({ ...RING, brand: 'Rolex' }, 'owner').err.fields.brand, 'unknown');
  const min = parseNewJewel({ category: 'gem', titleEs: 'Esmeralda', priceUsd: '500' }, 'owner').d;
  assert.deepEqual([min.weightG, min.material, min.stones, min.titleEn], [0, '', '', '']);
});

test('parsePatch: sales may touch status, price, box and certificate only; unknown is 400, empty is 400', () => {
  assert.equal(parsePatch({ priceUsd: 5, status: 'Sold', hasCertificate: true }, 'sales').d.status, 'Sold');
  assert.equal(parsePatch({ titleEs: 'x' }, 'sales').err.status, 403);
  assert.equal(parsePatch({ weightG: 1 }, 'sales').err.fields.weightG, 'forbidden');
  assert.equal(parsePatch({ color: 'red' }, 'owner').err.fields.color, 'unknown');
  assert.equal(parsePatch({}, 'owner').err.fields.body, 'empty');
  assert.equal(parsePatch({ titleEs: '   ' }, 'editor').err.fields.titleEs, 'required');
});

test('roles: every role sees Joyas y gemas; sales cannot upload photos or delete; the API paths follow', () => {
  for (const r of ['owner', 'editor', 'sales']) assert.ok(tabsFor(r).includes('jewelry'), r);
  assert.ok(can('sales', 'GET', '/admin/api/jewelry'));
  assert.ok(can('sales', 'PATCH', '/admin/api/jewelry/pj-001'));
  assert.ok(!can('sales', 'PUT', '/admin/api/photos/jewelry/pj-001'));
  assert.ok(can('editor', 'PUT', '/admin/api/photos/jewelry/pj-001'));
  assert.ok(!can('editor', 'DELETE', '/admin/api/jewelry/pj-001'));
  assert.ok(can('owner', 'DELETE', '/admin/api/jewelry/pj-001'));
});

test('POST /admin/api/jewelry (owner): pj-001 with specs, a "created" event and meta.last_change_at; a gem gets pg-001', async () => {
  const { db, post } = fixture();
  const res = await post('ow@x.com', '/admin/api/jewelry', RING);
  assert.equal(res.status, 201);
  const { item } = await res.json();
  assert.deepEqual([item.id, item.kind, item.category, item.weightG, item.priceUsd, item.hasBox, item.hasCertificate], ['pj-001', 'jewelry', 'ring', 3.2, 1200, true, false]);
  const gem = (await (await post('ow@x.com', '/admin/api/jewelry', { category: 'gem', titleEs: 'Esmeralda', priceUsd: 900 })).json()).item;
  assert.deepEqual([gem.id, gem.kind], ['pg-001', 'gem']);
  assert.equal(db.raw.prepare(`SELECT COUNT(*) n FROM item_events WHERE item_id = 'pj-001' AND field = 'created'`).get().n, 1);
  assert.notEqual(db.raw.prepare(`SELECT value FROM meta WHERE key = 'last_change_at'`).get().value, String(T0));
  assert.equal((await post('ow@x.com', '/admin/api/jewelry', RING)).status, 409);
  assert.equal((await post('ed@x.com', '/admin/api/jewelry', { ...RING, reference: 'J-2' })).status, 403);
  assert.equal((await post('sales@x.com', '/admin/api/jewelry', { ...RING, reference: 'J-3' })).status, 403);
});

test('the second catalog stays apart: watches are not in the jewelry list, jewelry is not in the watch inventory', async () => {
  const { call, post } = fixture();
  await post('ow@x.com', '/admin/api/jewelry', RING);
  const jewels = (await (await call('ow@x.com', '/admin/api/jewelry')).json()).items;
  assert.deepEqual(jewels.map((i) => i.id), ['pj-001']);
  const watches = (await (await call('ow@x.com', '/admin/api/inventory')).json()).items;
  assert.equal(watches.length, 6);
  assert.ok(watches.every((w) => w.kind === 'watch'));
  assert.equal((await call('ow@x.com', '/admin/api/inventory/pj-001')).status, 404);
  assert.equal((await call('ow@x.com', '/admin/api/jewelry/pt-001')).status, 404);
});

test('PATCH: sales sets Sold (sold_at) and price with history; editor edits specs; a stale screen is a 409; a gem cannot become a ring', async () => {
  const { db, call, post, patch } = fixture();
  await post('ow@x.com', '/admin/api/jewelry', RING);
  await post('ow@x.com', '/admin/api/jewelry', { category: 'gem', titleEs: 'Esmeralda', priceUsd: 900 });
  const first = (await (await call('ow@x.com', '/admin/api/jewelry/pj-001')).json()).item;

  let res = await patch('sales@x.com', '/admin/api/jewelry/pj-001', { status: 'Sold', priceUsd: 1100, expectedUpdatedAt: first.updatedAt });
  assert.equal(res.status, 200);
  const after = (await res.json()).item;
  assert.deepEqual([after.status, after.priceUsd], ['Sold', 1100]);
  assert.ok(db.raw.prepare(`SELECT sold_at FROM items WHERE id = 'pj-001'`).get().sold_at);

  assert.equal((await patch('sales@x.com', '/admin/api/jewelry/pj-001', { titleEs: 'Otro' })).status, 403);
  assert.equal((await patch('ed@x.com', '/admin/api/jewelry/pj-001', { material: 'Platino', weightG: 4.1, status: 'Available', expectedUpdatedAt: first.updatedAt })).status, 409);
  res = await patch('ed@x.com', '/admin/api/jewelry/pj-001', { material: 'Platino', weightG: 4.1, status: 'Available' });
  const edited = (await res.json()).item;
  assert.deepEqual([edited.material, edited.weightG, edited.status], ['Platino', 4.1, 'Available']);
  assert.equal(db.raw.prepare(`SELECT sold_at FROM items WHERE id = 'pj-001'`).get().sold_at, null);

  const events = (await (await call('ow@x.com', '/admin/api/jewelry/pj-001')).json()).events;
  assert.ok(events.some((e) => e.field === 'price_usd' && e.old === '1200' && e.new === '1100' && e.actor === 'sales@x.com'));
  assert.ok(events.some((e) => e.field === 'material' && e.new === 'Platino'));

  res = await patch('ed@x.com', '/admin/api/jewelry/pg-001', { category: 'ring' });
  assert.equal(res.status, 400);
  assert.equal((await res.json()).fields.category, 'kind_change');
  assert.equal((await patch('ed@x.com', '/admin/api/jewelry/pj-001', { category: 'chain' })).status, 200);
});

test('PUT /admin/api/photos/jewelry/<id>: JPG saved under jewelry/<slug>/, recorded in item_photos; sales and WebP refused', async () => {
  const { db, env, call, post } = fixture();
  await post('ow@x.com', '/admin/api/jewelry', RING);
  assert.equal((await call('sales@x.com', '/admin/api/photos/jewelry/pj-001', { method: 'PUT', body: JPEG })).status, 403);
  assert.equal((await call('ed@x.com', '/admin/api/photos/jewelry/pj-001', { method: 'PUT', body: WEBP })).status, 415);
  const res = await call('ed@x.com', '/admin/api/photos/jewelry/pj-001', { method: 'PUT', body: JPEG });
  assert.equal(res.status, 200);
  const { item } = await res.json();
  assert.match(item.photo.key, /^jewelry\/ring-anillo-solitario-j-001\/[0-9a-f]{12}\.jpg$/);
  assert.ok(env.PHOTOS.objects.has(item.photo.key));
  assert.equal(db.raw.prepare(`SELECT COUNT(*) n FROM item_photos WHERE item_id = 'pj-001'`).get().n, 1);
  assert.equal((await call('ed@x.com', '/admin/api/photos/jewelry/pt-001', { method: 'PUT', body: JPEG })).status, 404);
});

test('DELETE: owner only, Available and made in the panel; the id is never reused; the photo goes; a sold piece stays', async () => {
  const { db, env, call, post, patch, del } = fixture();
  await post('ow@x.com', '/admin/api/jewelry', RING);
  await call('ed@x.com', '/admin/api/photos/jewelry/pj-001', { method: 'PUT', body: JPEG });
  assert.equal((await del('ed@x.com', '/admin/api/jewelry/pj-001', { confirm: 'pj-001' })).status, 403);
  assert.equal((await del('ow@x.com', '/admin/api/jewelry/pj-001', {})).status, 400);
  await patch('ow@x.com', '/admin/api/jewelry/pj-001', { status: 'Reserved' });
  assert.equal((await del('ow@x.com', '/admin/api/jewelry/pj-001', { confirm: 'pj-001' })).status, 409);
  await patch('ow@x.com', '/admin/api/jewelry/pj-001', { status: 'Available' });
  assert.equal((await del('ow@x.com', '/admin/api/jewelry/pj-001', { confirm: 'pj-001' })).status, 200);
  assert.equal(db.raw.prepare(`SELECT COUNT(*) n FROM items WHERE id = 'pj-001'`).get().n, 0);
  assert.equal(db.raw.prepare(`SELECT COUNT(*) n FROM jewelry_specs`).get().n, 0);
  assert.equal(env.PHOTOS.objects.size, 0);
  const again = (await (await post('ow@x.com', '/admin/api/jewelry', { ...RING, reference: 'J-002' })).json()).item;
  assert.equal(again.id, 'pj-002');
  assert.equal(db.raw.prepare(`SELECT value FROM meta WHERE key = 'item_seq_floor'`).get(), undefined); // the watch floor is untouched
});

test('screen helpers: filter by text, status and category; history lines and field errors read in Spanish', () => {
  const items = [
    { id: 'pj-001', titleEs: 'Anillo', titleEn: '', reference: 'J1', material: 'Oro 18k', stones: '', slug: 'a', status: 'Available', category: 'ring' },
    { id: 'pg-001', titleEs: 'Esmeralda', titleEn: '', reference: '', material: '', stones: '', slug: 'b', status: 'Sold', category: 'gem' },
  ];
  assert.deepEqual(filterJewels(items, { q: 'oro' }).map((i) => i.id), ['pj-001']);
  assert.deepEqual(filterJewels(items, { status: 'Sold' }).map((i) => i.id), ['pg-001']);
  assert.deepEqual(filterJewels(items, { category: 'gem' }).map((i) => i.id), ['pg-001']);
  assert.match(jewelEventLine({ field: 'price_usd', old: '1200', new: '1100', actor: 'a@x.com', at: T0 }), /Precio: \$1,200 → \$1,100/);
  assert.match(jewelEventLine({ field: 'category', old: 'ring', new: 'chain', actor: 'a@x.com', at: T0 }), /Tipo: Anillo → Cadena/);
  assert.equal(jewelFieldErrors({ titleEs: 'required', category: 'kind_change' }), 'Título (español): Obligatorio · Tipo: Una gema no pasa a joya ni al revés: cree la pieza de nuevo');
});
