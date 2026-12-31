// The collectibles API (third catalog): roles, creation (owner direct, editor via the queue), the certificate rules, changes and history,
// photo, delete, the approval queue and the import preview. Real SQLite behind the real Worker.
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { parseCollectibleBatch } from '../src/lib/collectible-drafts.js';
import { can } from '../src/lib/roles.js';
import { memoryDb, seedWatches } from './helpers.mjs';

const T0 = 1_700_000_000_000;
const pad = (head, n = 64) => { const b = new Uint8Array(n); b.set(head); return b; };
const JPEG = pad([0xff, 0xd8, 0xff, 0xe0]);
const fakeBucket = () => { const objects = new Map(); return { objects, put: async (k, b, o) => { objects.set(k, { b, o }); }, delete: async (k) => { objects.delete(k); } }; };

function fixture() {
  const db = memoryDb();
  seedWatches(db, T0);
  db.raw.exec(`INSERT INTO admin_users (email, role) VALUES ('sales@x.com','sales'), ('ed@x.com','editor'), ('ed2@x.com','editor'), ('ow@x.com','owner')`);
  const env = { DEV_ADMIN_EMAIL: 'owner@localhost', DB: db, PHOTOS: fakeBucket() };
  const call = (email, path, init = {}) => worker.fetch(
    new Request(`http://localhost:8788${path}`, { ...init, headers: { 'X-Dev-Email': email, 'X-Requested-With': 'admin', ...(init.headers || {}) } }), env);
  const send = (method) => (email, path, body) => call(email, path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const count = (sql) => db.raw.prepare(sql).get().n;
  return { db, env, call, post: send('POST'), patch: send('PATCH'), del: send('DELETE'), count };
}

const COIN = { category: 'coin', titleEs: 'Balboa 1931', priceUsd: 800, issuerCountry: 'PA', year: '1931', material: 'Plata', weightG: '20,0', fineness: 900, grader: 'NGC', grade: 'MS 63', certNumber: '1001' };
const PLAIN = { ...COIN, grader: 'none', grade: '', certNumber: '' };

test('roles: everyone reads; owner and editor add; sales changes only status and price; only an owner deletes or decides', () => {
  assert.ok(can('sales', 'GET', '/admin/api/collectibles'));
  assert.ok(can('sales', 'PATCH', '/admin/api/collectibles/pc-001'));
  assert.ok(!can('sales', 'GET', '/admin/api/collectible-drafts'));
  assert.ok(can('editor', 'POST', '/admin/api/collectible-drafts'));
  assert.ok(!can('editor', 'POST', '/admin/api/collectible-drafts/approve'));
  assert.ok(can('owner', 'POST', '/admin/api/collectible-drafts/approve'));
  assert.ok(!can('editor', 'DELETE', '/admin/api/collectibles/pc-001'));
  assert.ok(can('owner', 'DELETE', '/admin/api/collectibles/pc-001'));
  assert.ok(can('editor', 'PUT', '/admin/api/photos/collectibles/pc-001') && !can('sales', 'PUT', '/admin/api/photos/collectibles/pc-001'));
});

test('owner creates a coin straight into the catalog (201); the list and the detail show it; the watch list does not', async () => {
  const f = fixture();
  const res = await f.post('ow@x.com', '/admin/api/collectibles', COIN);
  assert.equal(res.status, 201);
  const { item } = await res.json();
  assert.deepEqual([item.id, item.issuerCountry, item.grade, item.certNumber, item.weightG, item.yearNum], ['pc-001', 'PA', 'MS 63', '1001', 20, 1931]);
  const list = await (await f.call('sales@x.com', '/admin/api/collectibles')).json();
  assert.equal(list.items.length, 1);
  assert.ok(list.grades.includes('MS 63') && list.graders.includes('PCGS'));
  const detail = await (await f.call('ed@x.com', '/admin/api/collectibles/pc-001')).json();
  assert.equal(detail.events[0].field, 'created');
  const inv = await (await f.call('ow@x.com', '/admin/api/inventory')).json();
  assert.ok(!JSON.stringify(inv).includes('Balboa'));
  assert.equal(f.count(`SELECT COUNT(*) n FROM items WHERE line = 'collectible'`), 1);
});

test('validation errors name the field; sales cannot add; a certificate needs a grader', async () => {
  const f = fixture();
  assert.equal((await f.post('sales@x.com', '/admin/api/collectibles', COIN)).status, 403);
  const bad = await f.post('ow@x.com', '/admin/api/collectibles', { ...COIN, grade: 'MS 99', certNumber: '' });
  assert.equal(bad.status, 400);
  assert.equal((await bad.json()).fields.grade, 'invalid');
  const noGrader = await f.post('ow@x.com', '/admin/api/collectibles', { ...PLAIN, certNumber: '5' });
  assert.equal((await noGrader.json()).fields.certNumber, 'not_applicable');
  assert.equal(f.count(`SELECT COUNT(*) n FROM items WHERE line = 'collectible'`), 0);
});

test('several units of one coin: both are created (slug -2); the same certificate is a 409 naming the field', async () => {
  const f = fixture();
  assert.equal((await f.post('ow@x.com', '/admin/api/collectibles', PLAIN)).status, 201);
  const second = await f.post('ow@x.com', '/admin/api/collectibles', PLAIN);
  assert.equal(second.status, 201);
  assert.equal((await second.json()).item.slug, 'coin-balboa-1931-1931-2');
  assert.equal((await f.post('ow@x.com', '/admin/api/collectibles', COIN)).status, 201);
  const dup = await f.post('ow@x.com', '/admin/api/collectibles', COIN);
  assert.equal(dup.status, 409);
  assert.equal((await dup.json()).fields.certNumber, 'taken');
  const code = { ...PLAIN, internalCode: 'M-1' };
  assert.equal((await f.post('ow@x.com', '/admin/api/collectibles', code)).status, 201);
  assert.equal((await (await f.post('ow@x.com', '/admin/api/collectibles', code)).json()).fields.internalCode, 'taken');
});

test("an editor's coin waits in the queue (202); nothing is in the catalog until an owner approves", async () => {
  const f = fixture();
  const res = await f.post('ed@x.com', '/admin/api/collectibles', COIN);
  assert.equal(res.status, 202);
  const { draft } = await res.json();
  assert.deepEqual([draft.status, draft.grader, draft.issuerCountry, draft.certNumber], ['pending', 'NGC', 'PA', '1001']);
  assert.equal(f.count(`SELECT COUNT(*) n FROM items WHERE line = 'collectible'`), 0);
  assert.equal((await f.post('ed@x.com', '/admin/api/collectible-drafts/approve', { ids: [draft.id] })).status, 403);
  const ok = await (await f.post('ow@x.com', '/admin/api/collectible-drafts/approve', { ids: [draft.id] })).json();
  assert.deepEqual(ok.approved, [{ id: draft.id, itemId: 'pc-001' }]);
  assert.equal(f.count(`SELECT COUNT(*) n FROM items WHERE line = 'collectible'`), 1);
});

test('PATCH: sales changes price and status (and Sold records the sale); the history keeps who and what; a stale edit is a 409', async () => {
  const f = fixture();
  const { item } = await (await f.post('ow@x.com', '/admin/api/collectibles', COIN)).json();
  assert.equal((await f.patch('sales@x.com', '/admin/api/collectibles/pc-001', { grade: 'MS 64' })).status, 403);
  const sold = await f.patch('sales@x.com', '/admin/api/collectibles/pc-001', { status: 'Sold', priceUsd: 750, expectedUpdatedAt: item.updatedAt });
  assert.equal(sold.status, 200);
  const body = await sold.json();
  assert.equal(body.item.status, 'Sold');
  assert.ok(body.sale, 'a sale is recorded');
  assert.equal(f.count(`SELECT COUNT(*) n FROM item_sales WHERE item_id = 'pc-001'`), 1);
  const stale = await f.patch('ow@x.com', '/admin/api/collectibles/pc-001', { grade: 'MS 64', expectedUpdatedAt: item.updatedAt });
  assert.equal(stale.status, 409);
  const ok = await f.patch('ed@x.com', '/admin/api/collectibles/pc-001', { grade: 'MS 64', grader: 'PCGS' });
  assert.equal(ok.status, 200);
  const ev = (await (await f.call('ow@x.com', '/admin/api/collectibles/pc-001')).json()).events.map((e) => e.field);
  assert.ok(['grade', 'grader', 'status', 'price_usd'].every((x) => ev.includes(x)));
});

test('PATCH: the certificate follows the grader; clearing the grader clears the number; taking an existing certificate is refused', async () => {
  const f = fixture();
  await f.post('ow@x.com', '/admin/api/collectibles', COIN);
  await f.post('ow@x.com', '/admin/api/collectibles', { ...COIN, certNumber: '2002' });
  const taken = await f.patch('ow@x.com', '/admin/api/collectibles/pc-002', { certNumber: '1001' });
  assert.equal(taken.status, 409);
  assert.equal((await taken.json()).fields.certNumber, 'taken');
  const off = await (await f.patch('ow@x.com', '/admin/api/collectibles/pc-002', { grader: 'none' })).json();
  assert.deepEqual([off.item.grader, off.item.certNumber], ['none', '']);
  assert.equal((await f.patch('ow@x.com', '/admin/api/collectibles/pc-002', { certNumber: '9' })).status, 400);
  const year = await (await f.patch('ow@x.com', '/admin/api/collectibles/pc-002', { year: 'circa 1932' })).json();
  assert.deepEqual([year.item.year, year.item.yearNum], ['circa 1932', 1932]);
});

test('photo: a JPG is saved under collectibles/<slug>/ and recorded; sales are refused', async () => {
  const f = fixture();
  await f.post('ow@x.com', '/admin/api/collectibles', COIN);
  assert.equal((await f.call('sales@x.com', '/admin/api/photos/collectibles/pc-001', { method: 'PUT', body: JPEG })).status, 403);
  const res = await f.call('ed@x.com', '/admin/api/photos/collectibles/pc-001', { method: 'PUT', body: JPEG });
  assert.equal(res.status, 200);
  const keys = [...f.env.PHOTOS.objects.keys()];
  assert.equal(keys.length, 1);
  assert.match(keys[0], /^collectibles\/coin-balboa-1931-1931-ms-63\/[0-9a-f]+\.jpg$/);
  assert.equal((await res.json()).item.photo.key, keys[0]);
  assert.equal((await f.call('ed@x.com', '/admin/api/photos/collectibles/pt-001', { method: 'PUT', body: JPEG })).status, 404);
});

test('delete: owner only, with the id typed back; a sold piece cannot be deleted', async () => {
  const f = fixture();
  await f.post('ow@x.com', '/admin/api/collectibles', COIN);
  assert.equal((await f.del('ed@x.com', '/admin/api/collectibles/pc-001', { confirm: 'pc-001' })).status, 403);
  assert.equal((await f.del('ow@x.com', '/admin/api/collectibles/pc-001', {})).status, 400);
  assert.equal((await f.del('ow@x.com', '/admin/api/collectibles/pc-001', { confirm: 'pc-001' })).status, 200);
  assert.equal(f.count(`SELECT COUNT(*) n FROM collectible_specs`), 0);
  await f.post('ow@x.com', '/admin/api/collectibles', { ...COIN, certNumber: '77' });
  await f.patch('ow@x.com', '/admin/api/collectibles/pc-002', { status: 'Sold' });
  assert.equal((await f.del('ow@x.com', '/admin/api/collectibles/pc-002', { confirm: 'pc-002' })).status, 409);
});

test('import: the preview (dry=1) writes nothing and reports bad rows and repeated certificates; the real import queues the rest', async () => {
  const f = fixture();
  await f.post('ow@x.com', '/admin/api/collectibles', COIN); // certificate 1001 is already in the catalog
  const rows = [PLAIN, PLAIN, { ...COIN, titleEs: 'Otra' }, { category: 'coin' }, { ...COIN, certNumber: '3003' }, { ...COIN, certNumber: '3003', titleEs: 'Repetida' }];
  const dry = await (await f.post('ed@x.com', '/admin/api/collectible-drafts?dry=1', { source: 'import', batchLabel: 'monedas.xlsx', rows })).json();
  assert.equal(dry.dry, true);
  assert.deepEqual(dry.ok.map((r) => r.index), [1, 2, 5]);
  const why = Object.fromEntries(dry.skipped.map((s) => [s.index, s.code]));
  assert.deepEqual(why, { 3: 'exists', 4: 'invalid', 6: 'duplicate_in_file' });
  assert.equal(f.count(`SELECT COUNT(*) n FROM collectible_drafts`), 0);
  const real = await f.post('ed@x.com', '/admin/api/collectible-drafts', { source: 'import', batchLabel: 'monedas.xlsx', rows });
  assert.equal(real.status, 201);
  assert.equal(f.count(`SELECT COUNT(*) n FROM collectible_drafts WHERE status = 'pending'`), 3);
  const auto = await (await f.post('ow@x.com', '/admin/api/collectible-drafts', { source: 'import', autoApprove: true, rows: [{ ...PLAIN, titleEs: 'Medalla', category: 'medal', year: '1950' }] })).json();
  assert.equal(auto.approved.length, 1);
  const sum = await (await f.call('ow@x.com', '/admin/api/summary')).json();
  assert.equal(sum.collectibleDrafts.pending, 3);
});

test('parseCollectibleBatch: units of one coin are fine, the same certificate twice is not', () => {
  const p = parseCollectibleBatch({ source: 'import', rows: [PLAIN, PLAIN, COIN, COIN] }, 'editor');
  assert.deepEqual(p.rows.map((r) => (r.d ? 'ok' : r.error.code)), ['ok', 'ok', 'ok', 'duplicate_in_file']);
  assert.equal(parseCollectibleBatch({ source: 'import', rows: [PLAIN] }, 'sales').err.status, 403);
});

test('the Resumen jewelry count does not include collectibles', async () => {
  const f = fixture();
  await f.post('ow@x.com', '/admin/api/collectibles', COIN);
  const sum = await (await f.call('ow@x.com', '/admin/api/summary')).json();
  assert.deepEqual([sum.jewelry.available, sum.jewelry.reserved, sum.jewelry.sold], [0, 0, 0]);
});
