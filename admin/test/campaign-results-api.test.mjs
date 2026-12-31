// Campaign measurement through the real Worker and real SQL (node:sqlite with every migration): the sale recorded when a piece becomes Sold,
// Dario's correction, spend lines and their audit, the results (ROAS per campaign and channel) and who may see the money.
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { memoryDb, seedWatches } from './helpers.mjs';

const T0 = 1_700_000_000_000;
const H = 3_600_000;
const call = (db, email, path, init = {}) => worker.fetch(
  new Request(`http://localhost:8788${path}`, { ...init, headers: { 'X-Dev-Email': email, 'X-Requested-With': 'admin', ...(init.headers || {}) } }),
  { DEV_ADMIN_EMAIL: 'owner@localhost', DB: db },
);
const send = (db, email, method, path, body) => call(db, email, path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const OWNER = 'owner@localhost';
const SALES = 'sales@x.com';
const EDITOR = 'ed@x.com';

function fixture() {
  const db = memoryDb();
  seedWatches(db, T0);
  db.raw.exec(`INSERT INTO admin_users (email, role) VALUES ('${OWNER}','owner'), ('${SALES}','sales'), ('${EDITOR}','editor')`);
  return db;
}
/** A published campaign whose window holds "now" (the route stamps the sale with the real clock). */
function campaign(db, { id = 'cmp-001', slug = 'black-friday', status = 'ready', starts = Date.now() - H, ends = Date.now() + H, items = [['pt-001', 7000], ['pt-002', null]] } = {}) {
  db.raw.prepare(`INSERT INTO campaigns (id, slug, status, title_es, title_en, starts_at, ends_at, created_at, updated_at, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'seed')`)
    .run(id, slug, status, `Campaña ${slug}`, slug, starts, ends, T0, T0);
  items.forEach(([item, price], i) => db.raw.prepare(`INSERT INTO campaign_items (campaign_id, item_id, position, price_usd) VALUES (?, ?, ?, ?)`).run(id, item, i + 1, price));
}
const sell = async (db, id, who = OWNER, extra = {}) => {
  const item = await (await call(db, who, `/admin/api/inventory/${id}`)).json();
  return send(db, who, 'PATCH', `/admin/api/inventory/${id}`, { status: 'Sold', expectedUpdatedAt: item.item.updatedAt, ...extra });
};
const sales = (db) => db.raw.prepare('SELECT * FROM item_sales ORDER BY id').all().map((r) => ({ ...r }));
const events = (db, id) => db.raw.prepare('SELECT field, old_value, new_value, actor FROM campaign_events WHERE campaign_id = ? ORDER BY id').all(id).map((r) => ({ ...r }));

test('marking a piece Sold inside a published campaign window that lists it records the sale at the campaign price', async () => {
  const db = fixture();
  campaign(db);
  const r = await sell(db, 'pt-001', SALES);
  assert.equal(r.status, 200);
  const R = await r.json();
  assert.equal(R.sale.campaignId, 'cmp-001');
  assert.equal(R.sale.priceUsd, 7000);
  assert.equal(R.sale.listPriceUsd, 7000);
  assert.equal(R.sale.confirmed, false);
  assert.equal(R.sale.suggestedTitle, 'Campaña black-friday');
  const [row] = sales(db);
  assert.equal(row.item_id, 'pt-001');
  assert.equal(row.created_by, SALES);
  assert.equal(row.sold_at, db.raw.prepare(`SELECT sold_at FROM items WHERE id='pt-001'`).get().sold_at);
  assert.deepEqual(events(db, 'cmp-001').map((e) => e.field), ['sale_recorded']);
});

test('a campaign price of NULL means the catalog price; a price changed in the same request is the one used', async () => {
  const db = fixture();
  campaign(db);
  const a = await (await sell(db, 'pt-002')).json();
  assert.equal(a.sale.priceUsd, 3200);
  const b = await (await sell(db, 'pt-001', OWNER, { priceUsd: 6500 })).json();
  assert.equal(b.sale.priceUsd, 7000, 'the campaign price wins over the catalog price');
  campaign(db, { id: 'cmp-002', slug: 'otra', items: [['pt-004', null]] });
  const c = await (await sell(db, 'pt-004', OWNER, { priceUsd: 140 })).json();
  assert.equal(c.sale.priceUsd, 140);
});

test('no attribution when the piece is not listed, the window is over or not yet open, the window is open-ended, or the campaign is not published', async () => {
  const db = fixture();
  campaign(db, { id: 'cmp-001', slug: 'a', status: 'draft', items: [['pt-001', 1]] });
  campaign(db, { id: 'cmp-002', slug: 'b', status: 'archived', items: [['pt-002', 1]] });
  campaign(db, { id: 'cmp-003', slug: 'c', starts: Date.now() - 3 * H, ends: Date.now() - H, items: [['pt-004', 1]] });
  campaign(db, { id: 'cmp-004', slug: 'd', starts: Date.now() + H, ends: Date.now() + 2 * H, items: [['pt-005', 1]] });
  campaign(db, { id: 'cmp-005', slug: 'e', ends: null, items: [['pt-006', 1]] });
  for (const id of ['pt-001', 'pt-002', 'pt-004', 'pt-005', 'pt-006']) {
    const r = await (await sell(db, id)).json();
    assert.equal(r.sale.campaignId, null, id);
    assert.equal(r.sale.suggestedCampaignId, null, id);
  }
  assert.equal(sales(db).length, 5, 'every sale is still recorded, with the catalog price');
  assert.deepEqual(sales(db).map((s) => s.campaign_id), [null, null, null, null, null]);
});

test('Dario confirms: corrects the price, sets the channel, confirmation is stamped, and every change is an audited event', async () => {
  const db = fixture();
  campaign(db);
  const { sale } = await (await sell(db, 'pt-001', SALES)).json();
  const r = await send(db, SALES, 'PATCH', `/admin/api/sales/${sale.id}`, { priceUsd: 6800, channel: 'meta', confirmed: true, expectedUpdatedAt: sale.updatedAt });
  assert.equal(r.status, 200);
  const R = await r.json();
  assert.deepEqual(R.changed.sort(), ['channel', 'confirmed', 'priceUsd']);
  assert.equal(R.sale.priceUsd, 6800);
  assert.equal(R.sale.listPriceUsd, 7000, 'the expected price is kept next to the charged one');
  assert.equal(R.sale.confirmed, true);
  const row = sales(db)[0];
  assert.equal(row.confirmed_by, SALES);
  assert.deepEqual(events(db, 'cmp-001').map((e) => e.field), ['sale_recorded', 'sale_price', 'sale_channel', 'sale_confirmed']);
  assert.deepEqual(JSON.parse(events(db, 'cmp-001')[1].new_value), { saleId: sale.id, itemId: 'pt-001', value: 6800 });
});

test('unticking the attribution takes the sale out of the campaign; a stale screen is a 409; a confirmed sale is locked for sales but not for the owner', async () => {
  const db = fixture();
  campaign(db);
  campaign(db, { id: 'cmp-002', slug: 'otra', items: [['pt-001', 6000]] });
  const { sale } = await (await sell(db, 'pt-001', SALES)).json();
  assert.equal(sale.campaignId, 'cmp-002', 'the campaign that started last wins when windows overlap');
  assert.equal((await send(db, SALES, 'PATCH', `/admin/api/sales/${sale.id}`, { priceUsd: 1, expectedUpdatedAt: sale.updatedAt - 1 })).status, 409);
  const off = await (await send(db, SALES, 'PATCH', `/admin/api/sales/${sale.id}`, { campaignId: null, confirmed: true })).json();
  assert.equal(off.sale.campaignId, null);
  assert.equal(off.sale.suggestedCampaignId, 'cmp-002', 'what the system proposed stays on record');
  assert.ok(events(db, 'cmp-002').some((e) => e.field === 'sale_campaign' && JSON.parse(e.new_value).value === null));
  const locked = await send(db, SALES, 'PATCH', `/admin/api/sales/${sale.id}`, { priceUsd: 5 });
  assert.equal(locked.status, 403);
  assert.equal((await locked.json()).error, 'sale_locked');
  const back = await send(db, OWNER, 'PATCH', `/admin/api/sales/${sale.id}`, { campaignId: 'cmp-001' });
  assert.equal(back.status, 200, 'the owner can re-attribute to another campaign that lists the piece');
  assert.equal((await send(db, OWNER, 'PATCH', `/admin/api/sales/${sale.id}`, { campaignId: 'cmp-009' })).status, 400);
  campaign(db, { id: 'cmp-003', slug: 'sin-pieza', items: [['pt-004', null]] });
  const bad = await send(db, OWNER, 'PATCH', `/admin/api/sales/${sale.id}`, { campaignId: 'cmp-003' });
  assert.equal(bad.status, 400);
  assert.deepEqual((await bad.json()).fields, { campaignId: 'not_listed' });
  assert.equal((await send(db, OWNER, 'PATCH', `/admin/api/sales/${sale.id}`, { priceUsd: -3 })).status, 400);
  assert.equal((await send(db, OWNER, 'PATCH', `/admin/api/sales/${sale.id}`, {})).status, 400);
});

test('a piece that stops being Sold voids its sale (history kept); selling it again opens a new one', async () => {
  const db = fixture();
  campaign(db);
  await sell(db, 'pt-001');
  const item = (await (await call(db, OWNER, '/admin/api/inventory/pt-001')).json()).item;
  const back = await send(db, OWNER, 'PATCH', '/admin/api/inventory/pt-001', { status: 'Available', expectedUpdatedAt: item.updatedAt });
  assert.equal(back.status, 200);
  assert.equal((await back.json()).sale, undefined);
  let rows = sales(db);
  assert.equal(rows.length, 1);
  assert.ok(rows[0].voided_at > 0);
  assert.deepEqual(events(db, 'cmp-001').map((e) => e.field), ['sale_recorded', 'sale_voided']);
  await sell(db, 'pt-001');
  rows = sales(db);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.map((r) => r.voided_at !== null), [true, false]);
  const results = await (await call(db, OWNER, '/admin/api/campaign-results')).json();
  assert.equal(results.campaigns[0].sales, 1, 'a voided sale never counts');
  assert.equal((await send(db, OWNER, 'PATCH', `/admin/api/sales/${rows[0].id}`, { priceUsd: 1 })).status, 409);
});

