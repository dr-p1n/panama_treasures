// Ventas → reporte semanal sobre las ventas de main (item_sales) y el gasto por campaña (campaign_spend).
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { buildSalesReport, deskSales, parseSalesWeeks, ratio } from '../src/lib/sales-reports.js';
import { weekList, weekStartMs } from '../src/lib/loyalty-reports.js';
import { countUsd, roasText, usd, usdOrDash, weekLabel } from '../public/admin/sales-report-format.js';
import { can } from '../src/lib/roles.js';
import { memoryDb, seedWatches } from './helpers.mjs';

const NOW = Date.parse('2026-12-10T15:00:00Z'); // a Thursday; its Panama week starts Monday 2026-12-07
const D = 86_400_000;

test('ratios are null without a denominator, never 0 or Infinity', () => {
  assert.equal(ratio(100, 0), null);
  assert.equal(ratio(100, 40), 2.5);
  assert.equal(ratio(10, 3), 3.33);
  assert.equal(parseSalesWeeks('4'), 4);
  assert.equal(parseSalesWeeks('7'), 12);
});

test('buildSalesReport: weeks, kinds, lingotes, new buyers, ad spend per channel, and the three ratios (totals are sums, not averages)', () => {
  const [w0, w1] = weekList(NOW, 4);
  const r = buildSalesReport(NOW, 4, {
    sold: [
      { w: w0, sold_kind: 'watch', usd: 8500, n: 1, estimated: 0, noBuyer: 0 },
      { w: w0, sold_kind: 'jewelry', usd: 900, n: 2, estimated: 1, noBuyer: 1 },
      { w: w0, sold_kind: 'gem', usd: 100, n: 1, estimated: 0, noBuyer: 0 }, // gems count with the jewelry
      { w: w1, sold_kind: 'watch', usd: 3000, n: 1, estimated: 0, noBuyer: 0 },
    ],
    lingotes: [{ w: w0, cents: 25_000, n: 1 }],
    newBuyers: [{ w: w0, n: 2 }, { w: w1, n: 1 }],
    ad: [{ w: w0, channel: 'meta', usd: 300 }, { w: w0, channel: 'google', usd: 100.5 }, { w: w1, channel: 'meta', usd: 200 }],
  });
  const a = r.weeks[0];
  assert.deepEqual(a.watches, { n: 1, usd: 8500 });
  assert.deepEqual(a.jewelry, { n: 3, usd: 1000 });
  assert.deepEqual(a.lingotes, { n: 1, usd: 250 });
  assert.equal(a.pieces, 4);
  assert.equal(a.merchUsd, 9500);
  assert.equal(a.totalUsd, 9750); // merchandise + lingotes
  assert.equal(a.adUsd, 400.5);
  assert.equal(a.costPerSale, 100.13); // 400.5 / 4 pieces
  assert.equal(a.costPerNewBuyer, 200.25); // 400.5 / 2 new buyers
  assert.equal(a.roas, 24.34); // 9750 / 400.5
  assert.equal(a.estimated, 1);
  assert.equal(a.noBuyer, 1);
  const empty = r.weeks[3];
  assert.equal(empty.roas, null);
  assert.equal(empty.costPerSale, null);
  assert.equal(empty.hasAd, false);
  const noSpend = buildSalesReport(NOW, 4, { sold: [{ w: w0, sold_kind: 'watch', usd: 100, n: 1, estimated: 0, noBuyer: 0 }], newBuyers: [{ w: w0, n: 1 }] });
  assert.equal(noSpend.weeks[0].costPerSale, null); // sales but no spend: "—", never $0
  assert.equal(noSpend.weeks[0].costPerNewBuyer, null);
  assert.deepEqual(r.channels, ['meta', 'google']); // the channels in the order the campaign forms use
  const t = r.totals;
  assert.equal(t.pieces, 5);
  assert.equal(t.totalUsd, 12750);
  assert.equal(t.adUsd, 600.5);
  assert.equal(t.ad.meta, 500);
  assert.equal(t.newBuyers, 3);
});

