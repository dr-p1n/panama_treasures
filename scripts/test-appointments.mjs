// Gate for the public side of appointments: the hours grid (Panama time), which slots can be asked for, what a visitor may type,
// storing a request and every limit, against a real SQLite with every migration applied (the schema D1 has). No Next, no network.
//   A  the grid; B  requestable slots; C  validation; D  free slots are live (2 confirmed = gone);
//   E  storing, repeats, honeypot; F  the limits (slot, person, minute); G  failures never leak, nothing identifying is stored.
//
//   node --test scripts/test-appointments.mjs        # npm run test:appointments
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { REPO } from './content-modules.mjs';
import {
  ACTIVE_PER_PERSON, CAPACITY, CONSENT_VERSION, HORIZON_DAYS, LEAD_HOURS, PENDING_PER_SLOT, RATE_PER_MINUTE,
  gridSlots, handleAppointment, handleSlots, isRequestableSlot, parseAppointment, requestableSlots,
} from '../src/lib/appointment-logic.ts';

const pan = (y, m, d, h = 0) => Date.UTC(y, m - 1, d, h + 5); // Panama time -> unix ms
const NOW = pan(2026, 11, 16, 9); // Monday 2026-11-16 09:00 Panama
const hh = (ms) => new Date(ms - 5 * 3_600_000).toISOString().slice(0, 16).replace('T', ' ');

function newDb() {
  const raw = new DatabaseSync(':memory:');
  for (const f of readdirSync(join(REPO, 'migrations')).sort()) raw.exec(readFileSync(join(REPO, 'migrations', f), 'utf8'));
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    run: async () => { const r = raw.prepare(sql).run(...args); return { meta: { changes: Number(r.changes) } }; },
    first: async () => raw.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: raw.prepare(sql).all(...args).map((r) => ({ ...r })) }),
  });
  return { prepare: (sql) => stmt(sql), raw };
}
const body = (over = {}) => ({ kind: 'view', piece: '', slot: pan(2026, 11, 18, 11), name: 'Ana Pérez', whatsapp: '+507 6123-4567', consent: true, lang: 'es', ...over });
const rows = (db) => db.raw.prepare('SELECT * FROM appointments ORDER BY id').all().map((r) => ({ ...r }));
const confirm = (db, id) => db.raw.prepare(`UPDATE appointments SET status = 'confirmed' WHERE id = ?`).run(id);

test('A: the grid follows the hours: Mon-Fri 10-17, Sat 10-15, Sunday closed, hourly, Panama time', () => {
  const mon = gridSlots(pan(2026, 11, 16, 0), pan(2026, 11, 17, 0)).map(hh);
  assert.deepEqual(mon, ['2026-11-16 10:00', '2026-11-16 11:00', '2026-11-16 12:00', '2026-11-16 13:00', '2026-11-16 14:00', '2026-11-16 15:00', '2026-11-16 16:00']);
  assert.deepEqual(gridSlots(pan(2026, 11, 21, 0), pan(2026, 11, 22, 0)).map(hh), ['2026-11-21 10:00', '2026-11-21 11:00', '2026-11-21 12:00', '2026-11-21 13:00', '2026-11-21 14:00']);
  assert.deepEqual(gridSlots(pan(2026, 11, 22, 0), pan(2026, 11, 23, 0)), []); // Sunday
  assert.equal(gridSlots(pan(2026, 11, 16, 0), pan(2026, 11, 23, 0)).length, 7 * 5 + 5);
  // a query that starts mid-day does not skip the rest of that day
  assert.equal(gridSlots(pan(2026, 11, 16, 14), pan(2026, 11, 17, 0)).length, 3);
});

test('A2: 25 December is closed even on a weekday, and the server rejects it', () => {
  const now = pan(2026, 12, 22, 9);
  assert.deepEqual(gridSlots(pan(2026, 12, 25, 0), pan(2026, 12, 26, 0)), []); // Friday
  assert.equal(gridSlots(pan(2026, 12, 24, 0), pan(2026, 12, 25, 0)).length, 7);
  assert.equal(isRequestableSlot(pan(2026, 12, 25, 11), now), false);
  assert.ok(requestableSlots(now).every((s) => !hh(s).startsWith('2026-12-25')));
  assert.equal(parseAppointment(body({ slot: pan(2026, 12, 25, 11) }), now).fields.slot, 'invalid');
});

test('B: a request must be on the grid, at least the lead time ahead and inside the horizon', () => {
  assert.equal(isRequestableSlot(pan(2026, 11, 16, 16), NOW), false); // 7 h ahead: inside the 12 h lead time
  const slots = requestableSlots(NOW);
  assert.ok(slots.every((s) => s >= NOW + LEAD_HOURS * 3_600_000 && s < NOW + HORIZON_DAYS * 86_400_000));
  assert.equal(slots[0], pan(2026, 11, 17, 10)); // 09:00 Mon + 12 h = 21:00 Mon, the first open slot after is Tue 10:00
  assert.equal(isRequestableSlot(pan(2026, 11, 18, 11) + 1, NOW), false); // not on the hour
  assert.equal(isRequestableSlot(pan(2026, 11, 22, 11), NOW), false); // Sunday
  assert.equal(isRequestableSlot(pan(2026, 11, 18, 17), NOW), false); // closing time is not a start
  assert.equal(isRequestableSlot(pan(2027, 3, 1, 11), NOW), false); // beyond the horizon
  assert.equal(isRequestableSlot('x', NOW), false);
});