test('jewelry sold in a campaign window is recorded the same way', async () => {
  const db = fixture();
  db.raw.exec(`INSERT INTO items (id, kind, slug, status, price_usd, sort_order, created_at, updated_at) VALUES ('pj-001','jewelry','anillo-1','Available',900,9,${T0},${T0});
    INSERT INTO jewelry_specs (item_id, category, title_es) VALUES ('pj-001','ring','Anillo de oro')`);
  campaign(db, { items: [['pj-001', 800]] });
  const r = await send(db, OWNER, 'PATCH', '/admin/api/jewelry/pj-001', { status: 'Sold', expectedUpdatedAt: T0 });
  assert.equal(r.status, 200);
  const R = await r.json();
  assert.equal(R.sale.campaignId, 'cmp-001');
  assert.equal(R.sale.priceUsd, 800);
  assert.equal(R.sale.label, 'Anillo de oro');
});

// ── spend ──

test('spend lines: add, edit, delete are owner-only, validated, kept in cents, and audited; the id is never reused', async () => {
  const db = fixture();
  campaign(db);
  for (const who of [SALES, EDITOR]) {
    assert.equal((await send(db, who, 'POST', '/admin/api/campaign-spend', { campaignId: 'cmp-001', spentOn: '2026-12-01', channel: 'meta', amountUsd: 10 })).status, 403, who);
    assert.equal((await call(db, who, '/admin/api/campaign-results')).status, 403, who);
    assert.equal((await call(db, who, '/admin/api/campaign-results/cmp-001')).status, 403, who);
  }
  const r = await send(db, OWNER, 'POST', '/admin/api/campaign-spend', { campaignId: 'cmp-001', spentOn: '2026-12-01', channel: 'meta', amountUsd: '45,50', note: 'Reels  ' });
  assert.equal(r.status, 201);
  const { spend } = await r.json();
  assert.equal(spend.amountUsd, 45.5);
  assert.equal(db.raw.prepare('SELECT amount_cents FROM campaign_spend').get().amount_cents, 4550);

  for (const bad of [{ amountUsd: 0 }, { amountUsd: -5 }, { amountUsd: 1.005 }, { amountUsd: 'abc' }, { channel: 'tiktok' }, { spentOn: '2026-02-30' }, { spentOn: '1-12-2026' }]) {
    const x = await send(db, OWNER, 'POST', '/admin/api/campaign-spend', { campaignId: 'cmp-001', spentOn: '2026-12-01', channel: 'meta', amountUsd: 10, ...bad });
    assert.equal(x.status, 400, JSON.stringify(bad));
  }
  assert.equal((await send(db, OWNER, 'POST', '/admin/api/campaign-spend', { campaignId: 'cmp-099', spentOn: '2026-12-01', channel: 'meta', amountUsd: 10 })).status, 400);

  const e = await send(db, OWNER, 'PATCH', `/admin/api/campaign-spend/${spend.id}`, { amountUsd: 50, channel: 'google', expectedUpdatedAt: spend.updatedAt });
  assert.equal(e.status, 200);
  assert.equal((await e.json()).spend.amountUsd, 50);
  assert.equal((await send(db, OWNER, 'PATCH', `/admin/api/campaign-spend/${spend.id}`, { amountUsd: 51, expectedUpdatedAt: spend.updatedAt })).status, 409, 'stale screen');
  assert.equal((await (await send(db, OWNER, 'PATCH', `/admin/api/campaign-spend/${spend.id}`, { amountUsd: 50 })).json()).changed, false, 'a no-op writes nothing');

  const del = await call(db, OWNER, `/admin/api/campaign-spend/${spend.id}`, { method: 'DELETE' });
  assert.equal(del.status, 200);
  assert.equal(db.raw.prepare('SELECT COUNT(*) n FROM campaign_spend').get().n, 0);
  assert.deepEqual(events(db, 'cmp-001').map((x) => x.field), ['spend_added', 'spend_edited', 'spend_deleted']);
  assert.equal(JSON.parse(events(db, 'cmp-001')[2].old_value).amountUsd, 50, 'the deleted line stays in the history');
  const again = await (await send(db, OWNER, 'POST', '/admin/api/campaign-spend', { campaignId: 'cmp-001', spentOn: '2026-12-02', channel: 'print', amountUsd: 20 })).json();
  assert.ok(again.spend.id > spend.id, 'ids are not reused');
  assert.equal((await call(db, OWNER, '/admin/api/campaign-spend/999', { method: 'DELETE' })).status, 404);
});

