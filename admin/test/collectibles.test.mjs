// Coleccionables (the third catalog): validation, who may do what, ids that are never reused, the history, the photo, the approval queue,
// and that nothing leaks between watches, jewelry and collectibles (a collectible is an items row of kind 'jewelry' told apart by its specs table).
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { parseNewCollectible, parsePatch, slugFor, CATEGORIES, CONDITIONS } from '../src/lib/collectibles.js';
import { parseCollectibleBatch } from '../src/lib/collectible-drafts.js';
import { tabsFor, can } from '../src/lib/roles.js';
import { filterCollectibles, collectibleEventLine, collectibleFieldErrors, collectibleDetail, collectibleRowProblem } from '../public/admin/collectible-format.js';
import { importPlan, toPiece, TEMPLATE_CSV } from '../public/admin/collectible-import-parse.js';
import { badgeCounts, buildNav } from '../public/admin/nav.js';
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

const COIN = { category: 'coin', titleEs: 'Morgan Dollar', titleEn: 'Morgan Dollar', reference: 'MD-1921', material: 'Plata .900', weightG: '26,7', yearText: '1921', condition: 'excellent', priceUsd: 85, hasBox: false, hasCertificate: true };
const RING = { category: 'ring', titleEs: 'Anillo solitario', reference: 'J-001', material: 'Oro 18k', weightG: 3.2, stones: 'Diamante', priceUsd: 1200 };

test('slug and categories: category, Spanish title (accents folded), reference', () => {
  assert.equal(slugFor({ category: 'coin', titleEs: 'Moneda Ñandú 1 Balboa', reference: 'B-1' }), 'coin-moneda-nandu-1-balboa-b-1');
  assert.deepEqual(CATEGORIES, ['coin', 'card', 'figure', 'art']);
  assert.deepEqual(CONDITIONS, ['new', 'excellent', 'good', 'fair']);
});

test('parseNewCollectible: owner and editor (sales never), weight and material kept, required fields, defaults, unknown fields', () => {
  assert.equal(parseNewCollectible(COIN, 'editor').d.slug, 'coin-morgan-dollar-md-1921');
  assert.equal(parseNewCollectible(COIN, 'sales').err.status, 403);
  const ok = parseNewCollectible(COIN, 'owner').d;
  assert.deepEqual([ok.weightG, ok.material, ok.yearText, ok.condition, ok.status, ok.hasCertificate, ok.hasBox], [26.7, 'Plata .900', '1921', 'excellent', 'Available', true, false]);
  const bad = parseNewCollectible({ category: 'watch', titleEs: '', priceUsd: 'x', hasBox: 'maybe', weightG: '-1', condition: 'mint' }, 'owner').err;
  assert.deepEqual(Object.keys(bad.fields).sort(), ['category', 'condition', 'hasBox', 'priceUsd', 'titleEs', 'weightG']);
  assert.equal(parseNewCollectible({ ...COIN, stones: 'x' }, 'owner').err.fields.stones, 'unknown', 'a ring field is not a collectible field');
  const min = parseNewCollectible({ category: 'art', titleEs: 'Litografía', priceUsd: '500' }, 'owner').d;
  assert.deepEqual([min.weightG, min.material, min.yearText, min.titleEn, min.condition], [0, '', '', '', 'good']);
});

test('parsePatch: sales may touch status, price, box and certificate only; unknown is 400, empty is 400', () => {
  assert.equal(parsePatch({ priceUsd: 5, status: 'Sold', hasCertificate: true }, 'sales').d.status, 'Sold');
  assert.equal(parsePatch({ yearText: '1950' }, 'sales').err.status, 403);
  assert.equal(parsePatch({ weightG: 1 }, 'sales').err.fields.weightG, 'forbidden');
  assert.equal(parsePatch({ stones: 'x' }, 'owner').err.fields.stones, 'unknown');
  assert.equal(parsePatch({}, 'owner').err.fields.body, 'empty');
  assert.equal(parsePatch({ condition: 'broken' }, 'editor').err.fields.condition, 'invalid');
});

