import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { memoryDb, seedWatches } from './helpers.mjs';

const T0 = 1_700_000_000_000;
const call = (db, email, path, init = {}) => worker.fetch(
  new Request(`http://localhost:8788${path}`, { ...init, headers: { 'X-Dev-Email': email, 'X-Requested-With': 'admin', ...(init.headers || {}) } }),
  { DEV_ADMIN_EMAIL: 'owner@localhost', DB: db },
);

function fixture() {
  const db = memoryDb();
  seedWatches(db, T0);
  db.raw.exec(`INSERT INTO admin_users (email, role) VALUES ('sales@x.com','sales'), ('ed@x.com','editor')`);
  return db;
}

test('summary: counts come from D1; there is no visits or prospects block (no source, so no invented figures)', async () => {
  const db = fixture();
  const res = await call(db, 'ed@x.com', '/admin/api/summary');
  assert.equal(res.status, 200);
  const s = await res.json();
  const total = db.raw.prepare(`SELECT COUNT(*) AS n FROM items WHERE kind='watch'`).get().n;
  assert.equal(s.inventory.available + s.inventory.reserved + s.inventory.sold, total);
  assert.equal('visits' in s, false);
  assert.equal('prospects' in s, false);
  assert.deepEqual(s.inventory.newPieces, []); // seeded pieces are not "new inventory"
});

test('summary: a piece created in the admin shows as new and without a photo', async () => {
  const db = fixture();
  const now = Date.now();
  db.raw.prepare(`INSERT INTO item_events (item_id, field, old_value, new_value, actor, at) SELECT id, 'created', NULL, slug, 'ed@x.com', ? FROM items LIMIT 1`).run(now - 1000);
  const s = await (await call(db, 'ed@x.com', '/admin/api/summary')).json();
  assert.equal(s.inventory.newPieces.length, 1);
  assert.equal(s.inventory.newPieces[0].hasPhoto, false);
});

test('summary: campaigns block only for owner and editor; every role may open the screen', async () => {
  const db = fixture();
  const sales = await (await call(db, 'sales@x.com', '/admin/api/summary')).json();
  assert.equal('campaigns' in sales, false);
  const ed = await (await call(db, 'ed@x.com', '/admin/api/summary')).json();
  assert.deepEqual(ed.campaigns, { total: 0, list: [], latest: null });
  const me = await (await call(db, 'sales@x.com', '/admin/api/me')).json();
  assert.equal(me.tabs[0], 'summary');
});

test('summary: purchases are open sell appointments (owner and sales only), requests first, no personal data', async () => {
  const db = fixture();
  const ins = db.raw.prepare(`INSERT INTO appointments (kind, piece, slot_start, name, whatsapp, consent_at, consent_version, status, created_at, quote_usd) VALUES (?, ?, ?, 'Ana', '50760000000', 1, 'v1', ?, 1, ?)`);
  const future = Date.now() + 86_400_000;
  ins.run('sell', 'Rolex Datejust', future, 'confirmed', 4000);
  ins.run('sell', 'Omega Seamaster', future + 3_600_000, 'requested', null);
  ins.run('view', 'rolex-x', future, 'requested', null); // a viewing is not a purchase
  const s = await (await call(db, 'sales@x.com', '/admin/api/summary')).json();
  assert.equal(s.purchases.requested, 1);
  assert.equal(s.purchases.upcoming, 1);
  assert.equal(s.purchases.unquoted, 0);
  assert.deepEqual(s.purchases.next.map((p) => p.piece), ['Omega Seamaster', 'Rolex Datejust']);
  assert.ok(!JSON.stringify(s.purchases).includes('Ana') && !JSON.stringify(s).includes('50760000000')); // no name in the purchases block; the full number is nowhere (a timestamp can contain '5076' by chance, so the test looks for all of it)
  const ed = await (await call(db, 'ed@x.com', '/admin/api/summary')).json();
  assert.equal('purchases' in ed, false);
});

test('summary: appointments.requested counts every kind still waiting for an answer (owner and sales only); the latest campaign carries its dates', async () => {
  const db = fixture();
  const ins = db.raw.prepare(`INSERT INTO appointments (kind, piece, slot_start, name, whatsapp, consent_at, consent_version, status, created_at) VALUES (?, 'x', ?, 'Ana', '50760000000', 1, 'v1', ?, 1)`);
  const future = Date.now() + 86_400_000;
  ins.run('sell', future, 'requested');
  ins.run('view', future, 'requested');
  ins.run('view', future, 'confirmed');
  ins.run('view', future, 'cancelled');
  const ap = (await (await call(db, 'sales@x.com', '/admin/api/summary')).json()).appointments;
  assert.equal(ap.requested, 2);
  assert.equal(ap.calendar.length, 3); // the cancelled one is not on the calendar
  assert.equal('appointments' in (await (await call(db, 'ed@x.com', '/admin/api/summary')).json()), false);
  db.raw.exec(`INSERT INTO campaigns (id, slug, status, title_es, title_en, intro_es, intro_en, terms_es, terms_en, hero_image, starts_at, ends_at, created_at, updated_at, updated_by)
    VALUES ('cmp-009', 'bf', 'ready', 'Black Friday', 'Black Friday', '[]', '[]', '[]', '[]', '', 1000, 2000, 1, 1, 'test')`);
  const latest = (await (await call(db, 'ed@x.com', '/admin/api/summary')).json()).campaigns.latest;
  assert.deepEqual([latest.startsAt, latest.endsAt], [1000, 2000]);
});

