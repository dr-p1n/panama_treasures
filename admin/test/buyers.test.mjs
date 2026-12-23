// Compradores sobre las ventas de main (item_sales): who bought a piece, the step into the VIP list, and who may see or set the buyer.
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { parseBuyer, shouldPromote, vipAfterFrom, DEFAULT_VIP_AFTER } from '../src/lib/buyers.js';
import { parseSalePatch } from '../src/lib/campaign-sales.js';
import { buyerBody, buyerToast } from '../public/admin/buyer-format.js';
import { can } from '../src/lib/roles.js';
import { memoryDb, seedWatches } from './helpers.mjs';

const call = (db, email, path, init = {}) => worker.fetch(
  new Request(`http://localhost:8788${path}`, { ...init, headers: { 'X-Dev-Email': email, 'X-Requested-With': 'admin', ...(init.headers || {}) } }),
  { DEV_ADMIN_EMAIL: 'owner@localhost', DB: db },
);
const send = (db, email, method, path, body) => call(db, email, path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const OWNER = 'boss@x.com'; const SALES = 'sales@x.com'; const EDITOR = 'ed@x.com';
const fixture = () => {
  const db = memoryDb();
  seedWatches(db);
  db.raw.exec(`INSERT INTO admin_users (email, role) VALUES ('${SALES}','sales'), ('${EDITOR}','editor'), ('${OWNER}','owner')`);
  return db;
};
/** Mark a piece Sold through the real route; returns the sale the server recorded. */
const sell = async (db, id, who = SALES) => {
  const item = (await (await call(db, who, `/admin/api/inventory/${id}`)).json()).item;
  const r = await send(db, who, 'PATCH', `/admin/api/inventory/${id}`, { status: 'Sold', expectedUpdatedAt: item.updatedAt });
  assert.equal(r.status, 200);
  return (await r.json()).sale;
};
const buy = (db, sale, buyer, who = SALES, extra = {}) => send(db, who, 'PATCH', `/admin/api/sales/${sale.id}`, { buyer, ...extra });
const ANA = { name: 'Ana Pérez', whatsapp: '507 6000-0000' };
const count = (db, sql) => db.raw.prepare(sql).get().n;

test('parseBuyer: none, an existing id or a new name; a short name or a bad WhatsApp is refused', () => {
  assert.deepEqual(parseBuyer(null), { buyer: null });
  assert.equal(parseBuyer({ name: 'A' }).fields.buyerName, 'invalid');
  assert.equal(parseBuyer({ name: 'Ana', whatsapp: '123' }).fields.buyerWhatsapp, 'invalid');
  assert.equal(parseBuyer({ id: 0 }).fields.buyer, 'invalid');
  assert.equal(parseBuyer('x').fields.buyer, 'invalid');
  assert.deepEqual(parseBuyer({ id: 3 }), { buyer: { id: 3 } });
  assert.deepEqual(parseBuyer({ name: ' Ana  Pérez ', whatsapp: '+507 6000-0000' }), { buyer: { name: 'Ana Pérez', whatsapp: '50760000000' } });
  assert.equal(parseSalePatch({ buyer: { id: 3 } }).d.buyer.id, 3); // the sale patch takes a buyer on its own
  assert.equal(parseSalePatch({ buyer: { name: 'A' } }).err.fields.buyerName, 'invalid');
});

test('the VIP threshold: 2 until the owner sets another number from 1 to 20', () => {
  assert.equal(vipAfterFrom([]), DEFAULT_VIP_AFTER);
  assert.equal(vipAfterFrom([{ key: 'vip_after_purchases', value: '3' }]), 3);
  for (const v of ['0', '21', 'x', '2.5', '']) assert.equal(vipAfterFrom([{ key: 'vip_after_purchases', value: v }]), 2, v);
  assert.equal(shouldPromote({ salesCount: 1, vipClientId: null, after: 2 }), false);
  assert.equal(shouldPromote({ salesCount: 2, vipClientId: null, after: 2 }), true);
  assert.equal(shouldPromote({ salesCount: 5, vipClientId: 9, after: 2 }), false);
});

test('the prompt body and toast: no name means no buyer yet; an existing buyer wins; clearing is sent only when there was one', () => {
  assert.equal(buyerBody({ buyerId: '', name: '  ', whatsapp: '', hadBuyer: false }), undefined);
  assert.equal(buyerBody({ buyerId: '', name: '', whatsapp: '', hadBuyer: true }), null);
  assert.deepEqual(buyerBody({ buyerId: '7', name: 'Otro', whatsapp: '1' }), { id: 7 });
  assert.deepEqual(buyerBody({ buyerId: '', name: 'Ana', whatsapp: ' 5076000 ' }), { name: 'Ana', whatsapp: '5076000' });
  assert.match(buyerToast({ sale: { buyerId: null }, vip: { promoted: false } }), /Falta anotar/);
  assert.match(buyerToast({ sale: { buyerId: 1 }, vip: { promoted: true } }), /lista de Hunters/);
});

test('roles: the owner and sales read and set buyers; an editor does not (buyers are personal data)', async () => {
  assert.equal(can('owner', 'GET', '/admin/api/sales/buyers'), true);
  assert.equal(can('sales', 'GET', '/admin/api/sales/buyers'), true);
  assert.equal(can('editor', 'GET', '/admin/api/sales/buyers'), false);
  assert.equal(can('sales', 'PATCH', '/admin/api/sales/12'), true); // the price prompt itself stays open to whoever marks a piece Sold
  const db = fixture();
  await sell(db, 'pt-001', OWNER);
  assert.equal((await call(db, EDITOR, '/admin/api/sales/buyers')).status, 403);
  const sale = (await (await call(db, OWNER, '/admin/api/sales/item/pt-001')).json()).sale;
  assert.equal((await buy(db, sale, ANA, EDITOR)).status, 403); // an editor sets a price, never a buyer
  assert.equal(count(db, 'SELECT COUNT(*) AS n FROM buyers'), 0);
});

test('a sale starts with no buyer ("falta comprador"); the buyer is filled in later without touching the price, and a confirmed sale stays open to it', async () => {
  const db = fixture();
  const sale = await sell(db, 'pt-001');
  assert.equal(sale.buyerId, null);
  const ok = await send(db, SALES, 'PATCH', `/admin/api/sales/${sale.id}`, { priceUsd: 8500, confirmed: true, expectedUpdatedAt: sale.updatedAt });
  const confirmed = (await ok.json()).sale;
  // sales may not change a confirmed price...
  assert.equal((await send(db, SALES, 'PATCH', `/admin/api/sales/${sale.id}`, { priceUsd: 1 })).status, 403);
  // ...but may still record who bought
  const r = await buy(db, confirmed, ANA, SALES, { expectedUpdatedAt: confirmed.updatedAt });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.deepEqual(j.changed, ['buyer']);
  assert.ok(j.sale.buyerId > 0);
  assert.equal(j.sale.priceUsd, 8500);
  assert.equal(j.vip.promoted, false);
  assert.equal(count(db, `SELECT COUNT(*) AS n FROM item_sales WHERE buyer_id IS NOT NULL`), 1);
  assert.equal((await send(db, SALES, 'PATCH', `/admin/api/sales/${sale.id}`, { buyer: { id: j.sale.buyerId } })).status, 200); // same buyer: nothing changes
});

test('the same WhatsApp is the same buyer; the second purchase moves them into the VIP list once, with their purchases and the "permiso por confirmar" note', async () => {
  const db = fixture();
  const a = await sell(db, 'pt-001'); const b = await sell(db, 'pt-002');
  const first = await (await buy(db, a, ANA)).json();
  assert.equal(first.vip.promoted, false);
  assert.equal(count(db, 'SELECT COUNT(*) AS n FROM vip_clients'), 0);
  const second = await (await buy(db, b, { name: 'Ana P.', whatsapp: '+50760000000' })).json();
  assert.equal(second.vip.promoted, true);
  assert.equal(count(db, 'SELECT COUNT(*) AS n FROM buyers'), 1);
  const vip = db.raw.prepare('SELECT * FROM vip_clients').all();
  assert.equal(vip.length, 1);
  assert.deepEqual([vip[0].name, vip[0].whatsapp, vip[0].interests, vip[0].consent_on], ['Ana Pérez', '50760000000', 'watch', null]);
  assert.match(vip[0].consent_note, /permiso/);
  assert.equal(count(db, `SELECT COUNT(*) AS n FROM vip_purchases WHERE client_id = ${vip[0].id}`), 2);
  // saving the same buyer again adds nothing
  await buy(db, second.sale, { id: second.sale.buyerId });
  assert.equal(count(db, 'SELECT COUNT(*) AS n FROM vip_clients'), 1);
  assert.equal(count(db, 'SELECT COUNT(*) AS n FROM vip_purchases'), 2);
});

test('an existing VIP client with the same WhatsApp is reused, never duplicated', async () => {
  const db = fixture();
  db.raw.prepare(`INSERT INTO vip_clients (name, whatsapp, created_by, created_at, updated_by, updated_at) VALUES ('Ana Pérez', '50760000000', 'x', 1, 'x', 1)`).run();
  await buy(db, await sell(db, 'pt-001'), ANA);
  const r = await (await buy(db, await sell(db, 'pt-002'), ANA)).json();
  assert.equal(r.vip.promoted, true);
  assert.equal(count(db, 'SELECT COUNT(*) AS n FROM vip_clients'), 1);
  assert.equal(count(db, 'SELECT COUNT(*) AS n FROM vip_purchases'), 2);
});

test('the owner changes how many purchases make a VIP (Lealtad → Ajustes), and the buyers list shows the count', async () => {
  const db = fixture();
  const put = await send(db, OWNER, 'PUT', '/admin/api/loyalty/settings', { vipAfterPurchases: 3 });
  assert.equal(put.status, 200);
  assert.equal((await put.json()).settings.vipAfterPurchases, 3);
  assert.equal((await send(db, OWNER, 'PUT', '/admin/api/loyalty/settings', { vipAfterPurchases: 0 })).status, 400);
  await buy(db, await sell(db, 'pt-001'), ANA);
  const r = await (await buy(db, await sell(db, 'pt-002'), ANA)).json();
  assert.equal(r.vip.promoted, false); // 2 purchases, the owner asked for 3
  const list = await (await call(db, SALES, '/admin/api/sales/buyers')).json();
  assert.deepEqual(list.buyers.map((x) => [x.name, x.sales, x.vip]), [['Ana Pérez', 2, false]]);
});

test('changing the buyer of a sale takes its purchase line off the old VIP client; an unknown buyer is 404; the log never holds a name or a phone', async () => {
  const db = fixture();
  const logs = []; const orig = console.log; console.log = (m) => logs.push(String(m));
  try {
    const a = await sell(db, 'pt-001'); const b = await sell(db, 'pt-002');
    await buy(db, a, ANA);
    const r = await (await buy(db, b, ANA)).json(); // VIP now, two purchase lines
    assert.equal(count(db, 'SELECT COUNT(*) AS n FROM vip_purchases'), 2);
    const bob = await (await buy(db, r.sale, { name: 'Beto Ruiz', whatsapp: '50761111111' })).json();
    assert.equal(count(db, 'SELECT COUNT(*) AS n FROM vip_purchases'), 1); // pt-002's line left Ana
    assert.equal(bob.vip.promoted, false);
    assert.equal((await buy(db, bob.sale, { id: 999 })).status, 404);
  } finally { console.log = orig; }
  assert.ok(!logs.join('\n').match(/Ana|Beto|5076/), 'no personal data in the log');
});

test('taking a piece back out of Vendido voids its sale and removes its VIP purchase line, but the VIP client stays', async () => {
  const db = fixture();
  await buy(db, await sell(db, 'pt-001'), ANA);
  await buy(db, await sell(db, 'pt-002'), ANA);
  assert.equal(count(db, 'SELECT COUNT(*) AS n FROM vip_purchases'), 2);
  const item = (await (await call(db, SALES, '/admin/api/inventory/pt-002')).json()).item;
  const r = await send(db, SALES, 'PATCH', '/admin/api/inventory/pt-002', { status: 'Available', expectedUpdatedAt: item.updatedAt });
  assert.equal(r.status, 200);
  assert.equal(count(db, 'SELECT COUNT(*) AS n FROM item_sales WHERE voided_at IS NULL'), 1);
  assert.equal(count(db, 'SELECT COUNT(*) AS n FROM vip_purchases'), 1);
  assert.equal(count(db, 'SELECT COUNT(*) AS n FROM vip_clients'), 1);
  const list = await (await call(db, SALES, '/admin/api/sales/buyers')).json();
  assert.equal(list.buyers[0].sales, 1); // a voided sale does not count
});

test('a coin bought counts as an interest in coleccionables (not joyas) and the VIP purchase carries its title, not its number', async () => {
  const db = fixture();
  const coin = { category: 'coin', titleEs: 'Balboa 1931', priceUsd: 800, issuerCountry: 'PA', year: '1931', material: 'Plata', weightG: '20,0', fineness: 900, grader: 'none' };
  const { item } = await (await send(db, OWNER, 'POST', '/admin/api/collectibles', coin)).json();
  const sold = await send(db, OWNER, 'PATCH', `/admin/api/collectibles/${item.id}`, { status: 'Sold', expectedUpdatedAt: item.updatedAt });
  assert.equal(sold.status, 200);
  await buy(db, (await sold.json()).sale, ANA);
  await buy(db, await sell(db, 'pt-001'), ANA);
  const vip = db.raw.prepare('SELECT * FROM vip_clients').get();
  assert.equal(vip.interests, 'watch,collectible');
  const bought = db.raw.prepare('SELECT description FROM vip_purchases ORDER BY id').all().map((r) => r.description);
  assert.ok(bought.includes('Balboa 1931'), bought.join(' | '));
});
