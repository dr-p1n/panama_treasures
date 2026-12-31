import test from 'node:test';
import assert from 'node:assert/strict';
import { amountFromText, dayText, moneyEventText, roasMeaning, roasText, salePromptText, salesText, todayPanama, usd, wholeFromText } from '../public/admin/campaign-log-format.js';

test('roasText: a multiple, or the sentence when there is no spend; never NaN or Infinity', () => {
  assert.equal(roasText(4.71, 'ok'), '4.71×');
  assert.equal(roasText(2, 'ok'), '2×');
  assert.equal(roasText(0, 'ok'), '0×');
  assert.equal(roasText(null, 'no_spend'), 'sin gasto registrado');
  assert.equal(roasText(null), 'sin gasto registrado');
  assert.equal(roasText(null, 'no_channel'), 'sin canal');
  assert.equal(roasText(1234.5, 'ok'), '1,234.5×');
});

test('roasMeaning says in words what the number means', () => {
  assert.equal(roasMeaning(null), '');
  assert.match(roasMeaning(2.5), /Por cada \$1 gastado entraron \$2\.50\./);
  assert.match(roasMeaning(0.4), /todavía no cubre el gasto/);
});

test('money and dates', () => {
  assert.equal(usd(1250), '$1,250');
  assert.equal(usd(45.5), '$45.50');
  assert.equal(usd(null), '$0');
  assert.equal(salesText(1), '1 venta');
  assert.equal(salesText(0), '0 ventas');
  assert.equal(todayPanama(Date.UTC(2026, 11, 17, 3, 0)), '2026-12-16', 'Panama is UTC-5: 03:00 UTC is still the 16th');
  assert.match(dayText('2026-12-16'), /16.*dic.*2026/);
  assert.equal(dayText('nope'), 'nope');
});

test('what the person types: dollars with cents for spend, whole dollars for a sale price', () => {
  assert.equal(amountFromText('45.50'), 45.5);
  assert.equal(amountFromText('$1,200'), 1200);
  assert.equal(amountFromText('12,5'), 12.5);
  for (const bad of ['', '0', '-3', 'abc', '1.234', '1e3']) assert.ok(Number.isNaN(amountFromText(bad)), bad);
  assert.equal(wholeFromText('6,800'), 6800);
  assert.equal(wholeFromText('0'), 0);
  for (const bad of ['', '12.5', '-1', 'x']) assert.ok(Number.isNaN(wholeFromText(bad)), bad);
});

test('moneyEventText: spend and sale lines in words', () => {
  const line = { id: 3, spentOn: '2026-12-01', channel: 'meta', amountUsd: 45.5, note: 'Reels' };
  assert.match(moneyEventText({ field: 'spend_added', new: line }), /anotó un gasto: 1 dic 2026 · Meta · \$45\.50 · Reels/);
  assert.match(moneyEventText({ field: 'spend_edited', old: line, new: { ...line, amountUsd: 50 } }), /\$45\.50.*→.*\$50/);
  assert.match(moneyEventText({ field: 'spend_deleted', old: line }), /borró un gasto/);
  assert.match(moneyEventText({ field: 'sale_recorded', new: { itemId: 'pt-001', priceUsd: 7000 } }), /PT-001.*\$7,000/);
  assert.match(moneyEventText({ field: 'sale_campaign', new: { itemId: 'pt-001', value: null } }), /quitó de la campaña/);
  assert.match(moneyEventText({ field: 'sale_channel', old: { itemId: 'pt-001', value: null }, new: { itemId: 'pt-001', value: 'google' } }), /sin canal → Google/);
  assert.equal(moneyEventText({ field: 'otra' }), 'otra');
});

test('salePromptText: names the campaign when one was proposed, says plainly when none was', () => {
  const base = { id: 1, itemId: 'pt-001', label: 'Rolex Datejust', listPriceUsd: 7000, priceUsd: 7000, suggestedCampaignId: 'cmp-001', suggestedTitle: 'Black Friday', campaignId: 'cmp-001' };
  const a = salePromptText(base);
  assert.match(a.intro, /Rolex Datejust: precio esperado \$7,000 \(precio de la campaña «Black Friday»\)/);
  assert.match(a.campaignLabel, /Black Friday/);
  const b = salePromptText({ ...base, suggestedCampaignId: null, suggestedTitle: null, campaignId: null });
  assert.match(b.intro, /precio de catálogo/);
  assert.equal(b.campaignLabel, '');
  assert.match(b.campaignHint, /no estaba en ninguna campaña/);
  assert.match(salePromptText({ ...base, campaignId: null }).campaignHint, /no cuenta para la campaña/);
});