test('roles and menu: every role sees Coleccionables; only owner and editor see its queue; sales cannot upload photos or delete', () => {
  for (const r of ['owner', 'editor', 'sales']) assert.ok(tabsFor(r).includes('collectibles'), r);
  assert.ok(tabsFor('owner').includes('collectible-drafts') && tabsFor('editor').includes('collectible-drafts'));
  assert.ok(!tabsFor('sales').includes('collectible-drafts'));
  assert.ok(can('sales', 'GET', '/admin/api/collectibles'));
  assert.ok(can('sales', 'PATCH', '/admin/api/collectibles/pc-001'));
  assert.ok(!can('sales', 'PUT', '/admin/api/photos/collectibles/pc-001'));
  assert.ok(can('editor', 'PUT', '/admin/api/photos/collectibles/pc-001'));
  assert.ok(!can('editor', 'DELETE', '/admin/api/collectibles/pc-001'));
  assert.ok(can('owner', 'DELETE', '/admin/api/collectibles/pc-001'));
  assert.ok(!can('editor', 'POST', '/admin/api/collectible-drafts/approve') && can('owner', 'POST', '/admin/api/collectible-drafts/approve'));
  assert.ok(!can('sales', 'GET', '/admin/api/collectible-drafts') && can('editor', 'POST', '/admin/api/collectible-drafts'));
  const nav = buildNav(tabsFor('owner'));
  const inventory = nav.find((e) => e.id === 'inventory');
  assert.ok(inventory.views.some((v) => v.id === 'collectibles'));
  assert.ok(inventory.views.find((v) => v.id === 'approve').tabs.includes('collectible-drafts'));
  assert.equal(badgeCounts({ collectibleDrafts: { pending: 3 }, drafts: { pending: 1 } }).entries.inventory, 4);
});

test('POST /admin/api/collectibles (owner): pc-001 with specs, a "created" event and meta.last_change_at; the next is pc-002', async () => {
  const { db, post } = fixture();
  const res = await post('ow@x.com', '/admin/api/collectibles', COIN);
  assert.equal(res.status, 201);
  const { item } = await res.json();
  assert.deepEqual([item.id, item.category, item.weightG, item.material, item.yearText, item.condition, item.priceUsd, item.hasCertificate], ['pc-001', 'coin', 26.7, 'Plata .900', '1921', 'excellent', 85, true]);
  assert.equal(db.raw.prepare(`SELECT kind FROM items WHERE id = 'pc-001'`).get().kind, 'jewelry', 'stored with the kind items already allows');
  assert.equal(db.raw.prepare(`SELECT COUNT(*) n FROM item_events WHERE item_id = 'pc-001' AND field = 'created'`).get().n, 1);
  assert.notEqual(db.raw.prepare(`SELECT value FROM meta WHERE key = 'last_change_at'`).get().value, String(T0));
  assert.equal((await post('ow@x.com', '/admin/api/collectibles', COIN)).status, 409);
  assert.equal((await post('sales@x.com', '/admin/api/collectibles', { ...COIN, reference: 'X' })).status, 403);
  assert.equal((await (await post('ow@x.com', '/admin/api/collectibles', { ...COIN, reference: 'MD-1922' })).json()).item.id, 'pc-002');
});

test('an editor\'s new collectible waits in the queue (202) and is not in the catalog until an owner approves it', async () => {
  const { db, call, post } = fixture();
  const res = await post('ed@x.com', '/admin/api/collectibles', COIN);
  assert.equal(res.status, 202);
  const { draft } = await res.json();
  assert.deepEqual([draft.status, draft.titleEs, draft.weightG, draft.submittedBy], ['pending', 'Morgan Dollar', 26.7, 'ed@x.com']);
  assert.equal((await (await call('ow@x.com', '/admin/api/collectibles')).json()).items.length, 0);
  assert.equal(db.raw.prepare(`SELECT COUNT(*) n FROM items WHERE kind <> 'watch'`).get().n, 0);
  assert.equal((await post('ed@x.com', '/admin/api/collectibles', COIN)).status, 409, 'the same piece cannot wait twice');
});

