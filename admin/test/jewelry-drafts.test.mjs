// The jewelry approval queue (second catalog): a piece reaches `items` only when an owner approves it. Real SQLite (node:sqlite) behind the
// real Worker. The watch queue (catalog_drafts) is never touched.
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { parseJewelryBatch, parseIds } from '../src/lib/jewelry-drafts.js';
import { can, tabsFor } from '../src/lib/roles.js';
import { jewelRowProblem } from '../public/admin/jewelry-format.js';
import { memoryDb, seedWatches } from './helpers.mjs';

const T0 = 1_700_000_000_000;
const pad = (head, n = 64) => { const b = new Uint8Array(n); b.set(head); return b; };
const JPEG = pad([0xff, 0xd8, 0xff, 0xe0]);
const fakeBucket = () => { const objects = new Map(); return { objects, put: async (key, body, opts) => { objects.set(key, { body, opts }); }, delete: async (k) => { objects.delete(k); } }; };

function fixture() {
  const db = memoryDb();
  seedWatches(db, T0);
  db.raw.exec(`INSERT INTO admin_users (email, role) VALUES ('sales@x.com','sales'), ('ed@x.com','editor'), ('ed2@x.com','editor'), ('ow@x.com','owner')`);
  const env = { DEV_ADMIN_EMAIL: 'owner@localhost', DB: db, PHOTOS: fakeBucket() };
  const call = (email, path, init = {}) => worker.fetch(
    new Request(`http://localhost:8788${path}`, { ...init, headers: { 'X-Dev-Email': email, 'X-Requested-With': 'admin', ...(init.headers || {}) } }), env);
  const post = (email, path, body) => call(email, path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const submit = (email, rows, extra = {}) => post(email, '/admin/api/jewelry-drafts', { source: 'import', batchLabel: 'joyas.csv', rows, ...extra });
  const count = (sql) => db.raw.prepare(sql).get().n;
  return { db, env, call, post, submit, count };
}

const ROW = (n, over = {}) => ({ category: 'ring', titleEs: 'Anillo solitario', reference: `J-${n}`, material: 'Oro 18k', weightG: '3,2', stones: 'Diamante 0.50 ct', priceUsd: 1000 + n, hasBox: true, hasCertificate: false, ...over });
const GEM = { category: 'gem', titleEs: 'Esmeralda suelta', reference: 'G-1', priceUsd: 3800, hasCertificate: true };

test('parseJewelryBatch: roles, shape, limits, and one verdict per row with its position', () => {
  assert.equal(parseJewelryBatch({ source: 'import', rows: [ROW(1)] }, 'sales').err.status, 403);
  assert.equal(parseJewelryBatch({ source: 'nope', rows: [ROW(1)] }, 'editor').err.fields.source, 'invalid');
  assert.equal(parseJewelryBatch({ source: 'import', rows: [] }, 'editor').err.fields.rows, 'empty');
  assert.equal(parseJewelryBatch({ source: 'import', rows: Array.from({ length: 301 }, (_, i) => ROW(i)) }, 'owner').err.status, 413);
  assert.equal(parseJewelryBatch({ source: 'manual', rows: [ROW(1), ROW(2)] }, 'editor').err.fields.rows, 'one');
  assert.equal(parseJewelryBatch({ source: 'import', rows: [ROW(1)], autoApprove: true }, 'editor').err.status, 403, 'only an owner may auto-approve');
  assert.equal(parseJewelryBatch({ source: 'import', rows: [ROW(1)], extra: 1 }, 'owner').err.fields.extra, 'unknown');
  const p = parseJewelryBatch({ source: 'import', batchLabel: '<b>x.csv</b>', rows: [ROW(1), { category: 'ring' }, ROW(1), ROW(2), { ...ROW(3), category: 'watch' }] }, 'editor');
  assert.equal(p.label, 'x.csv');
  assert.deepEqual(p.rows.map((r) => (r.d ? 'ok' : r.error.code)), ['ok', 'invalid', 'duplicate_in_file', 'ok', 'invalid']);
  assert.deepEqual(p.rows.map((r) => r.index), [1, 2, 3, 4, 5]);
  assert.equal(p.rows[4].error.fields.category, 'invalid');
});

test('parseIds is the watch queue\'s: 1..100 distinct positive integers', () => {
  assert.deepEqual(parseIds({ ids: [3, 3, 5] }), [3, 5]);
  assert.equal(parseIds({ ids: [] }), null);
});

test('roles: owner and editor use the jewelry queue, only an owner decides, sales never; the tab follows', () => {
  for (const [m, p] of [['GET', '/admin/api/jewelry-drafts'], ['POST', '/admin/api/jewelry-drafts'], ['DELETE', '/admin/api/jewelry-drafts/4'], ['PUT', '/admin/api/jewelry-drafts/4/photo']]) {
    assert.equal(can('owner', m, p), true, p);
    assert.equal(can('editor', m, p), true, p);
    assert.equal(can('sales', m, p), false, p);
  }
  for (const p of ['/admin/api/jewelry-drafts/approve', '/admin/api/jewelry-drafts/reject']) {
    assert.equal(can('owner', 'POST', p), true, p);
    assert.equal(can('editor', 'POST', p), false, p);
    assert.equal(can('sales', 'POST', p), false, p);
  }
  assert.ok(tabsFor('owner').includes('jewelry-drafts') && tabsFor('editor').includes('jewelry-drafts') && !tabsFor('sales').includes('jewelry-drafts'));
});

test('an import queues pending drafts and changes nothing in the catalog or in the watch queue', async () => {
  const { submit, count, call } = fixture();
  const res = await submit('ed@x.com', [ROW(1), ROW(2), GEM]);
  assert.equal(res.status, 201);
  const out = await res.json();
  assert.deepEqual(out.created.map((c) => c.index), [1, 2, 3]);
  assert.match(out.batch, /^imp-\d+$/);
  assert.equal(count(`SELECT COUNT(*) n FROM items`), 6, 'nothing entered the catalog');
  assert.equal(count(`SELECT COUNT(*) n FROM jewelry_specs`), 0);
  assert.equal(count(`SELECT COUNT(*) n FROM catalog_drafts`), 0, 'the watch queue is untouched');
  assert.equal(count(`SELECT COUNT(*) n FROM jewelry_drafts WHERE status = 'pending' AND source = 'import' AND submitted_by = 'ed@x.com' AND batch_label = 'joyas.csv'`), 3);
  const list = await (await call('ow@x.com', '/admin/api/jewelry-drafts')).json();
  assert.equal(list.pending.length, 3);
  assert.equal(list.canDecide, true);
  assert.equal((await (await call('ed@x.com', '/admin/api/jewelry-drafts')).json()).canDecide, false);
  assert.equal((await (await call('ow@x.com', '/admin/api/jewelry')).json()).items.length, 0, 'the jewelry list the publish job reads is untouched');
  assert.equal((await (await call('ow@x.com', '/admin/api/drafts')).json()).pending.length, 0, 'the watch queue screen shows none of it');
  assert.equal((await call('sales@x.com', '/admin/api/jewelry-drafts')).status, 403);
});

test('?dry=1 writes nothing and names every problem row by its position', async () => {
  const { post, count } = fixture();
  const body = { source: 'import', batchLabel: 'a.csv', rows: [ROW(1), { category: 'ring', titleEs: '' }, ROW(1), ROW(2)] };
  const out = await (await post('ed@x.com', '/admin/api/jewelry-drafts?dry=1', body)).json();
  assert.equal(out.dry, true);
  assert.deepEqual(out.ok.map((r) => r.index), [1, 4]);
  assert.deepEqual(out.skipped.map((r) => [r.index, r.code]), [[2, 'invalid'], [3, 'duplicate_in_file']]);
  assert.equal(count(`SELECT COUNT(*) n FROM jewelry_drafts`), 0);
});

test('an editor\'s "Nueva joya" waits for approval (202); an owner\'s goes straight in (201); sales is refused', async () => {
  const { call, post, count } = fixture();
  const ed = await post('ed@x.com', '/admin/api/jewelry', ROW(1));
  assert.equal(ed.status, 202);
  const body = await ed.json();
  assert.equal(body.pending, true);
  assert.equal(body.draft.status, 'pending');
  assert.equal(body.draft.slug, 'ring-anillo-solitario-j-1');
  assert.equal(count(`SELECT COUNT(*) n FROM items`), 6);
  const ow = await post('ow@x.com', '/admin/api/jewelry', ROW(2));
  assert.equal(ow.status, 201);
  assert.equal(count(`SELECT COUNT(*) n FROM jewelry_specs`), 1);
  // the same piece cannot be queued twice, nor queued when it is already in the catalog
  assert.equal((await post('ed2@x.com', '/admin/api/jewelry', ROW(1))).status, 409);
  assert.equal((await post('ed@x.com', '/admin/api/jewelry', ROW(2))).status, 409);
  assert.equal((await post('sales@x.com', '/admin/api/jewelry', ROW(9))).status, 403);
  assert.equal((await call('ow@x.com', '/admin/api/jewelry')).status, 200);
});

test('rows already in the catalog or already waiting are skipped with their reason, never queued twice', async () => {
  const { post, submit, count } = fixture();
  await post('ow@x.com', '/admin/api/jewelry', ROW(1));
  await submit('ed@x.com', [ROW(2)]);
  const out = await (await submit('ed2@x.com', [ROW(1), ROW(2), ROW(3)])).json();
  assert.deepEqual(out.skipped.map((s) => [s.index, s.code]), [[1, 'exists'], [2, 'pending_exists']]);
  assert.deepEqual(out.created.map((c) => c.index), [3]);
  assert.equal(count(`SELECT COUNT(*) n FROM jewelry_drafts WHERE status = 'pending'`), 2);
  assert.match(jewelRowProblem({ code: 'exists' }), /catálogo/);
  assert.match(jewelRowProblem({ code: 'duplicate_in_file' }), /referencia/);
});

test('approve: only an owner; the piece gets pj-/pg- ids, specs and history, and the draft records who and which piece', async () => {
  const { submit, post, count, db, call } = fixture();
  const { created } = await (await submit('ed@x.com', [ROW(1), GEM])).json();
  const [a, b] = created.map((c) => c.id);
  assert.equal((await post('ed@x.com', '/admin/api/jewelry-drafts/approve', { ids: [a] })).status, 403);
  assert.equal(count(`SELECT COUNT(*) n FROM items`), 6);
  const out = await (await post('ow@x.com', '/admin/api/jewelry-drafts/approve', { ids: [a, b] })).json();
  assert.deepEqual(out.approved.map((x) => x.itemId), ['pj-001', 'pg-001']);
  assert.deepEqual(out.failed, []);
  const item = (await (await call('ow@x.com', '/admin/api/jewelry/pj-001')).json());
  assert.deepEqual([item.item.kind, item.item.category, item.item.weightG, item.item.priceUsd, item.item.hasBox, item.item.hasCertificate, item.item.stones],
    ['jewelry', 'ring', 3.2, 1001, true, false, 'Diamante 0.50 ct']);
  assert.deepEqual(item.events.map((e) => e.field).sort(), ['created', 'submitted_by']);
  assert.equal(item.events.find((e) => e.field === 'submitted_by').actor, 'ed@x.com');
  assert.equal((await (await call('ow@x.com', '/admin/api/jewelry/pg-001')).json()).item.kind, 'gem');
  assert.deepEqual({ ...db.raw.prepare(`SELECT status, decided_by, item_id FROM jewelry_drafts WHERE id = ?`).get(a) }, { status: 'approved', decided_by: 'ow@x.com', item_id: 'pj-001' });
  assert.equal(count(`SELECT COUNT(*) n FROM items WHERE kind = 'watch'`), 6, 'the watches are untouched');
  assert.equal(count(`SELECT COUNT(*) n FROM watch_specs`), 6);
  // approving again changes nothing: one draft, one piece
  assert.deepEqual((await (await post('ow@x.com', '/admin/api/jewelry-drafts/approve', { ids: [a] })).json()).failed, [{ id: a, code: 'not_pending' }]);
  assert.equal(count(`SELECT COUNT(*) n FROM jewelry_specs`), 2);
  assert.deepEqual((await (await post('ow@x.com', '/admin/api/jewelry-drafts/approve', { ids: [999] })).json()).failed, [{ id: 999, code: 'not_found' }]);
});

test('a slug taken meanwhile fails that row only (slug_taken); the others are approved', async () => {
  const { submit, post, db, count } = fixture();
  const { created } = await (await submit('ed@x.com', [ROW(1), ROW(2)])).json();
  const [a, b] = created.map((c) => c.id);
  // an item with draft a's slug appears behind the queue's back (a watch with the same slug cannot, but any piece can)
  db.raw.exec(`INSERT INTO items (id, kind, slug, status, price_usd, sort_order, created_at, updated_at) VALUES ('pt-099', 'watch', 'ring-anillo-solitario-j-1', 'Available', 1, 99, ${T0}, ${T0})`);
  const out = await (await post('ow@x.com', '/admin/api/jewelry-drafts/approve', { ids: [a, b] })).json();
  assert.deepEqual(out.failed, [{ id: a, code: 'slug_taken' }]);
  assert.deepEqual(out.approved.map((x) => x.id), [b]);
  assert.equal(count(`SELECT COUNT(*) n FROM jewelry_specs`), 1);
  assert.equal(count(`SELECT COUNT(*) n FROM jewelry_drafts WHERE id = ${a} AND status = 'pending'`), 1, 'the failed draft stays pending');
});

test('reject: owner only, the reason is cleaned and persisted, a decided draft cannot be decided again, the slug is free to resubmit', async () => {
  const { submit, post, count, db, call } = fixture();
  const { created } = await (await submit('ed@x.com', [ROW(1), ROW(2)])).json();
  const [a, b] = created.map((c) => c.id);
  assert.equal((await post('ed@x.com', '/admin/api/jewelry-drafts/reject', { ids: [a], reason: 'x' })).status, 403);
  const out = await (await post('ow@x.com', '/admin/api/jewelry-drafts/reject', { ids: [a], reason: '  Precio sin confirmar <b>!</b> ' })).json();
  assert.deepEqual(out.rejected, [a]);
  assert.deepEqual({ ...db.raw.prepare(`SELECT status, reject_reason, decided_by FROM jewelry_drafts WHERE id = ?`).get(a) }, { status: 'rejected', reject_reason: 'Precio sin confirmar !', decided_by: 'ow@x.com' });
  assert.equal(count(`SELECT COUNT(*) n FROM items`), 6);
  assert.deepEqual((await (await post('ow@x.com', '/admin/api/jewelry-drafts/approve', { ids: [a] })).json()).failed, [{ id: a, code: 'not_pending' }]);
  assert.deepEqual((await (await post('ow@x.com', '/admin/api/jewelry-drafts/reject', { ids: [a, b] })).json()).failed, [{ id: a, code: 'not_pending' }]);
  assert.equal((await (await submit('ed@x.com', [ROW(1)])).json()).created.length, 1);
  const list = await (await call('ed@x.com', '/admin/api/jewelry-drafts')).json();
  assert.equal(list.decided.length, 2);
  assert.equal(list.decided.find((d) => d.id === a).rejectReason, 'Precio sin confirmar !', 'the submitter can read the reason');
});

test('withdraw: a submitter takes back their own pending piece, nobody else but an owner can', async () => {
  const { submit, call, count } = fixture();
  const { created } = await (await submit('ed@x.com', [ROW(1), ROW(2)])).json();
  const [a, b] = created.map((c) => c.id);
  assert.equal((await call('ed2@x.com', `/admin/api/jewelry-drafts/${a}`, { method: 'DELETE' })).status, 403);
  assert.equal((await call('ed@x.com', `/admin/api/jewelry-drafts/${a}`, { method: 'DELETE' })).status, 200);
  assert.equal((await call('ed@x.com', `/admin/api/jewelry-drafts/${a}`, { method: 'DELETE' })).status, 409);
  assert.equal((await call('ow@x.com', `/admin/api/jewelry-drafts/${b}`, { method: 'DELETE' })).status, 200);
  assert.equal((await call('ow@x.com', '/admin/api/jewelry-drafts/999', { method: 'DELETE' })).status, 404);
  assert.equal(count(`SELECT COUNT(*) n FROM jewelry_drafts WHERE status = 'withdrawn'`), 2);
  assert.equal(count(`SELECT COUNT(*) n FROM items`), 6);
});

test('an owner may import and approve in one step; an editor asking for it is refused', async () => {
  const { submit, count, db } = fixture();
  assert.equal((await submit('ed@x.com', [ROW(1)], { autoApprove: true })).status, 403);
  const out = await (await submit('ow@x.com', [ROW(1), ROW(2)], { autoApprove: true })).json();
  assert.deepEqual(out.approved.map((a) => a.itemId), ['pj-001', 'pj-002']);
  assert.equal(count(`SELECT COUNT(*) n FROM jewelry_specs`), 2);
  assert.equal(db.raw.prepare(`SELECT decided_by FROM jewelry_drafts WHERE id = ?`).get(out.created[0].id).decided_by, 'ow@x.com');
});

test('a draft photo is stored under jewelry/<slug>/ and becomes the piece\'s photo on approval', async () => {
  const { env, post, call, db } = fixture();
  const { draft } = await (await post('ed@x.com', '/admin/api/jewelry', ROW(1))).json();
  assert.equal((await call('ed2@x.com', `/admin/api/jewelry-drafts/${draft.id}/photo`, { method: 'PUT', body: JPEG })).status, 403, 'not the submitter');
  assert.equal((await call('sales@x.com', `/admin/api/jewelry-drafts/${draft.id}/photo`, { method: 'PUT', body: JPEG })).status, 403);
  const up = await call('ed@x.com', `/admin/api/jewelry-drafts/${draft.id}/photo`, { method: 'PUT', body: JPEG });
  assert.equal(up.status, 200);
  const photo = (await up.json()).draft.photo;
  assert.match(photo.key, /^jewelry\/ring-anillo-solitario-j-1\/[0-9a-f]{12}\.jpg$/);
  assert.equal(env.PHOTOS.objects.size, 1);
  assert.equal(db.raw.prepare(`SELECT COUNT(*) n FROM item_photos`).get().n, 0, 'not on any piece yet');

  const out = await (await post('ow@x.com', '/admin/api/jewelry-drafts/approve', { ids: [draft.id] })).json();
  const row = db.raw.prepare(`SELECT key, ext, uploaded_by FROM item_photos WHERE item_id = ?`).get(out.approved[0].itemId);
  assert.deepEqual({ ...row }, { key: photo.key, ext: 'jpg', uploaded_by: 'ed@x.com' });
  assert.equal((await (await call('ow@x.com', `/admin/api/jewelry/${out.approved[0].itemId}`)).json()).item.photo.key, photo.key);
  // a decided draft takes no more photos
  assert.equal((await call('ow@x.com', `/admin/api/jewelry-drafts/${draft.id}/photo`, { method: 'PUT', body: JPEG })).status, 409);
  // and a file that is not a JPG or PNG is refused
  const { draft: d2 } = await (await post('ed@x.com', '/admin/api/jewelry', ROW(2))).json();
  assert.equal((await call('ed@x.com', `/admin/api/jewelry-drafts/${d2.id}/photo`, { method: 'PUT', body: pad([1, 2, 3, 4]) })).status, 415);
});

test('the Resumen counts what waits for approval, for owners and editors only, apart from the watch count', async () => {
  const { submit, call } = fixture();
  await submit('ed@x.com', [ROW(1), ROW(2)]);
  const ow = await (await call('ow@x.com', '/admin/api/summary')).json();
  assert.equal(ow.jewelryDrafts.pending, 2);
  assert.equal(ow.drafts.pending, 0);
  assert.equal((await (await call('ed@x.com', '/admin/api/summary')).json()).jewelryDrafts.pending, 2);
  assert.equal('jewelryDrafts' in (await (await call('sales@x.com', '/admin/api/summary')).json()), false);
});

test('a batch bigger than the JSON cap is a 413, and an import is capped at 300 rows', async () => {
  const { post } = fixture();
  assert.equal((await post('ow@x.com', '/admin/api/jewelry-drafts', { source: 'import', rows: Array.from({ length: 301 }, (_, i) => ROW(i)) })).status, 413);
  assert.equal((await post('ow@x.com', '/admin/api/jewelry-drafts', { source: 'import', rows: [ROW(1, { reference: 'x'.repeat(600 * 1024) })] })).status, 413);
});

test('two queues, one table: Gemas por aprobar and Joyas por aprobar each list only their own, and a row of the wrong kind is left out', async () => {
  const { post, submit, call } = fixture();
  await submit('ed@x.com', [ROW(1), GEM, ROW(2, { category: 'gem', titleEs: 'Rubí' })]);
  const j = await (await call('ow@x.com', '/admin/api/jewelry-drafts?kind=jewelry')).json();
  const g = await (await call('ow@x.com', '/admin/api/jewelry-drafts?kind=gem')).json();
  const all = await (await call('ow@x.com', '/admin/api/jewelry-drafts')).json();
  assert.deepEqual([j.pending.length, g.pending.length, all.pending.length], [1, 2, 3]);
  assert.ok(g.pending.every((d) => d.category === 'gem') && j.pending.every((d) => d.category !== 'gem'));
  // the screen says which queue it is: a gem sent from Joyas por aprobar, or a ring from Gemas por aprobar, is skipped with a reason
  const rows = [ROW(3), { ...GEM, reference: 'G-9' }];
  const toJewelry = await (await post('ed@x.com', '/admin/api/jewelry-drafts?dry=1', { source: 'import', kind: 'jewelry', rows })).json();
  assert.deepEqual([toJewelry.ok.map((r) => r.index), toJewelry.skipped.map((r) => [r.index, r.fields.category])], [[1], [[2, 'wrong_kind_jewelry']]]);
  const toGems = await (await post('ed@x.com', '/admin/api/jewelry-drafts?dry=1', { source: 'import', kind: 'gem', rows })).json();
  assert.deepEqual([toGems.ok.map((r) => r.index), toGems.skipped.map((r) => [r.index, r.fields.category])], [[2], [[1, 'wrong_kind_gem']]]);
  assert.equal((await post('ed@x.com', '/admin/api/jewelry-drafts', { source: 'import', kind: 'watch', rows })).status, 400);
  assert.equal((await post('sales@x.com', '/admin/api/jewelry-drafts?kind=gem', {})).status, 403);
});

test('the Resumen counts gems apart from jewelry', async () => {
  const { submit, call } = fixture();
  await submit('ed@x.com', [ROW(1), GEM, ROW(2, { category: 'gem', titleEs: 'Rubí' })]);
  const s = (await (await call('ow@x.com', '/admin/api/summary')).json()).jewelryDrafts;
  assert.deepEqual(s, { pending: 1, gems: 2 });
});

test('Resumen: the second catalog has its own counts and new pieces, apart from the watches', async () => {
  const { post, call } = fixture();
  assert.deepEqual((await (await call('ed@x.com', '/admin/api/summary')).json()).jewelry, { available: 0, reserved: 0, sold: 0, newPieces: [] });
  await post('ow@x.com', '/admin/api/jewelry', ROW(1));
  await post('ow@x.com', '/admin/api/jewelry', GEM);
  await call('ow@x.com', '/admin/api/jewelry/pj-001', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'Sold' }) });
  const s = await (await call('sales@x.com', '/admin/api/summary')).json();
  assert.deepEqual([s.jewelry.available, s.jewelry.reserved, s.jewelry.sold], [1, 0, 1]);
  assert.deepEqual(s.jewelry.newPieces.map((p) => p.id).sort(), ['pg-001', 'pj-001']);
  assert.equal(s.inventory.available + s.inventory.reserved + s.inventory.sold, 6, 'the watch counts are untouched');
});

