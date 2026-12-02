import test from 'node:test';
import assert from 'node:assert/strict';
import { axisTicks, salesDays, brandRows, brandSummary, columnHeights, dailyCounts, labelDays, monthName, salesFigures, salesSummary, segments, unsoldSummary, unsoldTotals } from '../public/admin/charts-format.js';

const panama = (iso) => Date.parse(`${iso}-05:00`); // a wall-clock time in Panama

test('dailyCounts: one count per day of the whole current month in Panama time; days still to come are 0', () => {
  const now = panama('2026-11-20T10:00:00');
  const m = dailyCounts([panama('2026-11-01T00:00:00'), panama('2026-11-01T23:59:59'), panama('2026-11-20T09:00:00'), panama('2026-11-19T23:30:00')], now);
  assert.equal(m.monthStart, panama('2026-11-01T00:00:00'));
  assert.equal(m.days.length, 30);                         // November
  assert.equal(m.today, 19);                               // the 20th, 0-based
  assert.deepEqual([m.days[0], m.days[18], m.days[19]], [2, 1, 1]);
  assert.ok(m.days.slice(20).every((n) => n === 0));
  assert.equal(dailyCounts([], panama('2026-02-10T10:00:00')).days.length, 28);
  assert.equal(dailyCounts([], panama('2028-02-10T10:00:00')).days.length, 29);   // leap year
  assert.equal(dailyCounts([], panama('2026-12-01T10:00:00')).days.length, 31);
});

test('dailyCounts: the day changes at midnight in Panama, not in UTC; other months, the future and bad values are left out', () => {
  const now = panama('2026-11-20T10:00:00');
  // 22:00 Panama on the 19th is already the 20th in UTC: it must stay on the 19th
  const late = dailyCounts([Date.parse('2026-11-20T03:00:00Z')], now);
  assert.equal(late.days[18], 1);
  assert.equal(late.days[19], 0);
  const out = dailyCounts([panama('2026-10-31T23:59:59'), panama('2026-11-21T09:00:00'), NaN, null, undefined, 'x'], now);
  assert.equal(out.days.reduce((t, n) => t + n, 0), 0);
  // the first day of a month starts at 00:00 Panama = 05:00 UTC
  assert.equal(new Date(out.monthStart).toISOString(), '2026-11-01T05:00:00.000Z');
});

test('salesFigures: today, the month and the best day (the first on a tie); nothing sold gives no best day', () => {
  const sold = dailyCounts([panama('2026-11-03T10:00:00'), panama('2026-11-03T12:00:00'), panama('2026-11-07T10:00:00'), panama('2026-11-07T11:00:00'), panama('2026-11-20T09:00:00')], panama('2026-11-20T10:00:00'));
  assert.deepEqual(salesFigures(sold), { today: 1, month: 5, best: { day: 3, n: 2 }, monthStart: sold.monthStart });
  assert.equal(salesFigures(dailyCounts([], panama('2026-11-20T10:00:00'))).best, null);
});

test('labelDays: 1, 5, 10, 15, 20, 25 and the last day, plus today; a regular number next to today is dropped so they never touch', () => {
  const days = (length, today) => [...labelDays(length, today)].sort((a, b) => a - b);
  assert.deepEqual(days(30, 0), [1, 5, 10, 15, 20, 25, 30]);   // today is day 1, already a label
  assert.deepEqual(days(30, 19), [1, 5, 10, 15, 20, 25, 30]);  // today is day 20, already a label
  assert.deepEqual(days(30, 20), [1, 5, 10, 15, 21, 25, 30]);  // today is day 21: 20 is dropped, 21 shown
  assert.deepEqual(days(30, 5), [1, 6, 10, 15, 20, 25, 30]);   // today is day 6: 5 is dropped
  assert.deepEqual(days(28, 27), [1, 5, 10, 15, 20, 25, 28]);  // February, today is the last day (28)
  assert.deepEqual(days(31, 12), [1, 5, 10, 13, 15, 20, 25, 31]); // today is day 13: only its neighbours go, 15 is two days away and stays
});

test('columnHeights: the tallest day is 100, a day with no sale is exactly 0, all zeros stay zeros', () => {
  assert.deepEqual(columnHeights([0, 2, 4]), [0, 50, 100]);
  assert.deepEqual(columnHeights([0, 0]), [0, 0]);
});

test('salesSummary and monthName say it in words: today, the month, the best day, and when nothing was sold', () => {
  const now = panama('2026-11-20T10:00:00');
  assert.equal(monthName(panama('2026-12-01T10:00:00')), 'diciembre');
  const sold = dailyCounts([panama('2026-11-03T10:00:00'), panama('2026-11-03T12:00:00'), panama('2026-11-20T09:00:00')], now);
  assert.equal(salesSummary(sold), 'Hoy: 1 pieza vendida. En noviembre: 3 piezas. El mejor día: el 3, con 2.');
  const none = dailyCounts([panama('2026-11-03T10:00:00')], now);
  assert.equal(salesSummary(none), 'Hoy todavía no se ha vendido nada. En noviembre: 1 pieza. El mejor día: el 3, con 1.');
  assert.equal(salesSummary(dailyCounts([], now)), 'Todavía no se ha marcado ninguna pieza como vendida en noviembre.');
});

