import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { parseSale, shouldPromote, vipAfterFrom, DEFAULT_VIP_AFTER } from '../src/lib/sales.js';
import { saleBody, saleToast } from '../public/admin/sales-format.js';
import { can } from '../src/lib/roles.js';
import { memoryDb, seedWatches } from './helpers.mjs';

const call = (db, email, path, init = {}) => worker.fetch(
  new Request(`http://localhost:8788${path}`, { ...init, headers: { 'X-Dev-Email': email, 'X-Requested-With': 'admin', ...(init.headers || {}) } }),
  { DEV_ADMIN_EMAIL: 'owner@localhost', DB: db },
);
const send = (db, email, method, path, body) => call(db, email, path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const fixture = () => {
  const db = memoryDb();
  seedWatches(db);
  db.raw.exec(`INSERT INTO admin_users (email, role) VALUES ('sales@x.com','sales'), ('ed@x.com','editor'), ('boss@x.com','owner')`);
  db.raw.exec(`UPDATE items SET status = 'Sold', sold_at = 1700000000000 WHERE id IN ('pt-001', 'pt-002')`);
  return db;
};
const sale = (db, id, body, who = 'sales@x.com') => send(db, who, 'PUT', `/admin/api/sales/${id}`, body);

test('parseSale: the amount is whole dollars; the buyer is none, an existing id or a new name; unknown keys are refused', () => {
  assert.equal(parseSale({}).err.fields.amountUsd, 'invalid');
  assert.equal(parseSale({ amountUsd: -1 }).err.fields.amountUsd, 'invalid');
  assert.equal(parseSale({ amountUsd: 1.5 }).err.fields.amountUsd, 'invalid');
  assert.equal(parseSale({ amountUsd: 10, hax: 1 }).err.fields.hax, 'unknown');
  assert.equal(parseSale({ amountUsd: 10, buyer: { name: 'A' } }).err.fields.buyerName, 'invalid');
  assert.equal(parseSale({ amountUsd: 10, buyer: { name: 'Ana', whatsapp: '123' } }).err.fields.buyerWhatsapp, 'invalid');
  assert.equal(parseSale({ amountUsd: 10, buyer: { id: 0 } }).err.fields.buyer, 'invalid');
  assert.deepEqual(parseSale({ amountUsd: '8500' }), { amountUsd: 8500, buyer: null });
  assert.deepEqual(parseSale({ amountUsd: 0, buyer: { id: 3 } }), { amountUsd: 0, buyer: { id: 3 } });
  assert.deepEqual(parseSale({ amountUsd: 9, buyer: { name: ' Ana  Pérez ', whatsapp: '+507 6000-0000' } }), { amountUsd: 9, buyer: { name: 'Ana Pérez', whatsapp: '50760000000' } });
});

test('the VIP threshold: 2 until the owner sets another number from 1 to 20', () => {
  assert.equal(vipAfterFrom([]), DEFAULT_VIP_AFTER);
  assert.equal(vipAfterFrom([{ key: 'vip_after_purchases', value: '3' }]), 3);
  for (const v of ['0', '21', 'x', '2.5', '']) assert.equal(vipAfterFrom([{ key: 'vip_after_purchases', value: v }]), 2, v);
  assert.equal(shouldPromote({ salesCount: 1, vipClientId: null, after: 2 }), false);
  assert.equal(shouldPromote({ salesCount: 2, vipClientId: null, after: 2 }), true);
  assert.equal(shouldPromote({ salesCount: 5, vipClientId: 9, after: 2 }), false);
});

test('dialog body and toast: no name means no buyer yet; an existing buyer wins; the toast says what happened', () => {
  assert.deepEqual(saleBody({ amount: '1200', buyerId: '', name: '  ', whatsapp: '' }), { amountUsd: 1200, buyer: null });
  assert.deepEqual(saleBody({ amount: '1200', buyerId: '7', name: 'Otro', whatsapp: '1' }), { amountUsd: 1200, buyer: { id: 7 } });
  assert.deepEqual(saleBody({ amount: '1200', buyerId: '', name: 'Ana', whatsapp: ' 5076000 ' }), { amountUsd: 1200, buyer: { name: 'Ana', whatsapp: '5076000' } });
  assert.ok(Number.isNaN(saleBody({ amount: '', buyerId: '', name: '', whatsapp: '' }).amountUsd));
  assert.match(saleToast({ sale: { buyerId: null }, vip: { promoted: false } }), /Falta anotar/);
  assert.match(saleToast({ sale: { buyerId: 1 }, vip: { promoted: true } }), /lista VIP/);
});

test('roles: the owner and sales record sales; editors do not (buyers are personal data)', () => {
  assert.equal(can('owner', 'PUT', '/admin/api/sales/pt-001'), true);
  assert.equal(can('sales', 'PUT', '/admin/api/sales/pt-001'), true);
  assert.equal(can('sales', 'GET', '/admin/api/sales/buyers'), true);
  assert.equal(can('editor', 'GET', '/admin/api/sales/buyers'), false);
});

test('a piece that is not Sold takes no sale; an unknown piece is 404; an editor is 403', async () => {
  const db = fixture();
  assert.equal((await sale(db, 'pt-004', { amountUsd: 100 })).status, 409);
  assert.equal((await sale(db, 'pt-999', { amountUsd: 100 })).status, 404);
  assert.equal((await sale(db, 'pt-001', { amountUsd: 100 }, 'ed@x.com')).status, 403);
});

test('a sale with no buyer is saved ("falta comprador"), can be changed, and the amount is what was charged, not the list price', async () => {
  const db = fixture();
  const r = await sale(db, 'pt-001', { amountUsd: 8500 });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.sale.amountUsd, 8500);
  assert.equal(j.sale.buyerId, null);
  assert.equal(db.raw.prepare(`SELECT price_usd FROM items WHERE id = 'pt-001'`).get().price_usd, 9000); // the list price is untouched
  await sale(db, 'pt-001', { amountUsd: 8400 });
  assert.equal(db.raw.prepare(`SELECT COUNT(*) AS n, MAX(amount_usd) AS a FROM sales`).get().n, 1);
  assert.equal((await (await call(db, 'sales@x.com', '/admin/api/sales/pt-001')).json()).sale.amountUsd, 8400);
});

