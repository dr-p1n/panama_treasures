// The approval queue: a piece reaches `items` only when an owner approves it. Real SQLite (node:sqlite) behind the real Worker.
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { parseDraftBatch, parseIds } from '../src/lib/drafts.js';
import { memoryDb, seedWatches } from './helpers.mjs';

const T0 = 1_700_000_000_000;
const pad = (head, n = 64) => { const b = new Uint8Array(n); b.set(head); return b; };
const JPEG = pad([0xff, 0xd8, 0xff, 0xe0]);
const PNG = pad([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const fakeBucket = () => { const objects = new Map(); return { objects, put: async (key, body, opts) => { objects.set(key, { body, opts }); } }; };

function fixture() {
  const db = memoryDb();
  seedWatches(db, T0);
  db.raw.exec(`INSERT INTO admin_users (email, role) VALUES ('sales@x.com','sales'), ('ed@x.com','editor'), ('ed2@x.com','editor'), ('ow@x.com','owner')`);
  const env = { DEV_ADMIN_EMAIL: 'owner@localhost', DB: db, PHOTOS: fakeBucket() };
  const call = (email, path, init = {}) => worker.fetch(
    new Request(`http://localhost:8788${path}`, { ...init, headers: { 'X-Dev-Email': email, 'X-Requested-With': 'admin', ...(init.headers || {}) } }), env);
  const post = (email, path, body) => call(email, path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const submit = (email, rows, extra = {}) => post(email, '/admin/api/drafts', { source: 'import', batchLabel: 'catalogo.csv', rows, ...extra });
  const count = (sql) => db.raw.prepare(sql).get().n;
  return { db, env, call, post, submit, count };
}

const ROW = (n, over = {}) => ({ brand: 'Tudor', model: 'Black Bay', reference: String(n), priceUsd: 3400 + n, ...over });
const MANUAL = { brand: 'Rolex', model: 'Submariner', reference: '124060', priceUsd: 12500, movement: 'Automatic', caseSizeMm: '41', hasBox: true, hasPapers: false };

test('parseDraftBatch: roles, shape, limits, and one verdict per row with its position', () => {
  assert.equal(parseDraftBatch({ source: 'import', rows: [ROW(1)] }, 'sales').err.status, 403);
  assert.equal(parseDraftBatch({ source: 'nope', rows: [ROW(1)] }, 'editor').err.fields.source, 'invalid');
  assert.equal(parseDraftBatch({ source: 'import', rows: [] }, 'editor').err.fields.rows, 'empty');
  assert.equal(parseDraftBatch({ source: 'import', rows: Array.from({ length: 301 }, (_, i) => ROW(i)) }, 'owner').err.status, 413);
  assert.equal(parseDraftBatch({ source: 'manual', rows: [ROW(1), ROW(2)] }, 'editor').err.fields.rows, 'one');
  assert.equal(parseDraftBatch({ source: 'import', rows: [ROW(1)], autoApprove: true }, 'editor').err.status, 403, 'only an owner may auto-approve');
  assert.equal(parseDraftBatch({ source: 'import', rows: [ROW(1)], extra: 1 }, 'owner').err.fields.extra, 'unknown');
  const p = parseDraftBatch({ source: 'import', batchLabel: '<b>x.csv</b>', rows: [ROW(1), { brand: '' }, ROW(1), ROW(2)] }, 'editor');
  assert.equal(p.label, 'x.csv');
  assert.deepEqual(p.rows.map((r) => (r.d ? 'ok' : r.error.code)), ['ok', 'invalid', 'duplicate_in_file', 'ok']);
  assert.deepEqual(p.rows.map((r) => r.index), [1, 2, 3, 4]);
});

test('parseIds: 1..100 distinct positive integers', () => {
  assert.deepEqual(parseIds({ ids: [3, 3, 5] }), [3, 5]);
  for (const bad of [null, {}, { ids: [] }, { ids: ['1'] }, { ids: [0] }, { ids: [1.5] }, { ids: Array.from({ length: 101 }, (_, i) => i + 1) }]) assert.equal(parseIds(bad), null);
});

test('an import queues pending drafts and changes nothing in the catalog', async () => {
  const { submit, count, call } = fixture();
  const res = await submit('ed@x.com', [ROW(1), ROW(2), ROW(3)]);
  assert.equal(res.status, 201);
  const out = await res.json();
  assert.deepEqual(out.created.map((c) => c.index), [1, 2, 3]);
  assert.match(out.batch, /^imp-\d+$/);
  assert.equal(count(`SELECT COUNT(*) n FROM items`), 6, 'nothing entered the catalog');
  assert.equal(count(`SELECT COUNT(*) n FROM catalog_drafts WHERE status = 'pending' AND source = 'import' AND submitted_by = 'ed@x.com' AND batch_label = 'catalogo.csv'`), 3);
  const list = await (await call('ow@x.com', '/admin/api/drafts')).json();
  assert.equal(list.pending.length, 3);
  assert.equal(list.canDecide, true);
  assert.equal((await (await call('ed@x.com', '/admin/api/drafts')).json()).canDecide, false);
  // the public inventory the publish job reads is untouched
  assert.equal((await (await call('ow@x.com', '/admin/api/inventory')).json()).items.length, 6);
});

test('an editor\'s "Nueva pieza" waits for approval (202); an owner\'s goes straight in (201)', async () => {
  const { call, post, count } = fixture();
  const ed = await post('ed@x.com', '/admin/api/inventory', MANUAL);
  assert.equal(ed.status, 202);
  const body = await ed.json();
  assert.equal(body.pending, true);
  assert.equal(body.draft.status, 'pending');
  assert.equal(body.draft.slug, 'rolex-submariner-124060');
  assert.equal(count(`SELECT COUNT(*) n FROM items`), 6);
  const ow = await post('ow@x.com', '/admin/api/inventory', { ...MANUAL, reference: '124061' });
  assert.equal(ow.status, 201);
  assert.equal(count(`SELECT COUNT(*) n FROM items`), 7);
  // the same piece cannot be queued twice
  assert.equal((await post('ed2@x.com', '/admin/api/inventory', MANUAL)).status, 409);
  assert.equal((await call('sales@x.com', '/admin/api/drafts')).status, 403);
});

test('dry run reports each row and writes nothing', async () => {
  const { post, count } = fixture();
  const rows = [ROW(1), { brand: 'Rolex', model: '' , priceUsd: 'x' }, ROW(1), { brand: 'Rolex', model: 'Datejust', reference: '116200', priceUsd: 9000 }, ROW(9, { priceUsd: 20 })];
  const res = await post('ed@x.com', '/admin/api/drafts?dry=1', { source: 'import', batchLabel: 'f.xlsx', rows });
  assert.equal(res.status, 200);
  const out = await res.json();
  assert.equal(out.dry, true);
  assert.deepEqual(out.ok.map((r) => r.index), [1, 5]);
  assert.deepEqual(out.ok.find((r) => r.index === 5).warnings, ['off_site:price_out_of_range']);
  assert.deepEqual(out.skipped.map((r) => [r.index, r.code]), [[2, 'invalid'], [3, 'duplicate_in_file'], [4, 'exists']]);
  assert.equal(count(`SELECT COUNT(*) n FROM catalog_drafts`), 0);
});

test('a bad row never blocks the good ones; a piece already waiting or in the catalog is skipped, not duplicated', async () => {
  const { submit, count } = fixture();
  await submit('ed@x.com', [ROW(1)]);
  const out = await (await submit('ed2@x.com', [ROW(1), ROW(2), { brand: '', model: 'x', priceUsd: 5 }, { brand: 'Rolex', model: 'Datejust', reference: '116200', priceUsd: 9000 }])).json();
  assert.deepEqual(out.created.map((c) => c.index), [2]);
  assert.deepEqual(out.skipped.map((s) => [s.index, s.code]), [[1, 'pending_exists'], [3, 'invalid'], [4, 'exists']]);
  assert.equal(count(`SELECT COUNT(*) n FROM catalog_drafts`), 2);
});

test('only an owner approves: the piece is created with the next pt- id, the draft closes, and the history says who did what', async () => {
  const { submit, call, post, count, db } = fixture();
  const { created } = await (await submit('ed@x.com', [ROW(1), ROW(2)])).json();
  assert.equal((await post('ed@x.com', '/admin/api/drafts/approve', { ids: [created[0].id] })).status, 403);
  assert.equal((await post('sales@x.com', '/admin/api/drafts/approve', { ids: [created[0].id] })).status, 403);
  assert.equal(count(`SELECT COUNT(*) n FROM items`), 6);

  const res = await post('ow@x.com', '/admin/api/drafts/approve', { ids: created.map((c) => c.id) });
  assert.equal(res.status, 200);
  const out = await res.json();
  assert.deepEqual(out.approved.map((a) => a.itemId), ['pt-007', 'pt-008']);
  assert.deepEqual(out.failed, []);
  const item = db.raw.prepare(`SELECT i.slug, i.price_usd, i.status, w.brand, w.model FROM items i JOIN watch_specs w ON w.item_id = i.id WHERE i.id = 'pt-007'`).get();
  assert.deepEqual({ ...item }, { slug: 'tudor-black-bay-1', price_usd: 3401, status: 'Available', brand: 'Tudor', model: 'Black Bay' });
  const ev = db.raw.prepare(`SELECT field, new_value, actor FROM item_events WHERE item_id = 'pt-007' ORDER BY id`).all();
  assert.deepEqual(ev.map((e) => [e.field, e.actor]), [['created', 'ow@x.com'], ['submitted_by', 'ed@x.com']]);
  const d = db.raw.prepare(`SELECT status, decided_by, item_id FROM catalog_drafts WHERE id = ?`).get(created[0].id);
  assert.deepEqual({ ...d }, { status: 'approved', decided_by: 'ow@x.com', item_id: 'pt-007' });
  assert.equal((await (await call('ow@x.com', '/admin/api/inventory')).json()).items.length, 8);
  assert.ok(Number(db.raw.prepare(`SELECT value FROM meta WHERE key = 'last_change_at'`).get().value) > T0, 'the piece counts as an unpublished change');
});

test('approving twice (two owners at once) creates one piece', async () => {
  const { submit, post, count } = fixture();
  const { created } = await (await submit('ed@x.com', [ROW(1)])).json();
  const ids = [created[0].id];
  const [a, b] = await Promise.all([post('ow@x.com', '/admin/api/drafts/approve', { ids }), post('ow@x.com', '/admin/api/drafts/approve', { ids })]);
  const results = [await a.json(), await b.json()];
  assert.equal(results.flatMap((r) => r.approved).length, 1);
  assert.equal(results.flatMap((r) => r.failed).length, 1);
  assert.equal(count(`SELECT COUNT(*) n FROM items`), 7);
  assert.equal(count(`SELECT COUNT(*) n FROM catalog_drafts WHERE status = 'approved'`), 1);
});

test('a slug taken in the catalog while a draft waits: that draft stays pending with slug_taken; the others go through', async () => {
  const { submit, post, count, db } = fixture();
  const { created } = await (await submit('ed@x.com', [ROW(1), ROW(2)])).json();
  await post('ow@x.com', '/admin/api/inventory', ROW(1)); // an owner adds the same piece directly
  const out = await (await post('ow@x.com', '/admin/api/drafts/approve', { ids: created.map((c) => c.id) })).json();
  assert.deepEqual(out.failed, [{ id: created[0].id, code: 'slug_taken' }]);
  assert.equal(out.approved.length, 1);
  assert.equal(db.raw.prepare(`SELECT status FROM catalog_drafts WHERE id = ?`).get(created[0].id).status, 'pending');
  assert.equal(count(`SELECT COUNT(*) n FROM items`), 8);
});

test('reject keeps a reason and creates nothing; a decided draft cannot be decided again', async () => {
  const { submit, post, count, db, call } = fixture();
  const { created } = await (await submit('ed@x.com', [ROW(1), ROW(2)])).json();
  const [a, b] = created.map((c) => c.id);
  assert.equal((await post('ed@x.com', '/admin/api/drafts/reject', { ids: [a], reason: 'x' })).status, 403);
  const out = await (await post('ow@x.com', '/admin/api/drafts/reject', { ids: [a], reason: '  Precio sin confirmar <b>!</b> ' })).json();
  assert.deepEqual(out.rejected, [a]);
  assert.deepEqual({ ...db.raw.prepare(`SELECT status, reject_reason, decided_by FROM catalog_drafts WHERE id = ?`).get(a) }, { status: 'rejected', reject_reason: 'Precio sin confirmar !', decided_by: 'ow@x.com' });
  assert.equal(count(`SELECT COUNT(*) n FROM items`), 6);
  assert.deepEqual((await (await post('ow@x.com', '/admin/api/drafts/approve', { ids: [a] })).json()).failed, [{ id: a, code: 'not_pending' }]);
  assert.deepEqual((await (await post('ow@x.com', '/admin/api/drafts/reject', { ids: [a, b] })).json()).failed, [{ id: a, code: 'not_pending' }]);
  assert.equal(count(`SELECT COUNT(*) n FROM items`), 6);
  // the rejected piece can be submitted again (the slug is free once the draft is decided)
  assert.equal((await (await submit('ed@x.com', [ROW(1)])).json()).created.length, 1);
  assert.equal((await (await call('ow@x.com', '/admin/api/drafts')).json()).decided.length, 2);
});

test('withdraw: a submitter takes back their own pending piece, nobody else but an owner can', async () => {
  const { submit, call, count } = fixture();
  const { created } = await (await submit('ed@x.com', [ROW(1), ROW(2)])).json();
  const [a, b] = created.map((c) => c.id);
  assert.equal((await call('ed2@x.com', `/admin/api/drafts/${a}`, { method: 'DELETE' })).status, 403);
  assert.equal((await call('ed@x.com', `/admin/api/drafts/${a}`, { method: 'DELETE' })).status, 200);
  assert.equal((await call('ed@x.com', `/admin/api/drafts/${a}`, { method: 'DELETE' })).status, 409);
  assert.equal((await call('ow@x.com', `/admin/api/drafts/${b}`, { method: 'DELETE' })).status, 200);
  assert.equal((await call('ow@x.com', '/admin/api/drafts/999', { method: 'DELETE' })).status, 404);
  assert.equal(count(`SELECT COUNT(*) n FROM catalog_drafts WHERE status = 'withdrawn'`), 2);
  assert.equal(count(`SELECT COUNT(*) n FROM items`), 6);
});

test('an owner may import and approve in one step; an editor asking for it is refused', async () => {
  const { submit, count, db } = fixture();
  assert.equal((await submit('ed@x.com', [ROW(1)], { autoApprove: true })).status, 403);
  const out = await (await submit('ow@x.com', [ROW(1), ROW(2)], { autoApprove: true })).json();
  assert.deepEqual(out.approved.map((a) => a.itemId), ['pt-007', 'pt-008']);
  assert.equal(count(`SELECT COUNT(*) n FROM items`), 8);
  assert.equal(db.raw.prepare(`SELECT decided_by FROM catalog_drafts WHERE id = ?`).get(out.created[0].id).decided_by, 'ow@x.com');
});

test('a draft photo is stored under watches/<slug>/ and becomes the piece\'s photo on approval', async () => {
  const { env, post, call, db } = fixture();
  const { draft } = await (await post('ed@x.com', '/admin/api/inventory', MANUAL)).json();
  assert.equal((await call('ed2@x.com', `/admin/api/drafts/${draft.id}/photo`, { method: 'PUT', body: JPEG })).status, 403, 'not the submitter');
  assert.equal((await call('sales@x.com', `/admin/api/drafts/${draft.id}/photo`, { method: 'PUT', body: JPEG })).status, 403);
  const up = await call('ed@x.com', `/admin/api/drafts/${draft.id}/photo`, { method: 'PUT', body: JPEG });
  assert.equal(up.status, 200);
  const photo = (await up.json()).draft.photo;
  assert.match(photo.key, /^watches\/rolex-submariner-124060\/[0-9a-f]{12}\.jpg$/);
  assert.equal(env.PHOTOS.objects.size, 1);
  assert.equal(db.raw.prepare(`SELECT COUNT(*) n FROM item_photos`).get().n, 0, 'not on any piece yet');

  const out = await (await post('ow@x.com', '/admin/api/drafts/approve', { ids: [draft.id] })).json();
  const row = db.raw.prepare(`SELECT key, ext, uploaded_by FROM item_photos WHERE item_id = ?`).get(out.approved[0].itemId);
  assert.deepEqual({ ...row }, { key: photo.key, ext: 'jpg', uploaded_by: 'ed@x.com' });
  const item = (await (await call('ow@x.com', `/admin/api/inventory/${out.approved[0].itemId}`)).json()).item;
  assert.equal(item.photo.key, photo.key);
  // a decided draft takes no more photos
  assert.equal((await call('ow@x.com', `/admin/api/drafts/${draft.id}/photo`, { method: 'PUT', body: JPEG })).status, 409);
});

test('a draft takes a front and a back photo; both become the piece\'s photos on approval', async () => {
  const { env, post, call, db } = fixture();
  const { draft } = await (await post('ed@x.com', '/admin/api/inventory', MANUAL)).json();
  const front = (await (await call('ed@x.com', `/admin/api/drafts/${draft.id}/photo`, { method: 'PUT', body: JPEG })).json()).draft;
  const backUp = await call('ed@x.com', `/admin/api/drafts/${draft.id}/photo?side=back`, { method: 'PUT', body: PNG });
  assert.equal(backUp.status, 200);
  const shown = (await backUp.json()).draft;
  assert.match(shown.photoBack.key, /^watches\/rolex-submariner-124060\/back-[0-9a-f]{12}\.png$/);
  assert.equal(shown.photo.key, front.photo.key, 'the front is untouched by the back');
  assert.equal(env.PHOTOS.objects.size, 2);
  assert.equal((await call('ed2@x.com', `/admin/api/drafts/${draft.id}/photo?side=back`, { method: 'PUT', body: PNG })).status, 403, 'not the submitter');
  assert.equal((await call('ed@x.com', `/admin/api/drafts/${draft.id}/photo?side=nope`, { method: 'PUT', body: PNG })).status, 400);
  assert.equal(db.raw.prepare(`SELECT COUNT(*) n FROM item_photos_back`).get().n, 0, 'not on any piece yet');

  const out = await (await post('ow@x.com', '/admin/api/drafts/approve', { ids: [draft.id] })).json();
  const id = out.approved[0].itemId;
  const row = db.raw.prepare(`SELECT key, ext, uploaded_by FROM item_photos_back WHERE item_id = ?`).get(id);
  assert.deepEqual({ ...row }, { key: shown.photoBack.key, ext: 'png', uploaded_by: 'ed@x.com' });
  const item = (await (await call('ow@x.com', `/admin/api/inventory/${id}`)).json()).item;
  assert.equal(item.photo.key, front.photo.key);
  assert.equal(item.photoBack.key, shown.photoBack.key);
  assert.deepEqual(db.raw.prepare(`SELECT field FROM item_events WHERE item_id = ? AND field LIKE 'photo%' ORDER BY id`).all(id).map((e) => e.field), ['photo', 'photo_back']);
  assert.equal((await call('ow@x.com', `/admin/api/drafts/${draft.id}/photo?side=back`, { method: 'PUT', body: PNG })).status, 409, 'a decided draft takes no more photos');
});

test('a draft with only a back photo is approved with only a back photo', async () => {
  const { post, call, db } = fixture();
  const { draft } = await (await post('ed@x.com', '/admin/api/inventory', MANUAL)).json();
  await call('ed@x.com', `/admin/api/drafts/${draft.id}/photo?side=back`, { method: 'PUT', body: JPEG });
  const out = await (await post('ow@x.com', '/admin/api/drafts/approve', { ids: [draft.id] })).json();
  assert.equal(out.approved.length, 1);
  assert.equal(db.raw.prepare(`SELECT COUNT(*) n FROM item_photos`).get().n, 0);
  assert.equal(db.raw.prepare(`SELECT COUNT(*) n FROM item_photos_back`).get().n, 1);
});

test('the Resumen counts what waits for approval, for owners and editors only', async () => {
  const { submit, call } = fixture();
  await submit('ed@x.com', [ROW(1), ROW(2)]);
  assert.equal((await (await call('ow@x.com', '/admin/api/summary')).json()).drafts.pending, 2);
  assert.equal((await (await call('ed@x.com', '/admin/api/summary')).json()).drafts.pending, 2);
  assert.equal('drafts' in (await (await call('sales@x.com', '/admin/api/summary')).json()), false);
});

test('a batch bigger than the JSON cap is a 413, and an import is capped at 300 rows', async () => {
  const { post } = fixture();
  assert.equal((await post('ow@x.com', '/admin/api/drafts', { source: 'import', rows: Array.from({ length: 301 }, (_, i) => ROW(i)) })).status, 413);
  const huge = 'x'.repeat(600 * 1024);
  assert.equal((await post('ow@x.com', '/admin/api/drafts', { source: 'import', rows: [ROW(1, { reference: huge })] })).status, 413);
});

test('a draft takes the optional side view and detail too; approval copies all four photos', async () => {
  const { env, post, call, db } = fixture();
  const { draft } = await (await post('ed@x.com', '/admin/api/inventory', MANUAL)).json();
  const up = (side, body) => call('ed@x.com', `/admin/api/drafts/${draft.id}/photo${side === 'front' ? '' : `?side=${side}`}`, { method: 'PUT', body });
  assert.equal((await up('front', JPEG)).status, 200);
  assert.equal((await up('back', PNG)).status, 200);
  assert.equal((await up('side', PNG)).status, 200);
  const shown = (await (await up('detail', JPEG)).json()).draft;
  assert.match(shown.photoSide.key, /\/side-[0-9a-f]{12}\.png$/);
  assert.match(shown.photoDetail.key, /\/detail-[0-9a-f]{12}\.jpg$/);
  assert.equal(env.PHOTOS.objects.size, 4);
  const out = await (await post('ow@x.com', '/admin/api/drafts/approve', { ids: [draft.id] })).json();
  const id = out.approved[0].itemId;
  const item = (await (await call('ow@x.com', `/admin/api/inventory/${id}`)).json()).item;
  assert.equal(item.photoSide.key, shown.photoSide.key);
  assert.equal(item.photoDetail.key, shown.photoDetail.key);
  assert.deepEqual(db.raw.prepare(`SELECT field FROM item_events WHERE item_id = ? AND field LIKE 'photo%' ORDER BY id`).all(id).map((e) => e.field), ['photo', 'photo_back', 'photo_side', 'photo_detail']);
  assert.equal((await up('detail', JPEG)).status, 409, 'a decided draft takes no more photos');
});
