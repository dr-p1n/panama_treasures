// The pure rules of campaign measurement: attribution, validation of spend and sale corrections, and the numbers.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLog, campaignMetrics, centsFromUsd, channelBreakdown, isPanamaDate, parseSalePatch, parseSpend, pickCampaign, planSale, roasOf, saleChanges, totalSales,
} from '../src/lib/campaign-sales.js';

const C = (over = {}) => ({ id: 'cmp-001', status: 'ready', startsAt: 1000, endsAt: 2000, priceUsd: 500, ...over });
const S = (over = {}) => ({ id: 1, itemId: 'pt-001', soldAt: 1500, campaignId: 'cmp-001', channel: null, priceUsd: 500, confirmedAt: null, voidedAt: null, ...over });
const X = (over = {}) => ({ id: 1, campaignId: 'cmp-001', channel: 'meta', amountCents: 10000, ...over });

test('pickCampaign: only a published campaign with both dates, window [start, end), the latest start wins an overlap', () => {
  assert.equal(pickCampaign([C()], 1500).id, 'cmp-001');
  assert.equal(pickCampaign([C()], 1000).id, 'cmp-001', 'the start instant is inside');
  assert.equal(pickCampaign([C()], 2000), null, 'the end instant is outside');
  assert.equal(pickCampaign([C()], 999), null);
  assert.equal(pickCampaign([C({ status: 'draft' })], 1500), null);
  assert.equal(pickCampaign([C({ status: 'archived' })], 1500), null);
  assert.equal(pickCampaign([C({ endsAt: null })], 1500), null, 'an open end would claim sales forever');
  assert.equal(pickCampaign([C({ startsAt: null })], 1500), null);
  assert.equal(pickCampaign([], 1500), null);
  assert.equal(pickCampaign(undefined, 1500), null);
  assert.equal(pickCampaign([C({ id: 'cmp-001' }), C({ id: 'cmp-002', startsAt: 1200 })], 1500).id, 'cmp-002');
  assert.equal(pickCampaign([C({ id: 'cmp-001' }), C({ id: 'cmp-002' })], 1500).id, 'cmp-002', 'same start: the newer campaign');
});

test('planSale: the campaign price, or the catalog price when the campaign set none or there is no campaign', () => {
  assert.deepEqual(planSale({ catalogPriceUsd: 900, candidates: [C()], soldAt: 1500 }), { suggestedCampaignId: 'cmp-001', campaignId: 'cmp-001', listPriceUsd: 500, priceUsd: 500 });
  assert.equal(planSale({ catalogPriceUsd: 900, candidates: [C({ priceUsd: null })], soldAt: 1500 }).priceUsd, 900);
  assert.equal(planSale({ catalogPriceUsd: 900, candidates: [C({ priceUsd: 0 })], soldAt: 1500 }).priceUsd, 0, 'a free price is a price, not a missing one');
  assert.deepEqual(planSale({ catalogPriceUsd: 900, candidates: [], soldAt: 1500 }), { suggestedCampaignId: null, campaignId: null, listPriceUsd: 900, priceUsd: 900 });
});

test('money: cents are exact and bad amounts are refused', () => {
  assert.equal(centsFromUsd(12.5), 1250);
  assert.equal(centsFromUsd('12.50'), 1250);
  assert.equal(centsFromUsd('12,50'), 1250);
  assert.equal(centsFromUsd('$1,200'), 120000);
  assert.equal(centsFromUsd('1,200.75'), 120075);
  assert.equal(centsFromUsd(0.1 + 0.2), 30, 'floating-point noise below a cent is still thirty cents');
  assert.equal(centsFromUsd(1.005), null, 'half a cent is not an amount');
  assert.equal(centsFromUsd(19.99), 1999);
  for (const bad of [0, -1, '0', '', 'abc', '1.234', NaN, Infinity, null, undefined, 1e9, '12.5.5']) assert.equal(centsFromUsd(bad), null, String(bad));
});

test('roasOf: income / spend to two decimals; no spend is null, never a division by zero', () => {
  assert.equal(roasOf(9900, 210000), 4.71);
  assert.equal(roasOf(0, 5000), 0);
  assert.equal(roasOf(1000, 0), null);
  assert.equal(roasOf(0, 0), null);
  assert.equal(roasOf(100, 30000), 0.33);
  assert.equal(roasOf(100, 300), 33.33, 'spend is in cents');
});

