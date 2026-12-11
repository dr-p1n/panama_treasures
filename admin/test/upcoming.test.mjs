import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayHeading, timeLabel, upcomingByDay, WINDOW_DAYS } from '../public/admin/upcoming-format.js';

const H = 3_600_000;
const D = 24 * H;
// Monday 14 Dec 2026, 10:00 in Panama (UTC-5) = 15:00 UTC
const NOW = Date.UTC(2026, 11, 14, 15, 0);
const at = (days, hour, min = 0) => Date.UTC(2026, 11, 14 + days, hour + 5, min); // a Panama wall-clock time
const a = (id, slotStart, status = 'confirmed') => ({ id, slotStart, status, name: `N${id}`, kind: 'view', piece: '' });

test('timeLabel is the Panama wall clock', () => {
  assert.equal(timeLabel(at(0, 16, 30)), '16:30');
  assert.equal(timeLabel(at(0, 0, 5)), '00:05');
});

test('dayHeading says Hoy and Mañana, then the weekday and the date', () => {
  const key = (d) => Math.floor((at(d, 12) - 5 * H) / D);
  assert.equal(dayHeading(key(0), NOW), 'Hoy · lunes 14 dic');
  assert.equal(dayHeading(key(1), NOW), 'Mañana · martes 15 dic');
  assert.equal(dayHeading(key(2), NOW), 'Miércoles 16 dic');
});

test('upcomingByDay keeps waiting and confirmed ones that have not started, inside the window, grouped by day in time order', () => {
  const items = [
    a(1, at(0, 9)),                    // earlier today: already started
    a(2, at(0, 15)),
    a(3, at(0, 11), 'requested'),
    a(4, at(1, 9), 'cancelled'),       // not waiting or confirmed
    a(5, at(13, 23, 30)),              // last day of 14 (today counts as day 1)
    a(6, at(14, 0, 30)),               // day 15: out
    a(7, at(2, 10), 'declined'),
  ];
  const out = upcomingByDay(items, { now: NOW, days: WINDOW_DAYS.escritorio });
  assert.deepEqual(out.map((d) => d.items.map((x) => x.id)), [[3, 2], [5]]);
  assert.equal(out[0].heading, 'Hoy · lunes 14 dic');
  const four = upcomingByDay([...items, a(8, at(27, 12)), a(9, at(28, 12))], { now: NOW, days: WINDOW_DAYS.citas });
  assert.deepEqual(four.flatMap((d) => d.items.map((x) => x.id)), [3, 2, 5, 6, 8]);
});

test('upcomingByDay on nothing is an empty list', () => {
  assert.deepEqual(upcomingByDay(null, { now: NOW, days: 14 }), []);
  assert.deepEqual(upcomingByDay([], { now: NOW, days: 28 }), []);
});