test('deskSales: the last 4 weeks come from the report; "so far" has its own ROAS; no spend = no ROAS', () => {
  const r4 = buildSalesReport(NOW, 4, { sold: [{ w: weekList(NOW, 4)[0], sold_kind: 'watch', usd: 1000, n: 1, estimated: 0, noBuyer: 0 }], lingotes: [], newBuyers: [], ad: [] });
  const d = deskSales(r4, { merchUsd: 5000, pieces: 3, lingotesUsd: 0, adUsd: 1000 });
  assert.equal(d.last4.merchUsd, 1000);
  assert.equal(d.last4.roas, null);
  assert.deepEqual(d.all, { merchUsd: 5000, pieces: 3, totalUsd: 5000, adUsd: 1000, roas: 5 });
});

test('the screen writes numbers the way the owner reads them: whole or cents, "—" for nothing, ROAS with ×', () => {
  assert.equal(usd(1250), '$1,250');
  assert.equal(usd(45.5), '$45.5');
  assert.equal(usdOrDash(0), '—');
  assert.equal(countUsd({ n: 2, usd: 12500 }), '2 · $12,500');
  assert.equal(countUsd({ n: 0, usd: 0 }), '—');
  assert.equal(roasText(null), '—');
  assert.equal(roasText(3.2), '3.2×');
  assert.equal(weekLabel('2026-12-07'), '7–13 dic');
  assert.equal(weekLabel('2026-11-30'), '30 nov–6 dic');
});

test('roles: the report is owner only (money numbers)', () => {
  assert.equal(can('owner', 'GET', '/admin/api/sales-report'), true);
  for (const role of ['sales', 'editor']) assert.equal(can(role, 'GET', '/admin/api/sales-report'), false, role);
});

