import test from 'node:test';
import assert from 'node:assert/strict';
import { cellText, dayDetail, monthGrid, monthLabel, panamaDay, panamaMonth, shiftMonth } from '../public/admin/calendar-format.js';

const H = 3_600_000;
// Panama is UTC-5: 2026-12-05 23:59 in Panama is 2026-12-06 04:59 UTC.
const panama = (y, m, d, h = 0, min = 0) => Date.UTC(y, m - 1, d, h, min) + 5 * H;
const DEC = { year: 2026, month: 11 };
const flat = (g) => g.flat().filter((c) => c.inMonth);

test('panamaMonth / shiftMonth: the month is read on the Panama clock, and the year rolls over', () => {
  assert.deepEqual(panamaMonth(panama(2026, 12, 1, 0, 30)), DEC);
  assert.deepEqual(panamaMonth(panama(2026, 11, 30, 23, 30)), { year: 2026, month: 10 }); // still November in Panama, already December in UTC
  assert.deepEqual(shiftMonth(DEC, 1), { year: 2027, month: 0 });
  assert.deepEqual(shiftMonth({ year: 2027, month: 0 }, -1), DEC);
  assert.equal(monthLabel(DEC), 'diciembre 2026');
});

test('monthGrid: December 2026 starts on a Tuesday (weeks start on Monday) and has 31 days in 5 weeks', () => {
  const g = monthGrid(DEC, { now: panama(2026, 12, 3, 12) });
  assert.equal(g.length, 5);
  assert.ok(g.every((w) => w.length === 7));
  assert.equal(g[0][0].inMonth, false); // Monday 30 Nov is not drawn
  assert.equal(g[0][1].day, 1);
  assert.equal(flat(g).length, 31);
  assert.deepEqual(flat(g).filter((c) => c.today).map((c) => c.day), [3]);
});

test('monthGrid: a campaign window marks start, middle and end days; the end is the last day it is live (23:59)', () => {
  const bf = { id: 'cmp-002', title: 'Black Friday Week', phase: 'live', startsAt: panama(2026, 11, 26), endsAt: panama(2026, 12, 5, 23, 59) };
  const dec = flat(monthGrid(DEC, { campaigns: [bf], now: panama(2026, 12, 3) }));
  const edge = (d) => dec.find((c) => c.day === d).campaigns[0]?.edge;
  assert.equal(edge(1), 'mid'); // it began in November
  assert.equal(edge(5), 'end');
  assert.equal(edge(6), undefined);
  const nov = flat(monthGrid({ year: 2026, month: 10 }, { campaigns: [bf], now: panama(2026, 12, 3) }));
  assert.equal(nov.find((c) => c.day === 26).campaigns[0].edge, 'start');
  assert.equal(nov.find((c) => c.day === 25).campaigns.length, 0);
});

test('monthGrid: a window ending at exactly midnight does not spill onto the next day; a one-day window is "both"', () => {
  const c = { id: 'a', title: 'A', phase: 'ready', startsAt: panama(2026, 12, 8), endsAt: panama(2026, 12, 9) };
  const cells = flat(monthGrid(DEC, { campaigns: [c] }));
  assert.deepEqual(cells.filter((x) => x.campaigns.length).map((x) => [x.day, x.campaigns[0].edge]), [[8, 'both']]);
});

test('monthGrid: appointments are counted on their Panama day, confirmed apart from requested; declined ones are ignored', () => {
  const ap = [
    { slotStart: panama(2026, 12, 4, 10), kind: 'sell', status: 'confirmed' },
    { slotStart: panama(2026, 12, 4, 15), kind: 'view', status: 'confirmed' },
    { slotStart: panama(2026, 12, 4, 16), kind: 'view', status: 'requested' },
    { slotStart: panama(2026, 12, 4, 17), kind: 'view', status: 'declined' },
    { slotStart: panama(2026, 12, 4, 23, 30), kind: 'sell', status: 'requested' }, // 04:30 UTC on the 5th, still the 4th in Panama
  ];
  const cells = flat(monthGrid(DEC, { appointments: ap }));
  assert.deepEqual(cells.find((c) => c.day === 4).appts, { confirmed: 2, requested: 2 });
  assert.deepEqual(cells.find((c) => c.day === 5).appts, { confirmed: 0, requested: 0 });
});

test('cellText: says it in words (screen readers); empty days only say the date; days outside the month say nothing', () => {
  const bf = { id: 'x', title: 'Black Friday Week', phase: 'live', startsAt: panama(2026, 11, 26), endsAt: panama(2026, 12, 5, 23, 59) };
  const ap = [{ slotStart: panama(2026, 12, 5, 11), kind: 'view', status: 'confirmed' }, { slotStart: panama(2026, 12, 5, 12), kind: 'view', status: 'requested' }];
  const g = monthGrid(DEC, { campaigns: [bf], appointments: ap });
  const c = (d) => flat(g).find((x) => x.day === d);
  assert.equal(cellText(c(5), DEC), '5 de diciembre: Black Friday Week termina; 1 cita confirmada; 1 cita por confirmar');
  assert.equal(cellText(c(20), DEC), '20 de diciembre');
  assert.equal(cellText(g[0][0], DEC), '');
});

test('panamaDay: 23:59 in Panama and 00:00 the next day are different days; both read on the same clock as the grid', () => {
  assert.equal(panamaDay(panama(2026, 12, 6)) - panamaDay(panama(2026, 12, 5, 23, 59)), 1);
});

test('dayDetail: the campaigns whose window covers the day (the end is exclusive) and the waiting or confirmed appointments of that day in time order', () => {
  const H = 3_600_000;
  const at = (day, hour) => Date.UTC(2026, 11, day, hour + 5); // Panama wall clock
  const campaigns = [
    { id: 'a', title: 'Solsticio', phase: 'upcoming', startsAt: at(10, 0), endsAt: at(15, 0) }, // 10 to 14 Dec (ends at 00:00 of the 15th)
    { id: 'b', title: 'Sin fechas', phase: 'draft', startsAt: null, endsAt: null },
  ];
  const appointments = [
    { slotStart: at(14, 16), status: 'confirmed', name: 'B' },
    { slotStart: at(14, 9), status: 'requested', name: 'A' },
    { slotStart: at(14, 11), status: 'cancelled', name: 'X' },
    { slotStart: at(15, 9), status: 'confirmed', name: 'Mañana' },
  ];
  const key = (d) => Math.floor((at(d, 12) - 5 * H) / (24 * H));
  const d14 = dayDetail(key(14), { campaigns, appointments });
  assert.deepEqual(d14.campaigns.map((c) => [c.id, c.edge]), [['a', 'end']]);
  assert.deepEqual(d14.appts.map((a) => a.name), ['A', 'B']);
  assert.deepEqual(dayDetail(key(10), { campaigns, appointments }).campaigns.map((c) => c.edge), ['start']);
  assert.deepEqual(dayDetail(key(12), { campaigns }).campaigns.map((c) => c.edge), ['mid']);
  const d15 = dayDetail(key(15), { campaigns, appointments });
  assert.deepEqual([d15.campaigns.length, d15.appts.map((a) => a.name)], [0, ['Mañana']]);
  assert.deepEqual(dayDetail(key(20), {}), { campaigns: [], appts: [] });
});