test('C: what a visitor may type', () => {
  const ok = parseAppointment(body({ email: '', message: '  hola  ' }), NOW);
  assert.equal(ok.ok, true);
  assert.equal(ok.value.whatsapp, '5076123' + '4567');
  assert.equal(ok.value.message, 'hola');
  const bad = parseAppointment({ kind: 'x', slot: 5, name: 'A', whatsapp: '12', consent: false, email: 'nope' }, NOW);
  assert.deepEqual(Object.keys(bad.fields).sort(), ['consent', 'email', 'kind', 'name', 'slot', 'whatsapp']);
  assert.equal(parseAppointment(body({ piece: 'Bad Slug!' }), NOW).fields.piece, 'invalid');
  assert.equal(parseAppointment(body({ kind: 'sell', piece: 'Mi Rolex <b>' }), NOW).ok, true);
  assert.equal(parseAppointment(null, NOW).ok, false);
});

test('D: free slots are live; two confirmed take a slot away, requests do not', async () => {
  const db = newDb();
  const slot = pan(2026, 11, 18, 11);
  let res = await handleSlots({ db, now: NOW });
  assert.equal(res.status, 200);
  assert.equal(res.body.slots.find((s) => s.start === slot).free, CAPACITY);
  await handleAppointment({ body: body(), db, now: NOW });
  await handleAppointment({ body: body({ whatsapp: '50761000001' }), db, now: NOW });
  res = await handleSlots({ db, now: NOW });
  assert.equal(res.body.slots.find((s) => s.start === slot).free, CAPACITY); // requested only
  confirm(db, 1);
  res = await handleSlots({ db, now: NOW });
  assert.equal(res.body.slots.find((s) => s.start === slot).free, 1);
  confirm(db, 2);
  res = await handleSlots({ db, now: NOW });
  assert.equal(res.body.slots.find((s) => s.start === slot), undefined);
  assert.equal((await handleSlots({ db: undefined, now: NOW })).status, 503);
});

test('E: storing, a repeat is a quiet success, a honeypot stores nothing, a full slot is refused', async () => {
  const db = newDb();
  assert.deepEqual((await handleAppointment({ body: body(), db, now: NOW })).body, { ok: true });
  const r = rows(db)[0];
  assert.equal(r.status, 'requested');
  assert.equal(r.consent_version, CONSENT_VERSION);
  assert.equal(r.slot_start, pan(2026, 11, 18, 11));
  assert.equal(r.whatsapp, '50761234567');
  assert.equal((await handleAppointment({ body: body(), db, now: NOW + 1000 })).status, 200); // same person, same slot
  assert.equal(rows(db).length, 1);
  assert.equal((await handleAppointment({ body: body({ website: 'http://spam' }), db, now: NOW })).status, 200);
  assert.equal(rows(db).length, 1);
  assert.equal((await handleAppointment({ body: body({ name: '' }), db, now: NOW })).status, 400);
  // two confirmed fill the slot: a third person is told so
  await handleAppointment({ body: body({ whatsapp: '50761000001' }), db, now: NOW + 2000 });
  confirm(db, 1); confirm(db, 2);
  const full = await handleAppointment({ body: body({ whatsapp: '50761000002' }), db, now: NOW + 3000 });
  assert.equal(full.status, 409);
  assert.equal(full.body.error, 'slot_full');
});

test('F: the limits sit inside the insert (slot open requests, a person\'s open requests, the minute)', async () => {
  const db = newDb();
  const slot = pan(2026, 11, 18, 12);
  for (let i = 0; i < PENDING_PER_SLOT; i++) assert.equal((await handleAppointment({ body: body({ slot, whatsapp: `5076200${String(i).padStart(4, '0')}` }), db, now: NOW + i * 61_000 })).status, 200);
  assert.equal(rows(db).length, PENDING_PER_SLOT);
  assert.equal((await handleAppointment({ body: body({ slot, whatsapp: '50762999999' }), db, now: NOW + 10_000_000 })).status, 429);
  // one person, at most ACTIVE_PER_PERSON open requests
  const p = newDb();
  const days = [pan(2026, 11, 18, 10), pan(2026, 11, 19, 10), pan(2026, 11, 20, 10), pan(2026, 11, 24, 10)];
  const codes = [];
  for (let i = 0; i < days.length; i++) codes.push((await handleAppointment({ body: body({ slot: days[i] }), db: p, now: NOW + i * 61_000 })).status);
  assert.deepEqual(codes, [200, 200, 200, 429]);
  assert.equal(ACTIVE_PER_PERSON, 3);
  // the minute's cap
  const m = newDb();
  const out = [];
  for (let i = 0; i < RATE_PER_MINUTE + 1; i++) out.push((await handleAppointment({ body: body({ slot: pan(2026, 11, 17 + (i % 10 > 4 ? 6 : 0) + (i % 5), 10 + Math.floor(i / 10)), whatsapp: `5076300${String(i).padStart(4, '0')}` }), db: m, now: NOW + i })).status);
  assert.equal(out.filter((s) => s === 200).length, RATE_PER_MINUTE);
  assert.equal(out.at(-1), 429);
});

test('G: a database failure never leaks, and nothing identifying is stored', async () => {
  const broken = { prepare: () => ({ bind: () => ({ run: async () => { throw new Error('D1 down: secret detail'); }, first: async () => { throw new Error('x'); }, all: async () => { throw new Error('x'); } }) }) };
  const res = await handleAppointment({ body: body(), db: broken, now: NOW });
  assert.equal(res.status, 503);
  assert.ok(!JSON.stringify(res.body).includes('secret'));
  assert.equal((await handleSlots({ db: broken, now: NOW })).status, 503);
  const db = newDb();
  const cols = db.raw.prepare('PRAGMA table_info(appointments)').all().map((c) => c.name);
  assert.ok(!cols.some((c) => /ip|agent|browser|cookie/i.test(c)), cols.join());
});