// ── API ──
const call = (db, email, path, init = {}) => worker.fetch(
  new Request(`http://localhost:8788${path}`, { ...init, headers: { 'X-Dev-Email': email, 'X-Requested-With': 'admin', ...(init.headers || {}) } }),
  { DEV_ADMIN_EMAIL: 'owner@localhost', DB: db },
);
const send = (db, email, method, path, body) => call(db, email, path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const monday = () => weekList(Date.now(), 4)[0];
const OWNER = 'boss@x.com'; const SALES = 'sales@x.com';
const fixture = () => {
  const db = memoryDb();
  seedWatches(db);
  db.raw.exec(`INSERT INTO admin_users (email, role) VALUES ('${SALES}','sales'), ('${OWNER}','owner')`);
  return db;
};
const sell = async (db, id) => {
  const item = (await (await call(db, OWNER, `/admin/api/inventory/${id}`)).json()).item;
  const r = await send(db, OWNER, 'PATCH', `/admin/api/inventory/${id}`, { status: 'Sold', expectedUpdatedAt: item.updatedAt });
  assert.equal(r.status, 200);
  return (await r.json()).sale;
};
const spend = (db, spentOn, channel, cents) => db.raw.prepare(
  `INSERT INTO campaign_spend (campaign_id, spent_on, channel, amount_cents, created_by, created_at, updated_by, updated_at) VALUES ('cmp-001', ?, ?, ?, 'x', 1, 'x', 1)`,
).run(spentOn, channel, cents);
const panamaDay = (ms) => new Date(ms - 5 * 3_600_000).toISOString().slice(0, 10);

test('GET /sales-report: the owner reads it; the recorded price beats the list price; unconfirmed sales are flagged; the sales role is refused', async () => {
  const db = fixture();
  const a = await sell(db, 'pt-001'); await sell(db, 'pt-002');
  // the owner fixes the price of pt-001 and records the buyer
  await send(db, OWNER, 'PATCH', `/admin/api/sales/${a.id}`, { priceUsd: 8500, confirmed: true, buyer: { name: 'Ana', whatsapp: '50760000000' }, expectedUpdatedAt: a.updatedAt });
  assert.equal((await call(db, SALES, '/admin/api/sales-report')).status, 403);
  const r = await (await call(db, OWNER, '/admin/api/sales-report?weeks=4')).json();
  assert.equal(r.period, 4);
  assert.equal(r.weeks.length, 4);
  assert.equal(r.weeks[0].watches.n, 2);
  assert.equal(r.weeks[0].watches.usd, 8500 + 3200); // pt-002 is still at its list price
  assert.equal(r.weeks[0].estimated, 1); // pt-002 is not confirmed
  assert.equal(r.weeks[0].noBuyer, 1);
  assert.equal(r.weeks[0].newBuyers, 1);
  assert.equal(r.totals.roas, null); // no ad spend yet
});

test('the ad spend is the campaign spend lines, by the Panama week of each day and by channel; the ratios follow; voided sales do not count', async () => {
  const db = fixture();
  await sell(db, 'pt-001'); await sell(db, 'pt-002');
  const today = panamaDay(Date.now());
  spend(db, today, 'meta', 40_000); spend(db, today, 'meta', 10_050); spend(db, today, 'google', 5_000);
  let r = await (await call(db, OWNER, '/admin/api/sales-report?weeks=4')).json();
  assert.deepEqual(r.channels, ['meta', 'google']);
  assert.equal(r.weeks[0].ad.meta, 500.5);
  assert.equal(r.weeks[0].ad.google, 50);
  assert.equal(r.weeks[0].adUsd, 550.5);
  assert.equal(r.weeks[0].costPerSale, 275.25); // 550.5 / 2 pieces
  assert.equal(r.weeks[0].roas, 22.16); // (9000 + 3200, the list prices of pt-001 and pt-002) / 550.5
  // taking a piece back out of Vendido voids its sale: it leaves the report
  const item = (await (await call(db, OWNER, '/admin/api/inventory/pt-002')).json()).item;
  await send(db, OWNER, 'PATCH', '/admin/api/inventory/pt-002', { status: 'Available', expectedUpdatedAt: item.updatedAt });
  r = await (await call(db, OWNER, '/admin/api/sales-report?weeks=4')).json();
  assert.equal(r.weeks[0].pieces, 1);
});

test('the Escritorio carries the sales block for the owner only, with the spend so far', async () => {
  const db = fixture();
  await sell(db, 'pt-001');
  spend(db, panamaDay(Date.now()), 'meta', 100_000);
  const own = await (await call(db, OWNER, '/admin/api/summary')).json();
  assert.ok(own.sales);
  assert.equal(own.sales.last4.adUsd, 1000);
  assert.equal(own.sales.all.pieces, 1);
  assert.equal(own.sales.all.adUsd, 1000);
  const other = await (await call(db, SALES, '/admin/api/summary')).json();
  assert.equal('sales' in other, false);
});

test('without the gift_cards table the report still works (lingotes stay empty)', async () => {
  const db = fixture();
  await sell(db, 'pt-001');
  db.raw.exec('PRAGMA foreign_keys = OFF; DROP TABLE gift_cards;');
  const r = await call(db, OWNER, '/admin/api/sales-report');
  assert.equal(r.status, 200);
  assert.equal((await r.json()).totals.lingotes.n, 0);
  assert.equal((await call(db, OWNER, '/admin/api/summary')).status, 200);
});

test('the SQL week and weekStartMs agree: a sale on Sunday 23:30 Panama time belongs to the week that ends that day', async () => {
  const db = fixture();
  await sell(db, 'pt-001');
  const sunday = weekStartMs(monday()) - 30 * 60_000; // Sunday 23:30 Panama, the week before the current one
  db.raw.prepare(`UPDATE item_sales SET sold_at = ? WHERE item_id = 'pt-001'`).run(sunday);
  const r = await (await call(db, OWNER, '/admin/api/sales-report?weeks=4')).json();
  assert.equal(r.weeks[1].watches.n, 1);
  assert.equal(r.weeks[0].watches.n, 0);
  assert.ok(D > 0);
});

test('a coin that is sold counts as coleccionables, not as joyería, and still adds to the total and the pieces', async () => {
  const db = fixture();
  const coin = { category: 'coin', titleEs: 'Balboa 1931', priceUsd: 800, issuerCountry: 'PA', year: '1931', material: 'Plata', weightG: '20,0', fineness: 900, grader: 'none' };
  const made = await send(db, OWNER, 'POST', '/admin/api/collectibles', coin);
  assert.equal(made.status, 201);
  const { item } = await made.json();
  assert.equal((await send(db, OWNER, 'PATCH', `/admin/api/collectibles/${item.id}`, { status: 'Sold', expectedUpdatedAt: item.updatedAt })).status, 200);
  await sell(db, 'pt-001');
  const r = await (await call(db, OWNER, '/admin/api/sales-report?weeks=4')).json();
  assert.deepEqual(r.weeks[0].collectibles, { n: 1, usd: 800 });
  assert.deepEqual(r.weeks[0].jewelry, { n: 0, usd: 0 });
  assert.equal(r.weeks[0].watches.n, 1);
  assert.equal(r.weeks[0].pieces, 2);
  assert.equal(r.totals.collectibles.usd, 800);
  assert.equal(r.totals.totalUsd, r.totals.watches.usd + 800);
});
