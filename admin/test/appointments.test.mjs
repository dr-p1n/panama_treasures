import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { parseAppointmentPatch, presentAppointment } from '../src/lib/appointments.js';
import { CAPACITY as SITE_CAPACITY, gridSlots } from '../../src/lib/appointment-logic.ts';
import { SLOT_CAPACITY, daySlots, slotsWithRoom } from '../public/admin/appointment-slots.js';
import { panamaDay } from '../public/admin/calendar-format.js';
import { memoryDb } from './helpers.mjs';

const FUTURE = Date.now() + 5 * 86_400_000;
const call = (db, email, path, init = {}) => worker.fetch(
  new Request(`http://localhost:8788${path}`, { ...init, headers: { 'X-Dev-Email': email, 'X-Requested-With': 'admin', ...(init.headers || {}) } }),
  { DEV_ADMIN_EMAIL: 'owner@localhost', DB: db },
);
const send = (db, email, method, path, body) => call(db, email, path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const A = '/admin/api/leads/appointments';

function fixture() {
  const db = memoryDb();
  db.raw.exec(`INSERT INTO admin_users (email, role) VALUES ('sales@x.com','sales'), ('ed@x.com','editor'), ('boss@x.com','owner')`);
  const add = db.raw.prepare(`INSERT INTO appointments (kind, piece, slot_start, name, whatsapp, email, message, lang, consent_at, consent_version, created_at, status)
    VALUES (?, ?, ?, ?, ?, '', '', 'es', 1, 'v1', ?, ?)`);
  add.run('view', 'rolex-datejust-116200', FUTURE, 'Ana Pérez', '50761000001', 1, 'requested');
  add.run('view', '', FUTURE, 'Luis Gómez', '50761000002', 2, 'requested');
  add.run('sell', 'Mi Omega', FUTURE, '=HYPERLINK("x")', '50761000003', 3, 'requested');
  add.run('view', '', FUTURE + 3_600_000, 'Otra Persona', '50761000004', 4, 'requested');
  return db;
}
const events = (db) => db.raw.prepare(`SELECT appointment_id, field, old_value, new_value, actor FROM appointment_events ORDER BY id`).all().map((r) => ({ ...r }));

test('owner and sales see the board; the editor never does', async () => {
  const db = fixture();
  assert.equal((await call(db, 'ed@x.com', A)).status, 403);
  for (const who of ['sales@x.com', 'boss@x.com']) {
    const out = await (await call(db, who, A)).json();
    assert.equal(out.appointments.length, 4);
    assert.equal(out.counts.requested, 4);
    assert.equal(out.capacity, 2);
  }
  assert.equal((await send(db, 'ed@x.com', 'PATCH', `${A}/1`, { status: 'confirmed' })).status, 403);
});

test('confirming is capped at 2 per slot, in the statement itself; a decline frees the place', async () => {
  const db = fixture();
  assert.equal((await send(db, 'sales@x.com', 'PATCH', `${A}/1`, { status: 'confirmed' })).status, 200);
  assert.equal((await send(db, 'sales@x.com', 'PATCH', `${A}/2`, { status: 'confirmed' })).status, 200);
  const third = await send(db, 'sales@x.com', 'PATCH', `${A}/3`, { status: 'confirmed' });
  assert.equal(third.status, 409);
  const body = await third.json();
  assert.equal(body.error, 'slot_full');
  assert.match(body.message, /2 citas confirmadas/);
  assert.equal(db.raw.prepare(`SELECT status FROM appointments WHERE id = 3`).get().status, 'requested');
  // another slot is unaffected
  assert.equal((await send(db, 'sales@x.com', 'PATCH', `${A}/4`, { status: 'confirmed' })).status, 200);
  // cancelling one confirmed makes room
  assert.equal((await send(db, 'sales@x.com', 'PATCH', `${A}/1`, { status: 'cancelled' })).status, 200);
  assert.equal((await send(db, 'sales@x.com', 'PATCH', `${A}/3`, { status: 'confirmed' })).status, 200);
});

test('a slot that already started cannot be confirmed; transitions follow the rules', async () => {
  const db = fixture();
  db.raw.prepare(`UPDATE appointments SET slot_start = ? WHERE id = 1`).run(Date.now() - 3_600_000);
  const res = await send(db, 'sales@x.com', 'PATCH', `${A}/1`, { status: 'confirmed' });
  assert.equal(res.status, 409);
  assert.equal((await res.json()).error, 'slot_past');
  assert.equal((await send(db, 'sales@x.com', 'PATCH', `${A}/2`, { status: 'done' })).status, 409); // requested -> done is not a move
  await send(db, 'sales@x.com', 'PATCH', `${A}/2`, { status: 'declined' });
  assert.equal((await send(db, 'sales@x.com', 'PATCH', `${A}/2`, { status: 'requested' })).status, 200); // undo
  assert.equal(db.raw.prepare(`SELECT handled_by FROM appointments WHERE id = 2`).get().handled_by, null);
  assert.equal((await send(db, 'sales@x.com', 'PATCH', `${A}/999`, { status: 'declined' })).status, 404);
});

test('a quote is recorded on a sell appointment only, and the event holds no name or number', async () => {
  const db = fixture();
  const ok = await send(db, 'sales@x.com', 'PATCH', `${A}/3`, { quote: { usd: 2400, validUntil: '2026-12-31T17:00', note: 'sujeto a revisión' } });
  assert.equal(ok.status, 200);
  const { appointment } = await ok.json();
  assert.equal(appointment.quote.usd, 2400);
  assert.equal(appointment.quote.by, 'sales@x.com');
  assert.equal((await send(db, 'sales@x.com', 'PATCH', `${A}/1`, { quote: { usd: 100 } })).status, 400);
  assert.equal((await send(db, 'sales@x.com', 'PATCH', `${A}/3`, { quote: { usd: -5 } })).status, 400);
  const log = JSON.stringify(events(db));
  assert.ok(log.includes('"quote"'));
  for (const secret of ['50761000003', 'HYPERLINK', 'Pérez', 'Mi Omega']) assert.ok(!log.includes(secret), secret);
});

test('delete (ARCO) removes the row and keeps only its id in the history; a write needs the header', async () => {
  const db = fixture();
  const res = await call(db, 'sales@x.com', `${A}/1`, { method: 'DELETE' });
  assert.equal(res.status, 200);
  assert.equal(db.raw.prepare(`SELECT COUNT(*) AS n FROM appointments`).get().n, 3);
  assert.deepEqual(events(db).map((e) => [e.appointment_id, e.field, e.new_value]), [[1, 'appointment_deleted', null]]);
  assert.equal((await call(db, 'sales@x.com', `${A}/2`, { method: 'DELETE' })).status, 200);
  const noHeader = await worker.fetch(new Request(`http://localhost:8788${A}/3`, { method: 'DELETE', headers: { 'X-Dev-Email': 'sales@x.com' } }), { DEV_ADMIN_EMAIL: 'owner@localhost', DB: db });
  assert.equal(noHeader.status, 403);
});

test('parseAppointmentPatch only takes a status and a quote; presentAppointment hides nothing the board needs', () => {
  assert.equal(parseAppointmentPatch({ status: 'confirmed' }).status, 'confirmed');
  assert.equal(parseAppointmentPatch({ status: 'nope' }).err.status, 400);
  assert.equal(parseAppointmentPatch({ name: 'x' }).err.fields.name, 'unknown');
  assert.equal(parseAppointmentPatch({}).err.fields.body, 'empty');
  assert.equal(parseAppointmentPatch({ quote: { note: '' } }).err.fields.usd, 'required');
  assert.equal(parseAppointmentPatch({ quote: { usd: 100, validUntil: 'mañana' } }).err.fields.validUntil, 'invalid');
  const p = presentAppointment({ id: 1, kind: 'sell', piece: 'x', slot_start: 5, name: 'N', whatsapp: '1', email: '', message: '', lang: 'en', consent_at: 1, consent_version: 'v1', status: 'requested', created_at: 1, quote_usd: null, quote_note: '' });
  assert.equal(p.quote, null);
});

test('the hours the team can pick are the same as the public page, and only ahead', () => {
  const HOUR = 3_600_000;
  const monday = Date.UTC(2026, 10, 16, 5); // 00:00 Panama
  const now = monday - HOUR;
  const mine = [];
  for (let d = 0; d < 7; d++) mine.push(...daySlots(panamaDay(monday) + d, { now }));
  assert.deepEqual(mine, gridSlots(monday, monday + 7 * 24 * HOUR));
  assert.equal(SLOT_CAPACITY, SITE_CAPACITY);
  const xmas = Date.UTC(2026, 11, 25, 5); // Friday 25 December, 00:00 Panama: closed for both
  assert.deepEqual(daySlots(panamaDay(xmas), { now: xmas - 3 * 24 * HOUR }), []);
  assert.deepEqual(gridSlots(xmas, xmas + 24 * HOUR), []);
  assert.equal(daySlots(panamaDay(monday), { now: monday + 12 * HOUR }).length, 4); // 13:00 to 16:00 are still ahead at noon
  const slot = monday + 10 * HOUR;
  const taken = [{ slotStart: slot, status: 'confirmed' }, { slotStart: slot, status: 'confirmed' }, { slotStart: slot + HOUR, status: 'requested' }];
  assert.deepEqual(slotsWithRoom(panamaDay(monday), { now, appointments: taken }).slice(0, 2).map((s) => s.free), [0, 2]);
});

const nextSlot = () => {
  for (let d = panamaDay(Date.now()) + 2; ; d++) { const [s] = daySlots(d, { now: Date.now() }); if (s) return s; }
};

test('the team writes an appointment down: confirmed, with how the person agreed; the editor cannot', async () => {
  const db = fixture();
  const slot = nextSlot();
  const body = { slot, name: '  Marta  Ruiz ', whatsapp: '+507 6000-0009', kind: 'view', piece: 'Rolex', consent: 'local' };
  assert.equal((await send(db, 'ed@x.com', 'POST', A, body)).status, 403);
  const res = await send(db, 'sales@x.com', 'POST', A, body);
  assert.equal(res.status, 201);
  const { appointment } = await res.json();
  assert.equal(appointment.status, 'confirmed');
  assert.equal(appointment.name, 'Marta Ruiz');
  assert.equal(appointment.whatsapp, '50760000009');
  assert.equal(appointment.consentVersion, 'equipo:local');
  assert.equal(appointment.handledBy, 'sales@x.com');
  const log = JSON.stringify(events(db));
  assert.ok(log.includes('confirmed'));
  for (const secret of ['Marta', '50760000009', 'Rolex']) assert.ok(!log.includes(secret), secret);
  assert.match(await (await call(db, 'sales@x.com', `${A}.csv`)).text(), /Anotada por el equipo \(En el local\)/);

  const again = await send(db, 'sales@x.com', 'POST', A, body);
  assert.equal(again.status, 409);
  assert.equal((await again.json()).error, 'appointment_repeat');
  assert.equal((await send(db, 'sales@x.com', 'POST', A, { ...body, whatsapp: '50760000010' })).status, 201);
  const full = await send(db, 'sales@x.com', 'POST', A, { ...body, whatsapp: '50760000011' });
  assert.equal(full.status, 409);
  assert.equal((await full.json()).error, 'slot_taken');
});

test('a written-down appointment needs a real hour, a name, a number and how the person agreed', async () => {
  const db = fixture();
  const res = await send(db, 'sales@x.com', 'POST', A, { slot: nextSlot() + 60_000, name: 'x', whatsapp: '12', kind: 'other', email: 'nope', consent: 'toString' });
  assert.equal(res.status, 400);
  assert.deepEqual(Object.keys((await res.json()).fields).sort(), ['consent', 'email', 'kind', 'name', 'slot', 'whatsapp']);
  assert.equal(db.raw.prepare(`SELECT COUNT(*) AS n FROM appointments`).get().n, 4);
});