test('the same WhatsApp is the same buyer; the second purchase moves them into the VIP list, once, with their purchases and the "permiso por confirmar" note', async () => {
  const db = fixture();
  const a = await (await sale(db, 'pt-001', { amountUsd: 8500, buyer: { name: 'Ana Pérez', whatsapp: '507 6000-0000' } })).json();
  assert.equal(a.vip.promoted, false);
  assert.equal(db.raw.prepare(`SELECT COUNT(*) AS n FROM vip_clients`).get().n, 0);
  const b = await (await sale(db, 'pt-002', { amountUsd: 3000, buyer: { name: 'Ana P.', whatsapp: '+50760000000' } })).json();
  assert.equal(b.vip.promoted, true);
  assert.equal(db.raw.prepare(`SELECT COUNT(*) AS n FROM buyers`).get().n, 1);
  const vip = db.raw.prepare(`SELECT * FROM vip_clients`).all();
  assert.equal(vip.length, 1);
  assert.equal(vip[0].name, 'Ana Pérez');
  assert.equal(vip[0].whatsapp, '50760000000');
  assert.equal(vip[0].interests, 'watch');
  assert.equal(vip[0].consent_on, null);
  assert.match(vip[0].consent_note, /permiso/);
  assert.equal(db.raw.prepare(`SELECT COUNT(*) AS n FROM vip_purchases WHERE client_id = ?`).get(vip[0].id).n, 2);
  // saving the same sale again adds nothing
  await sale(db, 'pt-002', { amountUsd: 3100, buyer: { id: b.sale.buyerId } });
  assert.equal(db.raw.prepare(`SELECT COUNT(*) AS n FROM vip_clients`).get().n, 1);
  assert.equal(db.raw.prepare(`SELECT COUNT(*) AS n FROM vip_purchases`).get().n, 2);
});

test('an existing VIP client with the same WhatsApp is reused, never duplicated', async () => {
  const db = fixture();
  db.raw.prepare(`INSERT INTO vip_clients (name, whatsapp, created_by, created_at, updated_by, updated_at) VALUES ('Ana Pérez', '50760000000', 'x', 1, 'x', 1)`).run();
  await sale(db, 'pt-001', { amountUsd: 10, buyer: { name: 'Ana', whatsapp: '50760000000' } });
  const r = await (await sale(db, 'pt-002', { amountUsd: 10, buyer: { name: 'Ana', whatsapp: '50760000000' } })).json();
  assert.equal(r.vip.promoted, true);
  assert.equal(db.raw.prepare(`SELECT COUNT(*) AS n FROM vip_clients`).get().n, 1);
  assert.equal(db.raw.prepare(`SELECT COUNT(*) AS n FROM vip_purchases`).get().n, 2);
});

test('the owner can change how many purchases make a VIP (Lealtad → Reglas), and the buyers list shows the count', async () => {
  const db = fixture();
  const put = await send(db, 'boss@x.com', 'PUT', '/admin/api/loyalty/settings', { vipAfterPurchases: 3 });
  assert.equal(put.status, 200);
  assert.equal((await put.json()).settings.vipAfterPurchases, 3);
  assert.equal((await send(db, 'boss@x.com', 'PUT', '/admin/api/loyalty/settings', { vipAfterPurchases: 0 })).status, 400);
  await sale(db, 'pt-001', { amountUsd: 10, buyer: { name: 'Ana', whatsapp: '50760000000' } });
  const r = await (await sale(db, 'pt-002', { amountUsd: 10, buyer: { name: 'Ana', whatsapp: '50760000000' } })).json();
  assert.equal(r.vip.promoted, false); // 2 purchases, the owner asked for 3
  const list = await (await call(db, 'sales@x.com', '/admin/api/sales/buyers')).json();
  assert.deepEqual(list.buyers.map((b) => [b.name, b.sales, b.vip]), [['Ana', 2, false]]);
});

test('taking a piece back out of Vendido removes its sale and its VIP purchase line, but the VIP client stays', async () => {
  const db = fixture();
  await sale(db, 'pt-001', { amountUsd: 10, buyer: { name: 'Ana', whatsapp: '50760000000' } });
  await sale(db, 'pt-002', { amountUsd: 10, buyer: { name: 'Ana', whatsapp: '50760000000' } });
  const item = (await (await call(db, 'sales@x.com', '/admin/api/inventory/pt-002')).json()).item;
  const r = await send(db, 'sales@x.com', 'PATCH', '/admin/api/inventory/pt-002', { status: 'Available', expectedUpdatedAt: item.updatedAt });
  assert.equal(r.status, 200);
  assert.equal(db.raw.prepare(`SELECT COUNT(*) AS n FROM sales`).get().n, 1);
  assert.equal(db.raw.prepare(`SELECT COUNT(*) AS n FROM vip_purchases`).get().n, 1);
  assert.equal(db.raw.prepare(`SELECT COUNT(*) AS n FROM vip_clients`).get().n, 1);
});
