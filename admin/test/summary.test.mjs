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
  assert.deepEqual(ed.campaigns, { total: 0, latest: null });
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
  assert.ok(!JSON.stringify(s).includes('Ana') && !JSON.stringify(s).includes('50760000000')); // the full number: a timestamp can contain '5076' by chance and made this test flaky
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
  assert.deepEqual((await (await call(db, 'sales@x.com', '/admin/api/summary')).json()).appointments, { requested: 2 });
  assert.equal('appointments' in (await (await call(db, 'ed@x.com', '/admin/api/summary')).json()), false);
  db.raw.exec(`INSERT INTO campaigns (id, slug, status, title_es, title_en, intro_es, intro_en, terms_es, terms_en, hero_image, starts_at, ends_at, created_at, updated_at, updated_by)
    VALUES ('cmp-009', 'bf', 'ready', 'Black Friday', 'Black Friday', '[]', '[]', '[]', '[]', '', 1000, 2000, 1, 1, 'test')`);
  const latest = (await (await call(db, 'ed@x.com', '/admin/api/summary')).json()).campaigns.latest;
  assert.deepEqual([latest.startsAt, latest.endsAt], [1000, 2000]);
});
