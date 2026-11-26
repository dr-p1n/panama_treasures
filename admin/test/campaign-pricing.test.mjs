import test from 'node:test';
import assert from 'node:assert/strict';
import { BIG_CHANGE_PCT, applyPlan, clearPrices, discountedPrice, inventoryRows, parsePercent, percentOff, planDiscount } from '../public/admin/campaign-pricing.js';

const rows = [
  { itemId: 'pt-001', label: 'Rolex Submariner', catalogPriceUsd: 12000, priceUsd: null, wasPriceUsd: null, status: 'Available' },
  { itemId: 'pt-002', label: 'Omega Speedmaster', catalogPriceUsd: 5555, priceUsd: 5000, wasPriceUsd: 6000, status: 'Available' },
  { itemId: 'pt-003', label: 'Tudor Black Bay', catalogPriceUsd: 3000, priceUsd: null, wasPriceUsd: null, status: 'Sold' },
  { itemId: 'pt-004', label: 'Casio sin precio', catalogPriceUsd: null, priceUsd: null, wasPriceUsd: null, status: 'Available' },
];

test('the percentage: a plain number or with %, a comma decimal, between 1 and 90, nothing else', () => {
  assert.equal(parsePercent('20'), 20);
  assert.equal(parsePercent(' 20 % '), 20);
  assert.equal(parsePercent('12,5'), 12.5);
  for (const bad of ['', '0', '91', '100', '-5', 'mucho', '1.25', '20 por ciento']) assert.equal(parsePercent(bad), null, bad);
});

test('the campaign price is the catalog price less the percentage, to a whole dollar', () => {
  assert.equal(discountedPrice(12000, 20), 9600);
  assert.equal(discountedPrice(5555, 10), 5000); // 4999.5 rounds up
  assert.equal(discountedPrice(999, 15), 849);
  assert.equal(discountedPrice(null, 20), null);
  assert.equal(discountedPrice(0, 20), null);
  assert.equal(percentOff(12000, 9600), 20);
  assert.equal(percentOff(12000, 12000), 0);
  assert.equal(percentOff(12000, 13000), 0);
  assert.equal(percentOff(12000, null), 0);
});

test('the preview covers only the marked pieces and skips sold ones and ones with no catalog price, saying why', () => {
  const plan = planDiscount(rows, ['pt-001', 'pt-003', 'pt-004'], 20);
  assert.deepEqual(plan.map((p) => p.itemId), ['pt-001', 'pt-003', 'pt-004']);
  assert.deepEqual(plan[0], { itemId: 'pt-001', label: 'Rolex Submariner', catalogPriceUsd: 12000, before: null, priceUsd: 9600, offPct: 20, big: false });
  assert.equal(plan[1].skipped, 'vendida');
  assert.equal(plan[2].skipped, 'sin precio en el catálogo');
  assert.deepEqual(planDiscount(rows, [], 20), []);
});

test(`over ${BIG_CHANGE_PCT}% is flagged as big, at ${BIG_CHANGE_PCT}% it is not`, () => {
  assert.equal(planDiscount(rows, ['pt-001'], 30)[0].big, false);
  assert.equal(planDiscount(rows, ['pt-001'], 31)[0].big, true);
  assert.equal(planDiscount(rows, ['pt-001'], 50)[0].big, true);
});

test('applying sets the price on the planned rows only and clears any hand-typed previous price (the catalog price is the original)', () => {
  const out = applyPlan(rows, planDiscount(rows, ['pt-001', 'pt-002', 'pt-003'], 10));
  assert.equal(out[0].priceUsd, 10800);
  assert.equal(out[1].priceUsd, 5000);
  assert.equal(out[1].wasPriceUsd, null);
  assert.equal(out[2].priceUsd, null); // sold: untouched
  assert.deepEqual(out[3], rows[3]);
  assert.equal(rows[0].priceUsd, null); // the input is not mutated
});

test('clearing returns the marked rows to the catalog price', () => {
  const out = clearPrices(rows, ['pt-002']);
  assert.equal(out[1].priceUsd, null);
  assert.equal(out[1].wasPriceUsd, null);
  assert.equal(out[0], rows[0]);
});

test('the inventory becomes campaign rows: only available, on-site pieces with a price, by brand and model, none already in', () => {
  const inv = [
    { id: 'pt-010', brand: 'Rolex', model: 'Datejust', label: 'Rolex Datejust', priceUsd: 9000, status: 'Available', off: false },
    { id: 'pt-011', brand: 'Audemars Piguet', model: 'Royal Oak', label: 'Audemars Piguet Royal Oak', priceUsd: 40000, status: 'Available', off: false },
    { id: 'pt-012', brand: 'Omega', model: 'Seamaster', label: 'Omega Seamaster', priceUsd: 4000, status: 'Sold', off: false },
    { id: 'pt-013', brand: 'Omega', model: 'Speedmaster', label: 'Omega Speedmaster', priceUsd: 5000, status: 'Available', off: true },
    { id: 'pt-014', brand: 'Tudor', model: 'Pelagos', label: 'Tudor Pelagos', priceUsd: null, status: 'Available', off: false },
    { id: 'pt-015', brand: 'Cartier', model: 'Tank', label: 'Cartier Tank', priceUsd: 3000, status: 'Available', off: false },
  ];
  const out = inventoryRows(inv, ['pt-015']);
  assert.deepEqual(out.map((r) => r.itemId), ['pt-011', 'pt-010']);
  assert.deepEqual(out[0], { itemId: 'pt-011', priceUsd: null, wasPriceUsd: null, label: 'Audemars Piguet Royal Oak', catalogPriceUsd: 40000, status: 'Available', onSite: null });
});