test('the three catalogs stay apart: watches, jewelry and collectibles each list only their own', async () => {
  const { db, call, post } = fixture();
  await post('ow@x.com', '/admin/api/collectibles', COIN);
  await post('ow@x.com', '/admin/api/jewelry', RING);
  assert.deepEqual((await (await call('ow@x.com', '/admin/api/collectibles')).json()).items.map((i) => i.id), ['pc-001']);
  assert.deepEqual((await (await call('ow@x.com', '/admin/api/jewelry')).json()).items.map((i) => i.id), ['pj-001']);
  const watches = (await (await call('ow@x.com', '/admin/api/inventory')).json()).items;
  assert.equal(watches.length, 6);
  assert.ok(watches.every((w) => w.kind === 'watch'));
  assert.equal((await call('ow@x.com', '/admin/api/collectibles/pj-001')).status, 404);
  assert.equal((await call('ow@x.com', '/admin/api/jewelry/pc-001')).status, 404);
  assert.equal((await call('ow@x.com', '/admin/api/inventory/pc-001')).status, 404);
  // the Resumen counts jewelry without the collectible (both are kind 'jewelry' in items)
  const summary = await (await call('ow@x.com', '/admin/api/summary')).json();
  assert.deepEqual([summary.jewelry.available, summary.jewelry.reserved, summary.jewelry.sold], [1, 0, 0]);
  assert.equal(db.raw.prepare(`SELECT COUNT(*) n FROM items i JOIN jewelry_specs j ON j.item_id = i.id`).get().n, 1);
});

test('PATCH: sales sets Sold (sold_at) and price with history; editor edits specs; a stale screen is a 409', async () => {
  const { db, call, post, patch } = fixture();
  await post('ow@x.com', '/admin/api/collectibles', COIN);
  const first = (await (await call('ow@x.com', '/admin/api/collectibles/pc-001')).json()).item;

  let res = await patch('sales@x.com', '/admin/api/collectibles/pc-001', { status: 'Sold', priceUsd: 80, expectedUpdatedAt: first.updatedAt });
  assert.equal(res.status, 200);
  const sold = await res.json();
  assert.deepEqual([sold.item.status, sold.item.priceUsd], ['Sold', 80]);
  assert.ok(sold.sale, 'marking it Sold records the sale like any other piece');
  assert.equal(sold.sale.label, 'Morgan Dollar', 'the sale prompt names the piece by its title, not its code');
  assert.ok(db.raw.prepare(`SELECT sold_at FROM items WHERE id = 'pc-001'`).get().sold_at);

  assert.equal((await patch('sales@x.com', '/admin/api/collectibles/pc-001', { titleEs: 'Otro' })).status, 403);
  assert.equal((await patch('ed@x.com', '/admin/api/collectibles/pc-001', { material: 'Plata .925', status: 'Available', expectedUpdatedAt: first.updatedAt })).status, 409);
  res = await patch('ed@x.com', '/admin/api/collectibles/pc-001', { material: 'Plata .925', weightG: 26.5, condition: 'good', yearText: 'circa 1921', category: 'art', status: 'Available' });
  const edited = (await res.json()).item;
  assert.deepEqual([edited.material, edited.weightG, edited.condition, edited.yearText, edited.category, edited.status], ['Plata .925', 26.5, 'good', 'circa 1921', 'art', 'Available']);
  assert.equal(db.raw.prepare(`SELECT sold_at FROM items WHERE id = 'pc-001'`).get().sold_at, null);

  const events = (await (await call('ow@x.com', '/admin/api/collectibles/pc-001')).json()).events;
  assert.ok(events.some((e) => e.field === 'price_usd' && e.old === '85' && e.new === '80' && e.actor === 'sales@x.com'));
  assert.ok(events.some((e) => e.field === 'material' && e.new === 'Plata .925'));
  assert.ok(events.some((e) => e.field === 'condition' && e.old === 'excellent' && e.new === 'good'));
});