test('brandRows: one row per brand with its statuses, biggest first, ties by name; bad rows are ignored', () => {
  const rows = brandRows([
    { brand: 'Rolex', status: 'Available', n: 3 }, { brand: 'Rolex', status: 'Sold', n: 2 }, { brand: 'Omega', status: 'Reserved', n: 5 },
    { brand: 'Cartier', status: 'Available', n: 5 }, { brand: '', status: 'Available', n: 1 },
    { brand: 'X', status: 'Weird', n: 4 }, { brand: 'Y', status: 'Available', n: 0 }, { brand: 'Z', status: 'Available', n: 'a' },
  ]);
  assert.deepEqual(rows.map((r) => [r.brand, r.total]), [['Cartier', 5], ['Omega', 5], ['Rolex', 5], ['Sin marca', 1]]);
  assert.deepEqual(rows.find((r) => r.brand === 'Rolex'), { brand: 'Rolex', available: 3, reserved: 0, sold: 2, total: 5, unsold: 3 });
  assert.equal(rows.find((r) => r.brand === 'Omega').unsold, 5);
  assert.deepEqual(brandRows([]), []);
  assert.deepEqual(brandRows(null), []);
});

test('brandRows: every brand is kept, however many there are (no "Otras" row), and the totals add up', () => {
  const rows = brandRows(Array.from({ length: 40 }, (_, i) => ({ brand: `M${String(i).padStart(2, '0')}`, status: 'Available', n: 1 + (i % 5) })));
  assert.equal(rows.length, 40);
  assert.ok(rows.every((r) => r.brand && !('others' in r)));
  assert.equal(rows.reduce((t, r) => t + r.total, 0), Array.from({ length: 40 }, (_, i) => 1 + (i % 5)).reduce((a, b) => a + b, 0));
  assert.ok(rows.every((r, i) => i === 0 || rows[i - 1].total >= r.total));
});

test('segments: the three parts of a bar line up and add up to its share of the longest', () => {
  assert.deepEqual(segments({ available: 2, reserved: 1, sold: 1, total: 4 }, 8), { available: [0, 25], reserved: [25, 12.5], sold: [37.5, 12.5] });
  assert.deepEqual(segments({ available: 0, reserved: 0, sold: 0, total: 0 }, 0), { available: [0, 0], reserved: [0, 0], sold: [0, 0] });
});

test('brandSummary: what is not sold comes first, singular and plural, and nothing to show', () => {
  assert.equal(brandSummary([]), 'Todavía no hay relojes para mostrar.');
  assert.equal(brandSummary(brandRows([{ brand: 'Rolex', status: 'Available', n: 1 }])), '1 reloj en 1 marca: 1 sin vender y 0 vendidos. La marca con más: Rolex, con 1.');
  const many = brandRows([{ brand: 'Rolex', status: 'Available', n: 3 }, { brand: 'Rolex', status: 'Reserved', n: 1 }, { brand: 'Omega', status: 'Sold', n: 2 }]);
  assert.equal(brandSummary(many), '6 relojes en 2 marcas: 4 sin vender (3 disponibles y 1 reservado) y 2 vendidos. La marca con más: Rolex, con 4.');
});

test('unsoldTotals and unsoldSummary: what is not sold, watches and jewelry together; wrong or missing numbers are 0', () => {
  assert.deepEqual(unsoldTotals({ available: 91, reserved: 5, sold: 6 }, { available: 4, reserved: 0, sold: 1 }), { available: 95, reserved: 5, total: 100 });
  assert.deepEqual(unsoldTotals({ available: 'x', reserved: -2 }, undefined, null), { available: 0, reserved: 0, total: 0 });
  assert.equal(unsoldSummary({ available: 95, reserved: 5, total: 100 }), 'Sin vender hoy: 100 piezas (95 disponibles y 5 reservadas).');
  assert.equal(unsoldSummary({ available: 1, reserved: 0, total: 1 }), 'Sin vender hoy: 1 pieza.');
  assert.equal(unsoldSummary({ available: 0, reserved: 0, total: 0 }), 'Hoy no queda ninguna pieza sin vender.');
});

test('axisTicks: whole pieces only, at most five lines, the top at or above the tallest column', () => {
  assert.deepEqual(axisTicks(0), { top: 1, ticks: [0, 1] });
  assert.deepEqual(axisTicks(3), { top: 3, ticks: [0, 1, 2, 3] });
  assert.deepEqual(axisTicks(9), { top: 10, ticks: [0, 5, 10] });
  assert.deepEqual(axisTicks(20), { top: 20, ticks: [0, 5, 10, 15, 20] });
  for (const max of [0, 1, 2, 4, 5, 7, 13, 37, 101, 999]) {
    const { top, ticks } = axisTicks(max);
    assert.ok(ticks.length <= 5 && ticks[0] === 0 && ticks.at(-1) === top && top >= max, `max ${max}`);
    assert.ok(ticks.every((v, i) => Number.isInteger(v) && (i === 0 || v > ticks[i - 1])));
  }
  assert.deepEqual(axisTicks(NaN), { top: 1, ticks: [0, 1] });
});

test('columnHeights can be scaled to the top of the axis; salesDays lists only days with sales up to today', () => {
  assert.deepEqual(columnHeights([0, 2, 4], 8), [0, 25, 50]);
  assert.deepEqual(columnHeights([0, 2, 4]), [0, 50, 100]);
  assert.deepEqual(columnHeights([0, 0]), [0, 0]);
  assert.deepEqual(salesDays({ today: 2, days: [0, 3, 0, 0, 1] }), [{ day: 2, n: 3 }]); // day 5 is still to come
});