// ── results ──

test('results: ROAS = attributed income / spend, per campaign and per channel; no spend means no ROAS, never a division by zero', async () => {
  const db = fixture();
  campaign(db, { items: [['pt-001', 7000], ['pt-002', 3000], ['pt-004', 150]] });
  const a = (await (await sell(db, 'pt-001')).json()).sale;
  const b = (await (await sell(db, 'pt-002')).json()).sale;
  await send(db, OWNER, 'PATCH', `/admin/api/sales/${a.id}`, { channel: 'meta', priceUsd: 6900, confirmed: true });
  await send(db, OWNER, 'PATCH', `/admin/api/sales/${b.id}`, { channel: 'google' });
  // a sale of a piece the campaign does not list: other sales of the period, outside the ROAS
  await sell(db, 'pt-005');

  let res = await (await call(db, OWNER, '/admin/api/campaign-results')).json();
  let row = res.campaigns[0];
  assert.equal(row.sales, 2);
  assert.equal(row.revenueUsd, 9900);
  assert.equal(row.spendUsd, 0);
  assert.equal(row.roas, null);
  assert.equal(row.roasState, 'no_spend');
  assert.equal(row.pending, 1);
  assert.deepEqual(row.other, { sales: 1, revenueUsd: 20 });
  assert.equal(res.totals.roas, null);

  await send(db, OWNER, 'POST', '/admin/api/campaign-spend', { campaignId: 'cmp-001', spentOn: '2026-12-01', channel: 'meta', amountUsd: 1500 });
  await send(db, OWNER, 'POST', '/admin/api/campaign-spend', { campaignId: 'cmp-001', spentOn: '2026-12-02', channel: 'google', amountUsd: 500.5 });
  await send(db, OWNER, 'POST', '/admin/api/campaign-spend', { campaignId: 'cmp-001', spentOn: '2026-12-03', channel: 'print', amountUsd: 99.5 });
  res = await (await call(db, OWNER, '/admin/api/campaign-results')).json();
  row = res.campaigns[0];
  assert.equal(row.spendUsd, 2100);
  assert.equal(row.roas, 4.71); // 9900 / 2100
  assert.equal(row.roasState, 'ok');

  const d = await (await call(db, OWNER, '/admin/api/campaign-results/cmp-001')).json();
  const by = Object.fromEntries(d.byChannel.map((r) => [r.channel, r]));
  assert.equal(by.meta.roas, 4.6); // 6900 / 1500
  assert.equal(by.google.roas, 5.99); // 3000 (pt-002's campaign price) / 500.5
  assert.equal(by.print.roas, 0);
  assert.equal(by.print.sales, 0);
  assert.equal(d.otherSales.total, 1);
  assert.equal(d.sales.length, 2);
});

