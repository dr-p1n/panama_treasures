import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { buildSalesReport, deskSales, parseAdSpend, parseSalesWeeks, ratio } from '../src/lib/sales-reports.js';
import { weekList, weekStartMs } from '../src/lib/loyalty-reports.js';
import { adSpendBody, countUsd, roasText, usd, usdOrDash, weekLabel } from '../public/admin/sales-report-format.js';
import { can } from '../src/lib/roles.js';
import { memoryDb, seedWatches } from './helpers.mjs';

const NOW = Date.parse('2026-12-10T15:00:00Z'); // a Thursday; its Panama week starts Monday 2026-12-07
const D = 86_400_000;

test('ratios are null without a denominator, never 0 or Infinity', () => {
  assert.equal(ratio(100, 0), null);
  assert.equal(ratio(100, 40), 2.5);
  assert.equal(ratio(10, 3), 3.33);
});

test('parseAdSpend: a Monday, a platform name, whole dollars; an empty amount clears; unknown keys are refused', () => {
  assert.equal(parseAdSpend({ weekStart: '2026-12-08', platform: 'Meta', amountUsd: 5 }).err.fields.weekStart, 'invalid'); // a Tuesday
  assert.equal(parseAdSpend({ weekStart: '2026-12-07', platform: 'M', amountUsd: 5 }).err.fields.platform, 'invalid');
  assert.equal(parseAdSpend({ weekStart: '2026-12-07', platform: 'Meta', amountUsd: -5 }).err.fields.amountUsd, 'invalid');
  assert.equal(parseAdSpend({ weekStart: '2026-12-07', platform: 'Meta', amountUsd: 1.5 }).err.fields.amountUsd, 'invalid');
  assert.equal(parseAdSpend({ weekStart: '2026-12-07', platform: 'Meta', amountUsd: 5, x: 1 }).err.fields.x, 'unknown');
  assert.deepEqual(parseAdSpend({ weekStart: '2026-12-07', platform: ' Meta  Ads ', amountUsd: '350' }), { weekStart: '2026-12-07', platform: 'Meta Ads', amountUsd: 350 });
  assert.deepEqual(parseAdSpend({ weekStart: '2026-12-07', platform: 'Meta', amountUsd: '' }), { weekStart: '2026-12-07', platform: 'Meta', amountUsd: null });
  assert.equal(parseSalesWeeks('4'), 4);
  assert.equal(parseSalesWeeks('7'), 12);
});

test('buildSalesReport: weeks, kinds, lingotes, new buyers, ad spend per platform, and the three ratios (totals are sums, not averages)', () => {
  const [w0, w1] = weekList(NOW, 4);
  const r = buildSalesReport(NOW, 4, {
    sold: [
      { w: w0, kind: 'watch', usd: 8500, n: 1, estimated: 0, noBuyer: 0 },
      { w: w0, kind: 'jewelry', usd: 900, n: 2, estimated: 1, noBuyer: 1 },
      { w: w0, kind: 'gem', usd: 100, n: 1, estimated: 0, noBuyer: 0 }, // gems count with the jewelry
      { w: w1, kind: 'watch', usd: 3000, n: 1, estimated: 0, noBuyer: 0 },
    ],
    lingotes: [{ w: w0, cents: 25_000, n: 1 }],
    newBuyers: [{ w: w0, n: 2 }, { w: w1, n: 1 }],
    ad: [{ w: w0, platform: 'Meta', usd: 300 }, { w: w0, platform: 'Google', usd: 100 }, { w: w1, platform: 'Meta', usd: 200 }],
  });
  const a = r.weeks[0];
  assert.deepEqual(a.watches, { n: 1, usd: 8500 });
  assert.deepEqual(a.jewelry, { n: 3, usd: 1000 });
  assert.deepEqual(a.lingotes, { n: 1, usd: 250 });
  assert.equal(a.pieces, 4);
  assert.equal(a.merchUsd, 9500);
  assert.equal(a.totalUsd, 9750); // merchandise + lingotes
  assert.equal(a.adUsd, 400);
  assert.equal(a.costPerSale, 100); // 400 / 4 pieces
  assert.equal(a.costPerNewBuyer, 200); // 400 / 2 new buyers
  assert.equal(a.roas, 24.38); // 9750 / 400
  assert.equal(a.estimated, 1);
  assert.equal(a.noBuyer, 1);
  const empty = r.weeks[3];
  assert.equal(empty.roas, null);
  assert.equal(empty.costPerSale, null);
  assert.equal(empty.hasAd, false);
  assert.deepEqual(r.platforms, ['Google', 'Meta']);
  const t = r.totals;
  assert.equal(t.pieces, 5);
  assert.equal(t.totalUsd, 12750);
  assert.equal(t.adUsd, 600);
  assert.equal(t.ad.Meta, 500);
  assert.equal(t.roas, 21.25); // 12750 / 600
  assert.equal(t.costPerSale, 120);
  assert.equal(t.newBuyers, 3);
});