test('summary: appointments.next lists the waiting and confirmed ones of the next 15 days for owner and sales, never the cancelled or the far ones', async () => {
  const db = fixture();
  const ins = db.raw.prepare(`INSERT INTO appointments (kind, piece, slot_start, name, whatsapp, consent_at, consent_version, status, created_at) VALUES (?, 'Rolex', ?, ?, '50760000000', 1, 'v1', ?, 1)`);
  const DAY = 86_400_000;
  const now = Date.now();
  ins.run('view', now + 3 * DAY, 'Luis', 'confirmed');
  ins.run('sell', now + 1 * DAY, 'Ana', 'requested');
  ins.run('view', now + 2 * DAY, 'Cancelada', 'cancelled');
  ins.run('view', now + 40 * DAY, 'Lejana', 'confirmed');
  ins.run('view', now - 1 * DAY, 'Pasada', 'confirmed');
  const next = (await (await call(db, 'sales@x.com', '/admin/api/summary')).json()).appointments.next;
  assert.deepEqual(next.map((n) => n.name), ['Ana', 'Luis']);
  assert.deepEqual(Object.keys(next[0]).sort(), ['id', 'kind', 'name', 'piece', 'slotStart', 'status']); // no number, no e-mail
  assert.ok(!JSON.stringify(next).includes('5076'));
});

test('summary charts: brands add up to the watch counts for every role, and the sales are one count per day of the current month', async () => {
  const db = fixture();
  db.raw.exec(`INSERT INTO admin_users (email, role) VALUES ('ow@x.com','owner')`);
  for (const email of ['ow@x.com', 'ed@x.com', 'sales@x.com']) {
    const s = await (await call(db, email, '/admin/api/summary')).json();
    const n = s.charts.brands.reduce((t, r) => t + r.n, 0);
    assert.equal(n, s.inventory.available + s.inventory.reserved + s.inventory.sold, email);
    assert.ok(s.charts.brands.every((r) => typeof r.brand === 'string' && r.brand && ['Available', 'Reserved', 'Sold'].includes(r.status)));
    const { monthStart, today, days } = s.charts.sold;
    assert.ok(days.length >= 28 && days.length <= 31);
    assert.ok(Number.isInteger(today) && today >= 0 && today < days.length);
    assert.ok(days.every((c, i) => Number.isInteger(c) && c >= 0 && (i <= today || c === 0)));
    assert.equal(new Date(monthStart).getUTCDate() + new Date(monthStart).getUTCHours() * 100, 1 + 500); // day 1 at 05:00 UTC = 00:00 Panama
  }
});

test('summary charts: a piece marked sold lands on the day of its sold date; one from the month before, or never dated, does not', async () => {
  const db = fixture();
  const { monthStart } = (await (await call(db, 'ed@x.com', '/admin/api/summary')).json()).charts.sold;
  const ids = db.raw.prepare(`SELECT id FROM items WHERE kind = 'watch' LIMIT 4`).all().map((r) => r.id);
  const sell = db.raw.prepare(`UPDATE items SET status = 'Sold', sold_at = ? WHERE id = ?`);
  sell.run(monthStart, ids[0]);                    // 00:00 Panama on day 1: the first column
  sell.run(monthStart + 3_600_000, ids[3]);        // an hour later, same day
  sell.run(monthStart - 1, ids[1]);                // one millisecond earlier: last month
  db.raw.prepare(`UPDATE items SET status = 'Sold', sold_at = NULL WHERE id = ?`).run(ids[2]); // sold, no date
  const { days } = (await (await call(db, 'ed@x.com', '/admin/api/summary')).json()).charts.sold;
  assert.equal(days[0], 2);
  assert.equal(days.reduce((t, c) => t + c, 0), 2);
});

test('summary: the calendar data is campaign windows (owner, editor) and appointment slots (owner, sales), with no personal data in the calendar slots', async () => {
  const db = fixture();
  const now = Date.now();
  const ins = db.raw.prepare(`INSERT INTO appointments (kind, piece, slot_start, name, whatsapp, consent_at, consent_version, status, created_at) VALUES (?, 'Rolex', ?, 'Ana Pérez', '50760000000', 1, 'v', ?, 1)`);
  ins.run('view', now + 86_400_000, 'confirmed');
  ins.run('sell', now + 2 * 86_400_000, 'requested');
  ins.run('view', now + 3 * 86_400_000, 'declined'); // not on the calendar
  ins.run('view', now + 200 * 86_400_000, 'confirmed'); // outside the window
  const sales = await (await call(db, 'sales@x.com', '/admin/api/summary')).json();
  assert.deepEqual(sales.appointments.calendar.map((a) => [a.kind, a.status]), [['view', 'confirmed'], ['sell', 'requested']]);
  assert.deepEqual(Object.keys(sales.appointments.calendar[0]).sort(), ['kind', 'slotStart', 'status']);
  assert.equal(JSON.stringify(sales.appointments.calendar).includes('Ana'), false); // the calendar slots carry no name; only appointments.next does (the list)
  assert.equal(JSON.stringify(sales).includes('50760000000'), false);
  assert.equal('campaigns' in sales, false);
  const ed = await (await call(db, 'ed@x.com', '/admin/api/summary')).json();
  assert.equal('appointments' in ed, false); // an editor never gets the appointment slots
  assert.deepEqual(ed.campaigns.list, []);
});