test('results: registrations and WhatsApp clicks of the campaign come along; finished and archived campaigns stay in the log', async () => {
  const db = fixture();
  campaign(db, { id: 'cmp-001', slug: 'black-friday', status: 'archived', starts: T0, ends: T0 + 5 * H });
  campaign(db, { id: 'cmp-002', slug: 'borrador', status: 'draft', starts: null, ends: null, items: [] });
  db.raw.exec(`INSERT INTO campaign_registrations (campaign_id, name, whatsapp, consent_at, consent_version, created_at) VALUES ('cmp-001','A','50760000001',${T0},'v1',${T0}), ('cmp-001','B','50760000002',${T0},'v1',${T0})`);
  db.raw.exec(`INSERT INTO enquiries (channel, created_at, campaign_id) VALUES ('campaign',${T0},'cmp-001'), ('campaign',${T0},'cmp-001'), ('campaign',${T0},NULL), ('home',${T0},NULL)`);
  const res = await (await call(db, OWNER, '/admin/api/campaign-results')).json();
  assert.deepEqual(res.campaigns.map((c) => [c.id, c.phase]), [['cmp-002', 'draft'], ['cmp-001', 'archived']]);
  const bf = res.campaigns.find((c) => c.id === 'cmp-001');
  assert.equal(bf.registrations, 2);
  assert.equal(bf.clicks, 2);
  assert.equal(res.campaigns[0].other, null, 'a campaign without a window has no "other sales of the period"');
});

test('the money never reaches the campaign page the editor sees: its history hides spend and sale lines, and a campaign with spend cannot be deleted', async () => {
  const db = fixture();
  campaign(db, { status: 'draft', starts: null, ends: null, items: [] });
  await send(db, OWNER, 'POST', '/admin/api/campaign-spend', { campaignId: 'cmp-001', spentOn: '2026-12-01', channel: 'meta', amountUsd: 12 });
  const page = await (await call(db, EDITOR, '/admin/api/campaigns/cmp-001')).json();
  assert.equal(JSON.stringify(page).includes('spend_'), false);
  assert.equal(page.deletable, false);
  const del = await send(db, OWNER, 'DELETE', '/admin/api/campaigns/cmp-001', { confirm: 'cmp-001' });
  assert.equal(del.status, 409);
  assert.equal((await del.json()).error, 'campaign_has_spend');
  const detail = await (await call(db, OWNER, '/admin/api/campaign-results/cmp-001')).json();
  assert.equal(detail.events[0].field, 'spend_added');
  const me = await (await call(db, EDITOR, '/admin/api/me')).json();
  assert.equal(me.tabs.includes('campaign-log'), false);
});
