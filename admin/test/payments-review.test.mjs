// The owner's read-only list of online payments to look at: paid with no lingote, late or unknown notices, double payments. Nothing healthy shows.
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { memoryDb } from './helpers.mjs';

const get = (db, email, method = 'GET') => worker.fetch(
  new Request('http://localhost:8788/admin/api/loyalty/payments-review', { method, headers: { 'X-Dev-Email': email, 'X-Requested-With': 'admin' } }),
  { DEV_ADMIN_EMAIL: 'owner@localhost', DB: db },
);

function fixture() {
  const db = memoryDb();
  db.raw.exec(`INSERT INTO admin_users (email, role) VALUES ('boss@x.com','owner'), ('sales@x.com','sales')`);
  db.raw.exec(`INSERT INTO customers (email, name, whatsapp, consent_on, consent_version, created_at) VALUES ('ana@example.com','Ana','50760000000',1,'v',1), ('beto@example.com','Beto','',1,'v',2)`);
  db.raw.exec(`INSERT INTO wishlists (owner_customer_id, slug, title, occasion, kind, goal_cents, created_at) VALUES (1,'abcdefghij','Lista','boda','wallet',10000,1)`);
  const pay = (id, status, ref, at) => db.raw.prepare(`INSERT INTO payments (id, customer_id, provider, purpose, amount_cents, status, provider_ref, created_at) VALUES (?,1,'yappy','gift_card',2500,?,?,?)`).run(id, status, ref, at);
  const ev = (paymentId, id, outcome, at) => db.raw.prepare(`INSERT INTO payment_events (payment_id, provider, event_id, outcome, at) VALUES (?,'yappy',?,?,?)`).run(paymentId, id, outcome, at);
  pay(1, 'confirmed', 'PTOK', 10);       // healthy: has its lingote
  db.raw.exec(`INSERT INTO gift_cards (code, amount_cents, source, payment_id, buyer_customer_id, created_at) VALUES ('PT-ABCD-EFGH',2500,'purchase',1,1,10)`);
  ev(1, 'PTOK:E', 'confirmed', 10);
  pay(2, 'confirmed', 'PTNOCARD', 20);   // paid, no lingote
  pay(3, 'expired', 'PTLATE', 30);       // paid after it expired
  ev(3, 'PTLATE:E', 'manual_review', 31);
  db.raw.exec(`INSERT INTO wishlist_contributions (wishlist_id, contributor_customer_id, amount_cents, provider, status, provider_ref, created_at) VALUES (1,2,5000,'yappy','failed','PTLIST',40)`);
  ev(null, 'PTLIST:E', 'manual_review', 41);
  ev(null, 'PTNOBODY:E', 'unknown_order', 50);
  ev(null, 'PTNOBODY2:C', 'unknown_order', 60); // cancelled: no money moved
  return db;
}

test('lists only what a person must look at, newest first, matched to the customer', async () => {
  const res = await get(fixture(), 'boss@x.com');
  assert.equal(res.status, 200);
  const { payments } = await res.json();
  assert.deepEqual(payments.map((p) => [p.issue, p.ref, p.kind, p.amountCents, p.name]), [
    ['unknown_order', 'PTNOBODY', null, null, ''],
    ['manual_review', 'PTLIST', 'contribution', 5000, 'Beto'],
    ['manual_review', 'PTLATE', 'gift_card', 2500, 'Ana'],
    ['no_certificate', 'PTNOCARD', 'gift_card', 2500, 'Ana'],
  ]);
});

test('owner only, read only', async () => {
  const db = fixture();
  assert.equal((await get(db, 'sales@x.com')).status, 403);
  assert.equal((await get(db, 'boss@x.com', 'POST')).status, 405);
});