test('PUT /admin/api/photos/collectibles/<id>: JPG saved under collectibles/<slug>/, recorded in item_photos; sales and WebP refused', async () => {
  const { db, env, call, post } = fixture();
  await post('ow@x.com', '/admin/api/collectibles', COIN);
  assert.equal((await call('sales@x.com', '/admin/api/photos/collectibles/pc-001', { method: 'PUT', body: JPEG })).status, 403);
  assert.equal((await call('ed@x.com', '/admin/api/photos/collectibles/pc-001', { method: 'PUT', body: WEBP })).status, 415);
  const res = await call('ed@x.com', '/admin/api/photos/collectibles/pc-001', { method: 'PUT', body: JPEG });
  assert.equal(res.status, 200);
  const { item } = await res.json();
  assert.match(item.photo.key, /^collectibles\/coin-morgan-dollar-md-1921\/[0-9a-f]{12}\.jpg$/);
  assert.ok(env.PHOTOS.objects.has(item.photo.key));
  assert.equal(db.raw.prepare(`SELECT COUNT(*) n FROM item_photos WHERE item_id = 'pc-001'`).get().n, 1);
  assert.equal((await call('ed@x.com', '/admin/api/photos/collectibles/pt-001', { method: 'PUT', body: JPEG })).status, 404);
});

test('DELETE: owner only, Available and made in the panel; the id is never reused; the photo goes; the jewelry floor is untouched', async () => {
  const { db, env, call, post, patch, del } = fixture();
  await post('ow@x.com', '/admin/api/collectibles', COIN);
  await call('ed@x.com', '/admin/api/photos/collectibles/pc-001', { method: 'PUT', body: JPEG });
  assert.equal((await del('ed@x.com', '/admin/api/collectibles/pc-001', { confirm: 'pc-001' })).status, 403);
  assert.equal((await del('ow@x.com', '/admin/api/collectibles/pc-001', {})).status, 400);
  await patch('ow@x.com', '/admin/api/collectibles/pc-001', { status: 'Reserved' });
  assert.equal((await del('ow@x.com', '/admin/api/collectibles/pc-001', { confirm: 'pc-001' })).status, 409);
  await patch('ow@x.com', '/admin/api/collectibles/pc-001', { status: 'Available' });
  assert.equal((await del('ow@x.com', '/admin/api/collectibles/pc-001', { confirm: 'pc-001' })).status, 200);
  assert.equal(db.raw.prepare(`SELECT COUNT(*) n FROM items WHERE id = 'pc-001'`).get().n, 0);
  assert.equal(db.raw.prepare(`SELECT COUNT(*) n FROM collectible_specs`).get().n, 0);
  assert.equal(env.PHOTOS.objects.size, 0);
  assert.equal((await (await post('ow@x.com', '/admin/api/collectibles', { ...COIN, reference: 'MD-2' })).json()).item.id, 'pc-002');
  assert.equal(db.raw.prepare(`SELECT value FROM meta WHERE key = 'item_seq_floor_pj'`).get(), undefined);
  assert.equal(db.raw.prepare(`SELECT value FROM meta WHERE key = 'item_seq_floor_pc'`).get().value, '1');
});

test('queue: parseCollectibleBatch validates row by row; autoApprove is an owner\'s; a manual submission is exactly one row', () => {
  const ok = parseCollectibleBatch({ source: 'import', batchLabel: 'monedas.csv', rows: [COIN, { ...COIN }, { category: 'x' }] }, 'editor');
  assert.equal(ok.rows[0].d.slug, 'coin-morgan-dollar-md-1921');
  assert.equal(ok.rows[1].error.code, 'duplicate_in_file');
  assert.equal(ok.rows[2].error.code, 'invalid');
  assert.equal(parseCollectibleBatch({ source: 'import', autoApprove: true, rows: [COIN] }, 'editor').err.status, 403);
  assert.equal(parseCollectibleBatch({ source: 'manual', rows: [COIN, COIN] }, 'owner').err.fields.rows, 'one');
  assert.equal(parseCollectibleBatch({ source: 'import', rows: [COIN] }, 'sales').err.status, 403);
});