test('Campañas: a jewelry or gem piece can be listed; the piece row names it and warns when sold; an unknown pj- id is still refused', async () => {
  const { post, call, db } = fixture();
  await post('ow@x.com', '/admin/api/jewelry', ROW(1));
  await post('ow@x.com', '/admin/api/jewelry', GEM);
  const made = await (await post('ow@x.com', '/admin/api/campaigns', { slug: 'black-friday', titleEs: 'Black Friday', titleEn: 'Black Friday' })).json();
  const id = made.campaign?.id || made.item?.id || made.id;
  const put = (items) => call('ow@x.com', `/admin/api/campaigns/${id}/items`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items }) });
  assert.equal((await put([{ itemId: 'pj-001', priceUsd: 900, wasPriceUsd: 1001 }, { itemId: 'pg-001' }, { itemId: 'pt-001' }])).status, 200);
  assert.equal((await put([{ itemId: 'pj-099' }])).status, 400, 'unknown_item');
  const got = await (await call('ow@x.com', `/admin/api/campaigns/${id}`)).json();
  const byId = Object.fromEntries(got.items.map((i) => [i.itemId, i]));
  assert.deepEqual([byId['pj-001'].label, byId['pj-001'].catalogPriceUsd, byId['pj-001'].status], ['Anillo solitario · J-1', 1001, 'Available']);
  assert.equal(byId['pg-001'].label, 'Esmeralda suelta · G-1');
  assert.ok(byId['pt-001'].label, 'a watch still gets its own label');
  db.raw.exec(`UPDATE items SET status = 'Sold' WHERE id = 'pg-001'`);
  const again = await (await call('ow@x.com', `/admin/api/campaigns/${id}`)).json();
  assert.ok(again.warnings.some((w) => w.code === 'piece_sold' && w.itemId === 'pg-001'));
});
