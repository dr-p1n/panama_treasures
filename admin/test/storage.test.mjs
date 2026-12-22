// Ubicaciones, the shop code and the watch's metal (migration 0038), on real SQLite behind the real Worker.
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { memoryDb, seedWatches } from './helpers.mjs';

const T0 = 1_700_000_000_000;

function fixture() {
  const db = memoryDb();
  seedWatches(db, T0);
  db.raw.exec(`INSERT INTO admin_users (email, role) VALUES ('sales@x.com','sales'), ('ed@x.com','editor'), ('ow@x.com','owner')`);
  const env = { DEV_ADMIN_EMAIL: 'owner@localhost', DB: db };
  const send = (method) => async (email, path, body) => {
    const res = await worker.fetch(new Request(`http://localhost:8788${path}`, {
      method, headers: { 'X-Dev-Email': email, 'X-Requested-With': 'admin', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined,
    }), env);
    return { status: res.status, body: await res.json() };
  };
  const row = (sql, ...args) => db.raw.prepare(sql).get(...args);
  return { db, row, get: send('GET'), post: send('POST'), patch: send('PATCH'), del: send('DELETE') };
}

const JEWEL = { category: 'ring', titleEs: 'Anillo', priceUsd: 500 };
const COIN = { category: 'coin', titleEs: 'Balboa', priceUsd: 800, issuerCountry: 'PA', year: '1931', material: 'Plata', weightG: '20', internalCode: 'M-7' };

test('the list starts with three places; owner and editor add, rename and delete; sales only reads', async () => {
  const f = fixture();
  const first = await f.get('sales@x.com', '/admin/api/locations');
  assert.deepEqual(first.body.locations.map((l) => l.name), ['Vitrina', 'Bóveda', 'Apartada']);
  assert.equal((await f.post('sales@x.com', '/admin/api/locations', { name: 'Caja' })).status, 403);
  assert.equal((await f.patch('sales@x.com', '/admin/api/locations/1', { name: 'Caja' })).status, 403);
  assert.equal((await f.del('sales@x.com', '/admin/api/locations/1')).status, 403);
  assert.equal((await f.post('ed@x.com', '/admin/api/locations', { name: ' Caja   fuerte ' })).body.locations.at(-1).name, 'Caja fuerte');
  assert.equal((await f.post('ed@x.com', '/admin/api/locations', { name: 'BÓVEDA' })).status, 409);
  assert.equal((await f.post('ed@x.com', '/admin/api/locations', { name: '  ' })).status, 400);
  assert.equal((await f.patch('ow@x.com', '/admin/api/locations/1', { name: 'vitrina' })).status, 200);   // its own name in other capitals
  assert.equal((await f.patch('ow@x.com', '/admin/api/locations/1', { name: 'Apartada' })).status, 409);
  assert.equal((await f.patch('ow@x.com', '/admin/api/locations/99', { name: 'X' })).status, 404);
});

test('a piece of any of the three inventories gets a place; nothing about the site or the edit version moves', async () => {
  const f = fixture();
  const jewel = (await f.post('ow@x.com', '/admin/api/jewelry', JEWEL)).body.item;
  const coin = (await f.post('ow@x.com', '/admin/api/collectibles', COIN)).body.item;
  const lastChange = () => f.row(`SELECT value FROM meta WHERE key = 'last_change_at'`)?.value;
  const before = { at: lastChange(), watch: f.row(`SELECT updated_at FROM items WHERE id = 'pt-001'`).updated_at };
  for (const id of ['pt-001', jewel.id, coin.id]) assert.equal((await f.patch('sales@x.com', `/admin/api/storage/${id}`, { locationId: 2 })).body.locationId, 2);
  assert.equal(lastChange(), before.at);
  assert.equal(f.row(`SELECT updated_at FROM items WHERE id = 'pt-001'`).updated_at, before.watch);
  for (const [path, id] of [['inventory', 'pt-001'], ['jewelry', jewel.id], ['collectibles', coin.id]]) {
    const item = (await f.get('ow@x.com', `/admin/api/${path}`)).body.items.find((i) => i.id === id);
    assert.equal(item.locationId, 2, id);
  }
  assert.deepEqual({ ...f.row(`SELECT field, old_value, new_value, actor FROM item_events WHERE item_id = 'pt-001' AND field = 'location'`) }, { field: 'location', old_value: null, new_value: 'Bóveda', actor: 'sales@x.com' });
  assert.equal((await f.get('ow@x.com', '/admin/api/locations')).body.locations[1].pieces, 3);
  assert.equal((await f.patch('sales@x.com', '/admin/api/storage/pt-001', { locationId: 42 })).status, 404);
  assert.equal((await f.patch('sales@x.com', '/admin/api/storage/pt-999', { locationId: 2 })).status, 404);

  // Deleting a place leaves its pieces without one, and says so in their history.
  await f.del('ow@x.com', '/admin/api/locations/2');
  assert.equal(f.row(`SELECT COUNT(*) AS n FROM items WHERE location_id IS NOT NULL`).n, 0);
  assert.equal(f.row(`SELECT COUNT(*) AS n FROM item_events WHERE field = 'location' AND old_value = 'Bóveda' AND new_value IS NULL`).n, 3);
  assert.equal(f.row(`SELECT COUNT(*) AS n FROM items`).n > 2, true);
});

test('the shop code: owner and editor; a repeated one is saved and reported; a collectible keeps its internal code', async () => {
  const f = fixture();
  const jewel = (await f.post('ow@x.com', '/admin/api/jewelry', JEWEL)).body.item;
  const coin = (await f.post('ow@x.com', '/admin/api/collectibles', COIN)).body.item;
  assert.equal(coin.shopCode, 'M-7');
  assert.equal((await f.patch('sales@x.com', '/admin/api/storage/pt-001', { shopCode: 'A-1' })).status, 403);
  assert.deepEqual((await f.patch('ed@x.com', '/admin/api/storage/pt-001', { shopCode: ' A-1 ' })).body, { id: 'pt-001', locationId: null, shopCode: 'A-1', sharedWith: [] });
  assert.deepEqual((await f.patch('ed@x.com', `/admin/api/storage/${jewel.id}`, { shopCode: 'M-7' })).body.sharedWith, [coin.id]);
  assert.equal((await f.patch('ed@x.com', `/admin/api/storage/${coin.id}`, { shopCode: 'X' })).status, 400);
  assert.equal((await f.patch('ed@x.com', '/admin/api/storage/pt-001', { shopCode: '' })).body.shopCode, '');
  assert.equal((await f.patch('ed@x.com', '/admin/api/storage/pt-001', { price: 1 })).status, 400);
});

test("a watch's metal: saved by Nueva pieza, editing and the approval queue; sales cannot change it", async () => {
  const f = fixture();
  const made = (await f.post('ow@x.com', '/admin/api/inventory', { brand: 'Rolex', model: 'Prueba', priceUsd: 900, material: 'Acero y oro' })).body.item;
  assert.equal(made.material, 'Acero y oro');
  assert.equal((await f.patch('sales@x.com', `/admin/api/inventory/${made.id}`, { material: 'Oro' })).status, 403);
  const edited = (await f.patch('ed@x.com', `/admin/api/inventory/${made.id}`, { material: 'Titanio', expectedUpdatedAt: made.updatedAt })).body.item;
  assert.equal(edited.material, 'Titanio');
  const queued = (await f.post('ed@x.com', '/admin/api/drafts', { source: 'import', rows: [{ brand: 'Omega', model: 'Cola', priceUsd: 700, material: 'Oro 18k' }] })).body;
  const draft = (await f.get('ow@x.com', '/admin/api/drafts')).body.pending.find((d) => d.model === 'Cola');
  assert.equal(draft.material, 'Oro 18k', JSON.stringify(queued));
  await f.post('ow@x.com', '/admin/api/drafts/approve', { ids: [draft.id] });
  assert.equal(f.row(`SELECT material FROM watch_specs WHERE model = 'Cola'`).material, 'Oro 18k');
});