test('queue end to end: import (dry run, then for real), approve with its photo, reject with a reason, withdraw', async () => {
  const { db, env, call, post } = fixture();
  const rows = [COIN, { ...COIN, reference: 'MD-1922', priceUsd: 90 }, { category: 'card', titleEs: 'Carta firmada', priceUsd: 450, yearText: '1998' }, { category: 'x', titleEs: '', priceUsd: 'z' }];
  const dry = await (await post('ed@x.com', '/admin/api/collectible-drafts?dry=1', { source: 'import', batchLabel: 'monedas.csv', rows })).json();
  assert.deepEqual([dry.dry, dry.ok.length, dry.skipped.length], [true, 3, 1]);
  assert.equal(db.raw.prepare(`SELECT COUNT(*) n FROM collectible_drafts`).get().n, 0, 'a dry run writes nothing');

  const real = await (await post('ed@x.com', '/admin/api/collectible-drafts', { source: 'import', batchLabel: 'monedas.csv', rows })).json();
  assert.equal(real.created.length, 3);
  assert.equal(db.raw.prepare(`SELECT COUNT(*) n FROM items WHERE kind <> 'watch'`).get().n, 0, 'nothing pending reaches items');
  const again = await (await post('ed@x.com', '/admin/api/collectible-drafts', { source: 'import', rows: [COIN] })).json();
  assert.deepEqual([again.created.length, again.skipped[0].code], [0, 'pending_exists']);

  const [a, b, c] = real.created.map((x) => x.id);
  assert.equal((await call('ed@x.com', `/admin/api/collectible-drafts/${a}/photo`, { method: 'PUT', body: JPEG })).status, 200);
  assert.equal((await post('ed@x.com', '/admin/api/collectible-drafts/approve', { ids: [a] })).status, 403);

  const approved = await (await post('ow@x.com', '/admin/api/collectible-drafts/approve', { ids: [a, b, 9999] })).json();
  assert.deepEqual(approved.approved.map((x) => x.itemId), ['pc-001', 'pc-002']);
  assert.deepEqual(approved.failed, [{ id: 9999, code: 'not_found' }]);
  const item = (await (await call('ow@x.com', '/admin/api/collectibles/pc-001')).json()).item;
  assert.deepEqual([item.weightG, item.yearText, item.condition, item.priceUsd, item.photo?.key.startsWith('collectibles/')], [26.7, '1921', 'excellent', 85, true]);
  const events = (await (await call('ow@x.com', '/admin/api/collectibles/pc-001')).json()).events;
  assert.ok(events.some((e) => e.field === 'submitted_by' && e.actor === 'ed@x.com'));
  assert.deepEqual((await post('ow@x.com', '/admin/api/collectible-drafts/approve', { ids: [a] }).then((r) => r.json())).failed, [{ id: a, code: 'not_pending' }], 'approving twice makes one piece');
  assert.equal(db.raw.prepare(`SELECT COUNT(*) n FROM collectible_specs`).get().n, 2);

  const rejected = await (await post('ow@x.com', '/admin/api/collectible-drafts/reject', { ids: [c], reason: 'sin foto' })).json();
  assert.deepEqual(rejected.rejected, [c]);
  const list = await (await call('ed@x.com', '/admin/api/collectible-drafts')).json();
  assert.deepEqual([list.pending.length, list.decided.length, list.canDecide], [0, 3, false]);
  assert.equal(list.decided.find((d) => d.id === c).rejectReason, 'sin foto');

  const w = (await (await post('ed@x.com', '/admin/api/collectibles', { ...COIN, reference: 'W-1' })).json()).draft;
  assert.equal((await call('sales@x.com', `/admin/api/collectible-drafts/${w.id}`, { method: 'DELETE' })).status, 403);
  assert.equal((await call('ed@x.com', `/admin/api/collectible-drafts/${w.id}`, { method: 'DELETE' })).status, 200);
  assert.equal((await call('ed@x.com', `/admin/api/collectible-drafts/${w.id}`, { method: 'DELETE' })).status, 409);
  const summary = await (await call('ow@x.com', '/admin/api/summary')).json();
  assert.deepEqual(summary.collectibleDrafts, { pending: 0 });
  void env;
});