test('deskSales: the last 4 weeks come from the report; "so far" has its own ROAS; no spend = no ROAS', () => {
  const r4 = buildSalesReport(NOW, 4, { sold: [{ w: weekList(NOW, 4)[0], kind: 'watch', usd: 1000, n: 1, estimated: 0, noBuyer: 0 }], lingotes: [], newBuyers: [], ad: [] });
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
  assert.deepEqual(adSpendBody('2026-12-07', 'Meta', ' 350 '), { weekStart: '2026-12-07', platform: 'Meta', amountUsd: 350 });
  assert.equal(adSpendBody('2026-12-07', 'Meta', '').amountUsd, null);
});

test('roles: the report and the ad spend are owner only (money numbers)', () => {
  assert.equal(can('owner', 'GET', '/admin/api/sales-report'), true);
  assert.equal(can('owner', 'PUT', '/admin/api/sales-report/ad-spend'), true);
  for (const role of ['sales', 'editor']) {
    assert.equal(can(role, 'GET', '/admin/api/sales-report'), false, role);
    assert.equal(can(role, 'PUT', '/admin/api/sales-report/ad-spend'), false, role);
  }
});

// ── API ──
const call = (db, email, path, init = {}) => worker.fetch(
  new Request(`http://localhost:8788${path}`, { ...init, headers: { 'X-Dev-Email': email, 'X-Requested-With': 'admin', ...(init.headers || {}) } }),
  { DEV_ADMIN_EMAIL: 'owner@localhost', DB: db },
);
const send = (db, email, method, path, body) => call(db, email, path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const monday = () => weekList(Date.now(), 4)[0];
const fixture = () => {
  const db = memoryDb();
  seedWatches(db);
  db.raw.exec(`INSERT INTO admin_users (email, role) VALUES ('sales@x.com','sales'), ('boss@x.com','owner')`);
  const t = Date.now() - 60_000;
  db.raw.prepare(`UPDATE items SET status = 'Sold', sold_at = ? WHERE id IN ('pt-001', 'pt-002')`).run(t);
  db.raw.prepare(`UPDATE items SET sold_at = ? WHERE id = 'pt-003'`).run(t - 21 * D); // already Sold in the seed, three weeks ago
  return db;
};

test('GET /sales-report: the owner reads it; the amount charged beats the list price; skipped sales count at list price and are flagged; sales role is refused', async () => {
  const db = fixture();
  await send(db, 'boss@x.com', 'PUT', '/admin/api/sales/pt-001', { amountUsd: 8500, buyer: { name: 'Ana', whatsapp: '50760000000' } });
  // pt-002 (list $3,200) and pt-003 (list $4,100) have no sale recorded
  assert.equal((await call(db, 'sales@x.com', '/admin/api/sales-report')).status, 403);
  const r = await (await call(db, 'boss@x.com', '/admin/api/sales-report?weeks=4')).json();
  assert.equal(r.ready, true);
  assert.equal(r.period, 4);
  assert.equal(r.weeks.length, 4);
  assert.equal(r.weeks[0].watches.n, 2);
  assert.equal(r.weeks[0].watches.usd, 8500 + 3200);
  assert.equal(r.weeks[0].estimated, 1);
  assert.equal(r.weeks[0].noBuyer, 1);
  assert.equal(r.weeks[0].newBuyers, 1);
  assert.equal(r.totals.watches.n, 3); // pt-003 three weeks ago is inside 4 weeks
  assert.equal(r.totals.roas, null); // no ad spend yet
});

test('PUT /sales-report/ad-spend: saves, changes, clears; the ratios follow; the platform stays as a column', async () => {
  const db = fixture();
  const w = monday();
  assert.equal((await send(db, 'sales@x.com', 'PUT', '/admin/api/sales-report/ad-spend', { weekStart: w, platform: 'Meta', amountUsd: 10 })).status, 403);
  assert.equal((await send(db, 'boss@x.com', 'PUT', '/admin/api/sales-report/ad-spend', { weekStart: w, platform: 'Meta', amountUsd: -1 })).status, 400);
  assert.equal((await send(db, 'boss@x.com', 'PUT', '/admin/api/sales-report/ad-spend', { weekStart: w, platform: 'Meta', amountUsd: 400 })).status, 200);
  await send(db, 'boss@x.com', 'PUT', '/admin/api/sales-report/ad-spend', { weekStart: w, platform: 'Meta', amountUsd: 500 });
  assert.equal(db.raw.prepare(`SELECT COUNT(*) AS n FROM ad_spend`).get().n, 1);
  const r = await (await call(db, 'boss@x.com', '/admin/api/sales-report?weeks=4')).json();
  assert.deepEqual(r.platforms, ['Meta']);
  assert.equal(r.weeks[0].ad.Meta, 500);
  assert.equal(r.weeks[0].costPerSale, 250); // 500 / 2 pieces this week
  assert.equal(r.weeks[0].roas, 24.4); // 12,200 (list prices of the two pieces, no sale recorded) / 500
});

test('the Escritorio carries the sales block for the owner only', async () => {
  const db = fixture();
  await send(db, 'boss@x.com', 'PUT', '/admin/api/sales-report/ad-spend', { weekStart: monday(), platform: 'Meta', amountUsd: 1000 });
  const own = await (await call(db, 'boss@x.com', '/admin/api/summary')).json();
  assert.ok(own.sales);
  assert.equal(own.sales.last4.adUsd, 1000);
  assert.equal(own.sales.all.pieces, 3);
  const other = await (await call(db, 'sales@x.com', '/admin/api/summary')).json();
  assert.equal('sales' in other, false);
});

test('before migration 0028 the report says it is not ready and the Escritorio simply leaves the block out', async () => {
  const db = fixture();
  db.raw.exec('DROP TABLE ad_spend; DROP TABLE sales; DROP TABLE buyers;');
  const r = await (await call(db, 'boss@x.com', '/admin/api/sales-report')).json();
  assert.equal(r.ready, false);
  const own = await call(db, 'boss@x.com', '/admin/api/summary');
  assert.equal(own.status, 200);
  assert.equal('sales' in (await own.json()), false);
  assert.equal((await send(db, 'boss@x.com', 'PUT', '/admin/api/sales-report/ad-spend', { weekStart: monday(), platform: 'Meta', amountUsd: 5 })).status, 409);
});

test('weekStartMs and the SQL week agree: a sale at Sunday 23:30 Panama time belongs to the week that ends that day', async () => {
  const db = fixture();
  const sunday = weekStartMs(monday()) - 30 * 60_000; // Sunday 23:30 Panama, the week before the current one
  db.raw.prepare(`UPDATE items SET sold_at = ? WHERE id = 'pt-001'`).run(sunday);
  const r = await (await call(db, 'boss@x.com', '/admin/api/sales-report?weeks=4')).json();
  assert.equal(r.weeks[1].watches.n >= 1, true);
});
