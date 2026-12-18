// "Eliminar pieza": an owner deletes a piece that was made in the panel and never reached the site. Nothing else can be deleted.
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { allowedRoles } from '../src/lib/roles.js';
import { memoryDb, seedWatches } from './helpers.mjs';

const T0 = 1_700_000_000_000;
const NEW = { brand: 'PRUEBA', model: 'Prueba uno', reference: 'TEST-001', priceUsd: 1200, movement: 'Automatic', caseSizeMm: '40', hasBox: true, hasPapers: false };

function fixture({ published } = {}) {
  const db = memoryDb();
  seedWatches(db, T0);
  // The seeded pieces carry a 'created' event by 'seed', like production's 70.
  db.raw.exec(`INSERT INTO item_events (item_id, field, old_value, new_value, actor, at) SELECT id, 'created', NULL, slug, 'seed', ${T0} FROM items`);
  db.raw.exec(`INSERT INTO admin_users (email, role) VALUES ('sales@x.com','sales'), ('ed@x.com','editor'), ('ow@x.com','owner')`);
  if (published) db.raw.prepare(`INSERT INTO meta (key, value) VALUES ('published_state', ?), ('last_published_at', ?)`).run(JSON.stringify(published), String(T0));
  const deleted = [];
  const env = { DEV_ADMIN_EMAIL: 'owner@localhost', DB: db, PHOTOS: { put: async () => {}, delete: async (k) => { deleted.push(k); } } };
  const call = (email, path, init = {}) => worker.fetch(
    new Request(`http://localhost:8788${path}`, { ...init, headers: { 'X-Dev-Email': email, 'X-Requested-With': 'admin', ...(init.headers || {}) } }), env);
  const create = (body = NEW) => call('ow@x.com', '/admin/api/inventory', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const del = (email, id, body = { confirm: id }) => call(email, `/admin/api/inventory/${id}`, { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const count = (sql, ...a) => db.raw.prepare(sql).get(...a).n;
  return { db, env, call, create, del, count, deleted };
}

test('only an owner may call DELETE on an inventory piece; the other methods keep their roles', () => {
  assert.deepEqual(allowedRoles('DELETE', '/admin/api/inventory/pt-007'), ['owner']);
  assert.deepEqual(allowedRoles('PATCH', '/admin/api/inventory/pt-007'), ['owner', 'editor', 'sales']);
  assert.deepEqual(allowedRoles('GET', '/admin/api/inventory'), ['owner', 'editor', 'sales']);
});

test('an editor and sales get 403, and the piece stays', async () => {
  const { create, del, count } = fixture();
  const { item } = await (await create()).json();
  for (const who of ['ed@x.com', 'sales@x.com']) assert.equal((await del(who, item.id)).status, 403);
  assert.equal(count(`SELECT COUNT(*) AS n FROM items WHERE id = ?`, item.id), 1);
});

test('the owner deletes a piece made in the panel: item, specs and photo row go; a "deleted" event and the id floor stay', async () => {
  const { db, create, del, count } = fixture();
  const { item } = await (await create()).json();
  assert.equal(item.id, 'pt-007');
  db.raw.prepare(`INSERT INTO item_photos (item_id, key, ext, bytes, uploaded_at, uploaded_by) VALUES (?, 'watches/x/abc.jpg', 'jpg', 10, ?, 'ow@x.com')`).run(item.id, T0);
  const res = await del('ow@x.com', item.id);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { deleted: 'pt-007' });
  assert.equal(count(`SELECT COUNT(*) AS n FROM items WHERE id = ?`, item.id), 0);
  assert.equal(count(`SELECT COUNT(*) AS n FROM watch_specs WHERE item_id = ?`, item.id), 0);
  assert.equal(count(`SELECT COUNT(*) AS n FROM item_photos WHERE item_id = ?`, item.id), 0);
  const ev = db.raw.prepare(`SELECT field, old_value, actor FROM item_events WHERE item_id = ? AND field = 'deleted'`).get(item.id);
  assert.equal(ev.old_value, 'prueba-prueba-uno-test-001');
  assert.equal(ev.actor, 'ow@x.com');
  assert.equal(db.raw.prepare(`SELECT value FROM meta WHERE key = 'item_seq_floor'`).get().value, '7');
});

test('its photo is removed from the media bucket', async () => {
  const { db, create, del, deleted } = fixture();
  const { item } = await (await create()).json();
  db.raw.prepare(`INSERT INTO item_photos (item_id, key, ext, bytes, uploaded_at, uploaded_by) VALUES (?, 'watches/x/abc.jpg', 'jpg', 10, ?, 'ow@x.com')`).run(item.id, T0);
  assert.equal((await del('ow@x.com', item.id)).status, 200);
  assert.deepEqual(deleted, ['watches/x/abc.jpg']);
});

test('both photos, front and back, are removed from the media bucket and from the database', async () => {
  const { db, create, del, deleted, count } = fixture();
  const { item } = await (await create()).json();
  db.raw.prepare(`INSERT INTO item_photos (item_id, key, ext, bytes, uploaded_at, uploaded_by) VALUES (?, 'watches/x/abc.jpg', 'jpg', 10, ?, 'ow@x.com')`).run(item.id, T0);
  db.raw.prepare(`INSERT INTO item_photos_back (item_id, key, ext, bytes, uploaded_at, uploaded_by) VALUES (?, 'watches/x/back-abc.jpg', 'jpg', 10, ?, 'ow@x.com')`).run(item.id, T0);
  assert.equal((await del('ow@x.com', item.id)).status, 200);
  assert.deepEqual(deleted.sort(), ['watches/x/abc.jpg', 'watches/x/back-abc.jpg']);
  assert.equal(count(`SELECT COUNT(*) AS n FROM item_photos_back WHERE item_id = ?`, item.id), 0);
});

test('an id is never handed out twice: after deleting the highest piece the next one is numbered above it', async () => {
  const { create, del } = fixture();
  const a = (await (await create()).json()).item;
  assert.equal(a.id, 'pt-007');
  assert.equal((await del('ow@x.com', a.id)).status, 200);
  const b = (await (await create({ ...NEW, reference: 'TEST-002' })).json()).item;
  assert.equal(b.id, 'pt-008');
});

test('the body must repeat the id', async () => {
  const { create, del, count } = fixture();
  const { item } = await (await create()).json();
  assert.equal((await del('ow@x.com', item.id, {})).status, 400);
  assert.equal((await del('ow@x.com', item.id, { confirm: 'pt-001' })).status, 400);
  assert.equal(count(`SELECT COUNT(*) AS n FROM items WHERE id = ?`, item.id), 1);
});

test('a piece of the original catalog (seed) cannot be deleted, even if Available and unpublished', async () => {
  const { del, count } = fixture();
  const res = await del('ow@x.com', 'pt-001');
  assert.equal(res.status, 409);
  assert.equal((await res.json()).error, 'delete_original');
  assert.equal(count(`SELECT COUNT(*) AS n FROM items WHERE id = 'pt-001'`), 1);
});

test('a Sold or Reserved piece cannot be deleted', async () => {
  const { create, del, call, count } = fixture();
  const { item } = await (await create()).json();
  for (const status of ['Reserved', 'Sold']) {
    const cur = await (await call('ow@x.com', `/admin/api/inventory/${item.id}`)).json();
    const r = await call('ow@x.com', `/admin/api/inventory/${item.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status, expectedUpdatedAt: cur.item.updatedAt }) });
    assert.equal(r.status, 200);
    const res = await del('ow@x.com', item.id);
    assert.equal(res.status, 409);
    assert.equal((await res.json()).error, 'delete_not_available');
  }
  assert.equal(count(`SELECT COUNT(*) AS n FROM items WHERE id = ?`, item.id), 1);
});

test('a piece on the published snapshot cannot be deleted; one absent from it can', async () => {
  const f = fixture({ published: { 'prueba-prueba-uno-test-001': { s: 'Available', p: 1200, b: true, a: false } } });
  const { item } = await (await f.create()).json();
  const res = await f.del('ow@x.com', item.id);
  assert.equal(res.status, 409);
  assert.equal((await res.json()).error, 'delete_published');

  const g = fixture({ published: {} });
  const other = (await (await g.create()).json()).item;
  assert.equal((await g.del('ow@x.com', other.id)).status, 200);
});

test('a piece listed in a campaign cannot be deleted', async () => {
  const { db, create, del, count } = fixture();
  const { item } = await (await create()).json();
  db.raw.exec(`INSERT INTO campaigns (id, slug, status, created_at, updated_at, updated_by) VALUES ('cmp-001', 'bf', 'draft', ${T0}, ${T0}, 'ow@x.com')`);
  db.raw.prepare(`INSERT INTO campaign_items (campaign_id, item_id, position) VALUES ('cmp-001', ?, 1)`).run(item.id);
  const res = await del('ow@x.com', item.id);
  assert.equal(res.status, 409);
  assert.equal((await res.json()).error, 'delete_in_campaign');
  assert.equal(count(`SELECT COUNT(*) AS n FROM items WHERE id = ?`, item.id), 1);
});

test('an unknown id is 404, and deleting twice is 404 the second time', async () => {
  const { create, del } = fixture();
  assert.equal((await del('ow@x.com', 'pt-999')).status, 404);
  const { item } = await (await create()).json();
  assert.equal((await del('ow@x.com', item.id)).status, 200);
  assert.equal((await del('ow@x.com', item.id)).status, 404);
});

test('the SQL guard alone refuses a stale read (the piece changed since the caller read it)', async () => {
  const { db, create } = fixture();
  const { item } = await (await create()).json();
  const { deleteWatch } = await import('../src/lib/admin-db.js');
  const ok = await deleteWatch(db, { id: item.id, seenUpdatedAt: item.updatedAt - 1, now: T0 + 5, actor: 'ow@x.com' });
  assert.equal(ok, false);
  assert.equal(db.raw.prepare(`SELECT COUNT(*) AS n FROM items WHERE id = ?`).get(item.id).n, 1);
  assert.equal(db.raw.prepare(`SELECT COUNT(*) AS n FROM item_events WHERE item_id = ? AND field = 'deleted'`).get(item.id).n, 0);
  assert.equal(db.raw.prepare(`SELECT COUNT(*) AS n FROM meta WHERE key = 'item_seq_floor'`).get().n, 0);
});