test('owner auto-approves an import: the pieces are in the catalog at once', async () => {
  const { call, post } = fixture();
  const out = await (await post('ow@x.com', '/admin/api/collectible-drafts', { source: 'import', autoApprove: true, rows: [COIN, { category: 'figure', titleEs: 'Figura en caja', priceUsd: 120, hasBox: true }] })).json();
  assert.deepEqual([out.approved.length, out.failed.length], [2, 0]);
  assert.deepEqual((await (await call('ow@x.com', '/admin/api/collectibles')).json()).items.map((i) => i.id), ['pc-001', 'pc-002']);
});

test('screen helpers: filter by text, status and category; history lines, details and errors read in Spanish', () => {
  const items = [
    { id: 'pc-001', titleEs: 'Morgan Dollar', titleEn: '', reference: 'MD', material: 'Plata .900', yearText: '1921', slug: 'a', status: 'Available', category: 'coin' },
    { id: 'pc-002', titleEs: 'Carta', titleEn: '', reference: '', material: 'Cartón', yearText: '1998', slug: 'b', status: 'Sold', category: 'card' },
  ];
  assert.deepEqual(filterCollectibles(items, { q: 'plata' }).map((i) => i.id), ['pc-001']);
  assert.deepEqual(filterCollectibles(items, { q: '1998' }).map((i) => i.id), ['pc-002']);
  assert.deepEqual(filterCollectibles(items, { status: 'Sold' }).map((i) => i.id), ['pc-002']);
  assert.deepEqual(filterCollectibles(items, { category: 'coin' }).map((i) => i.id), ['pc-001']);
  assert.equal(collectibleDetail({ material: 'Plata .900', weightG: 26.7, yearText: '1921', condition: 'excellent', hasBox: false, hasCertificate: true }), 'Plata .900 · 26.7 g · 1921 · Excelente · certificado');
  assert.match(collectibleEventLine({ field: 'price_usd', old: '85', new: '80', actor: 'a@x.com', at: T0 }), /Precio: \$85 → \$80/);
  assert.match(collectibleEventLine({ field: 'condition', old: 'new', new: 'fair', actor: 'a@x.com', at: T0 }), /Estado de conservación: Nuevo → Regular/);
  assert.equal(collectibleFieldErrors({ titleEs: 'required', condition: 'invalid' }), 'Título (español): Obligatorio · Conservación: Valor no válido');
  assert.match(collectibleRowProblem({ code: 'duplicate_in_file' }), /Repetida en el archivo/);
});

test('file import: Spanish and English headers, categories and conditions in the shop\'s words, weight with a comma, the starter file reads back', () => {
  const table = [
    ['Tipo', 'Título', 'Material', 'Peso (g)', 'Año', 'Conservación', 'Certificado', 'Precio', 'Notas'],
    ['Moneda', 'Morgan Dollar', 'Plata .900', '26,7 g', '1921', 'excelente', 'Sí', '$1,085', 'x'],
    ['Cartas', 'Carta firmada', 'Cartón', '', '1998', 'Buen estado', 'No', '450', ''],
    ['', '', '', '', '', '', '', '', ''],
  ];
  const plan = importPlan(table);
  assert.deepEqual([plan.missing, plan.ignored, plan.rows.length], [[], ['Notas'], 2]);
  assert.deepEqual(plan.rows[0].piece, { titleEs: 'Morgan Dollar', titleEn: '', reference: '', material: 'Plata .900', yearText: '1921', priceUsd: '1085', category: 'coin', condition: 'excellent', weightG: '26.7', hasCertificate: true });
  assert.deepEqual([plan.rows[1].piece.category, plan.rows[1].piece.condition, plan.rows[1].piece.hasCertificate], ['card', 'good', false]);
  assert.deepEqual(importPlan([['Título', 'Precio'], ['x', '1']]).missing, ['category']);
  assert.equal(toPiece(['Arte y memorabilia', 'Litografía', '10'], { category: 0, titleEs: 1, priceUsd: 2 }).category, 'art');
  const lines = TEMPLATE_CSV.replace(/^﻿/, '').trim().split('\r\n').map((l) => l.match(/("[^"]*"|[^,]+|(?<=,)(?=,))/g).map((c) => c.replace(/^"|"$/g, '')));
  const starter = importPlan(lines);
  assert.deepEqual([starter.missing, starter.rows.map((r) => r.piece.category)], [[], ['coin', 'card', 'figure']]);
});