test('isPanamaDate: real calendar days only', () => {
  assert.equal(isPanamaDate('2026-12-16'), true);
  assert.equal(isPanamaDate('2028-02-29'), true);
  for (const bad of ['2026-02-30', '2026-13-01', '16-12-2026', '2026-1-1', '', null, 20261216, '1999-01-01']) assert.equal(isPanamaDate(bad), false, String(bad));
});

test('parseSpend: creating needs everything; a patch needs one field; the campaign never changes; unknown fields are refused', () => {
  const ok = parseSpend({ campaignId: 'cmp-001', spentOn: '2026-12-01', channel: 'print', amountUsd: '45,5', note: ' Volantes <b>x</b> ' }, { creating: true });
  assert.deepEqual(ok.d, { campaignId: 'cmp-001', spentOn: '2026-12-01', channel: 'print', amountCents: 4550, note: 'Volantes x' });
  assert.deepEqual(parseSpend({ campaignId: 'cmp-001', spentOn: '2026-12-01', channel: 'meta', amountUsd: 1 }, { creating: true }).d.note, '');
  assert.equal(parseSpend({ spentOn: '2026-12-01', channel: 'meta', amountUsd: 1 }, { creating: true }).err.fields.campaignId, 'invalid');
  assert.equal(parseSpend({ campaignId: 'cmp-001', channel: 'meta', amountUsd: 1 }, { creating: true }).err.fields.spentOn, 'invalid');
  assert.equal(parseSpend({ amountUsd: 5 }).d.amountCents, 500);
  assert.equal(parseSpend({}).err.fields.body, 'empty');
  assert.equal(parseSpend({ campaignId: 'cmp-002', amountUsd: 5 }).err.fields.campaignId, 'unknown');
  assert.equal(parseSpend({ amountUsd: 5, extra: 1 }).err.fields.extra, 'unknown');
  assert.equal(parseSpend({ channel: 'tiktok' }).err.fields.channel, 'invalid');
  assert.equal(parseSpend([]).err.status, 400);
  assert.equal(parseSpend({ amountUsd: 5, expectedUpdatedAt: 'x' }).err.fields.expectedUpdatedAt, 'invalid');
});

test('parseSalePatch: price, campaign (or null), channel (or null), confirmed true', () => {
  assert.deepEqual(parseSalePatch({ priceUsd: '6800', campaignId: null, channel: '', confirmed: true }).d, { priceUsd: 6800, campaignId: null, channel: null, confirmed: true });
  assert.equal(parseSalePatch({ priceUsd: 12.5 }).err.fields.priceUsd, 'invalid');
  assert.equal(parseSalePatch({ priceUsd: -1 }).err.fields.priceUsd, 'invalid');
  assert.equal(parseSalePatch({ campaignId: 'x' }).err.fields.campaignId, 'invalid');
  assert.equal(parseSalePatch({ channel: 'radio' }).err.fields.channel, 'invalid');
  assert.equal(parseSalePatch({ confirmed: false }).err.fields.confirmed, 'invalid');
  assert.equal(parseSalePatch({}).err.fields.body, 'empty');
  assert.equal(parseSalePatch({ voidedAt: 1 }).err.fields.voidedAt, 'unknown');
});

test('saleChanges: only what differs', () => {
  const sale = S({ channel: 'meta' });
  assert.deepEqual(saleChanges(sale, { priceUsd: 500, campaignId: 'cmp-001', channel: 'meta' }), []);
  assert.deepEqual(saleChanges(sale, { priceUsd: 450, campaignId: null }), [{ field: 'priceUsd', old: 500, new: 450 }, { field: 'campaignId', old: 'cmp-001', new: null }]);
  assert.deepEqual(saleChanges(S(), { channel: null }), []);
});

test('totalSales ignores voided sales and counts the unconfirmed', () => {
  assert.deepEqual(totalSales([S(), S({ id: 2, priceUsd: 100, confirmedAt: 5 }), S({ id: 3, voidedAt: 9 })]), { n: 2, revenueUsd: 600, pending: 1 });
  assert.deepEqual(totalSales([]), { n: 0, revenueUsd: 0, pending: 0 });
});

test('campaignMetrics: income is only attributed sales; other sales of the period are apart; no spend means no ROAS', () => {
  const c = { id: 'cmp-001', startsAt: 1000, endsAt: 2000 };
  const sales = [
    S({ id: 1, priceUsd: 500 }),
    S({ id: 2, priceUsd: 700, campaignId: null, soldAt: 1600 }),            // in the window, not attributed: "other"
    S({ id: 3, priceUsd: 300, campaignId: 'cmp-002', soldAt: 1700 }),       // another campaign's: "other" for this one
    S({ id: 4, priceUsd: 900, campaignId: null, soldAt: 2500 }),            // outside the window
    S({ id: 5, priceUsd: 111, voidedAt: 7 }),                               // voided
  ];
  const noSpend = campaignMetrics(c, { sales, spend: [], registrations: 4, clicks: 9 });
  assert.deepEqual([noSpend.sales, noSpend.revenueUsd, noSpend.roas, noSpend.roasState, noSpend.registrations, noSpend.clicks], [1, 500, null, 'no_spend', 4, 9]);
  assert.deepEqual(noSpend.other, { sales: 2, revenueUsd: 1000 });
  const withSpend = campaignMetrics(c, { sales, spend: [X({ amountCents: 25000 }), X({ id: 2, campaignId: 'cmp-002', amountCents: 99999 })] });
  assert.equal(withSpend.spendUsd, 250);
  assert.equal(withSpend.roas, 2);
  assert.equal(campaignMetrics({ id: 'cmp-001', startsAt: null, endsAt: 2000 }, { sales, spend: [] }).other, null);
});

test('channelBreakdown: spend and attributed income per channel; sales with no channel are their own row and have no ROAS', () => {
  const sales = [S({ id: 1, channel: 'meta', priceUsd: 800 }), S({ id: 2, channel: 'meta', priceUsd: 200 }), S({ id: 3, channel: null, priceUsd: 400 }), S({ id: 4, channel: 'google', campaignId: 'cmp-002', priceUsd: 50 })];
  const spend = [X({ channel: 'meta', amountCents: 20000 }), X({ id: 2, channel: 'print', amountCents: 5000 }), X({ id: 3, channel: 'meta', amountCents: 5000 })];
  const rows = channelBreakdown('cmp-001', { sales, spend });
  assert.deepEqual(rows.map((r) => r.channel), ['meta', 'print', 'unknown']);
  assert.deepEqual([rows[0].spendUsd, rows[0].sales, rows[0].revenueUsd, rows[0].roas, rows[0].roasState], [250, 2, 1000, 4, 'ok']);
  assert.deepEqual([rows[1].roas, rows[1].roasState], [0, 'ok']);
  assert.deepEqual([rows[2].revenueUsd, rows[2].roas, rows[2].roasState], [400, null, 'no_channel']);
  assert.deepEqual(channelBreakdown('cmp-009', { sales, spend }), []);
  const onlySales = channelBreakdown('cmp-001', { sales: [S({ channel: 'google' })], spend: [] });
  assert.deepEqual([onlySales[0].roas, onlySales[0].roasState], [null, 'no_spend']);
});

test('buildLog: a row per campaign, totals across them, and none of it divides by zero', () => {
  const campaigns = [{ id: 'cmp-002', startsAt: null, endsAt: null }, { id: 'cmp-001', startsAt: 1000, endsAt: 2000 }];
  const log = buildLog(campaigns, { sales: [S({ priceUsd: 800 })], spend: [X({ amountCents: 40000 })], registrations: { 'cmp-001': 3 }, clicks: { 'cmp-001': 5 } });
  assert.deepEqual(log.rows.map((r) => [r.id, r.sales, r.roas]), [['cmp-002', 0, null], ['cmp-001', 1, 2]]);
  assert.equal(log.totals.roas, 2);
  assert.deepEqual([log.totals.registrations, log.totals.clicks, log.totals.pending], [3, 5, 1]);
  assert.equal(buildLog([], { sales: [], spend: [] }).totals.roas, null);
});
