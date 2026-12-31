// Gate for the neutral payments core: pending first, confirmed once, amount and provider must match, never issued twice, never downgraded, mails only the first time.
//   node --test scripts/test-payments.mjs        # npm run test:payments
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createHmac } from 'node:crypto';
import { REPO } from './content-modules.mjs';
import {
  PENDING_TTL_MS, attachProviderRef, createPendingContribution, createPendingGiftPayment, expireStalePending, getPaymentStatus, markCheckoutFailed, receiveNotice, settle, settleAndNotify,
} from '../src/lib/payments-logic.ts';
import { getProvider } from '../src/lib/payment-providers.ts';
import { createWishlist } from '../src/lib/wishlist-logic.ts';
import { DAY_MS, DEFAULT_WISH_LIMITS, parseGiftOrder, DEFAULT_GIFT_LIMITS } from '../src/lib/loyalty-logic.ts';

const NOW = 1_800_000_000_000;

function newDb() {
  const raw = new DatabaseSync(':memory:');
  for (const f of readdirSync(join(REPO, 'migrations')).sort()) raw.exec(readFileSync(join(REPO, 'migrations', f), 'utf8'));
  const stmt = (sql, args = []) => ({
    sql, args, bind: (...a) => stmt(sql, a),
    run: async () => { const r = raw.prepare(sql).run(...args); return { meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } }; },
    first: async () => raw.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: raw.prepare(sql).all(...args).map((r) => ({ ...r })) }),
  });
  return {
    raw, prepare: (sql) => stmt(sql),
    batch: async (list) => {
      raw.exec('BEGIN');
      try {
        const out = list.map((s) => { const r = raw.prepare(s.sql).run(...s.args); return { meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } }; });
        raw.exec('COMMIT');
        return out;
      } catch (e) { raw.exec('ROLLBACK'); throw e; }
    },
  };
}
const addCustomer = (db, email, name) =>
  Number(db.raw.prepare(`INSERT INTO customers (email, name, whatsapp, consent_on, consent_version, created_at) VALUES (?,?,?,?,?,?)`).run(email, name, '50760001111', NOW - DAY_MS, 'v', NOW - DAY_MS).lastInsertRowid);
const setSetting = (db, key, value) => db.raw.prepare(`INSERT OR REPLACE INTO loyalty_settings (key, value, updated_by, updated_at) VALUES (?,?,?,?)`).run(key, value, 't', NOW);
const count = (db, t, w = '1=1') => db.raw.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE ${w}`).get().n;
const balance = (db, cid) => Number(db.raw.prepare(`SELECT COALESCE(SUM(delta),0) AS b FROM points_ledger WHERE customer_id = ?`).get(cid).b);

const ORDER = { amountCents: 50_000, recipientName: 'María', recipientEmail: 'maria@example.com', recipientWhatsapp: '', message: 'Feliz Navidad', method: 'yappy' };
const evGift = (id, o = {}) => ({ provider: 'yappy', eventId: `tx-${id}`, kind: 'gift_card', id, outcome: 'confirmed', amountCents: 50_000, providerRef: `ord-${id}`, ...o });
const evK = (id, o = {}) => ({ provider: 'yappy', eventId: `tk-${id}`, kind: 'contribution', id, outcome: 'confirmed', amountCents: 25_000, providerRef: `kord-${id}`, ...o });

async function setup() {
  const db = newDb();
  const buyer = addCustomer(db, 'daniela@example.com', 'Daniela');
  setSetting(db, 'point_value_cents', '100');
  return { db, buyer };
}
async function withList(db) {
  const owner = addCustomer(db, 'ana@example.com', 'Ana Pérez');
  const contributor = addCustomer(db, 'luis@example.com', 'Luis Gómez');
  const r = await createWishlist({ db, ownerId: owner, input: { title: 'Mi cumple', occasion: 'cumpleanos', kind: 'wallet', message: '', goalCents: 25_000, pieceId: '' }, piece: null, now: NOW, maxOpen: 5, slug: 'abcdefghjk' });
  assert.ok(r.ok, JSON.stringify(r));
  return { owner, contributor, slug: 'abcdefghjk' };
}
const CONTRIB = (slug, o = {}) => ({ slug, amountCents: 25_000, message: 'Felicidades', method: 'yappy', ...o });

test('P1 with no configuration getProvider answers null for every method (the routes keep saying payments_unavailable)', () => {
  assert.equal(getProvider('yappy', () => undefined), null);
  assert.equal(getProvider('paguelofacil', () => undefined), null);
  assert.equal(getProvider('paypal', () => undefined), null);
  assert.equal(getProvider(undefined, () => undefined), null);
});

test('P2 a pending purchase writes a pending row and issues nothing', async () => {
  const { db, buyer } = await setup();
  const id = await createPendingGiftPayment({ db, customerId: buyer, order: ORDER, now: NOW });
  const row = db.raw.prepare('SELECT * FROM payments WHERE id = ?').get(id);
  assert.equal(row.status, 'pending'); assert.equal(row.provider, 'yappy'); assert.equal(row.amount_cents, 50_000); assert.equal(row.purpose, 'gift_card');
  assert.equal(count(db, 'gift_cards'), 0); assert.equal(balance(db, buyer), 0);
  assert.deepEqual(await getPaymentStatus(db, buyer, 'gift_card', id), { status: 'pending', code: null });
});

test('P3 a confirmed notice issues ONE lingote and the buyer’s gems, and repeats change nothing', async () => {
  const { db, buyer } = await setup();
  const id = await createPendingGiftPayment({ db, customerId: buyer, order: ORDER, now: NOW });
  const a = await settle({ db, event: evGift(id), now: NOW + 10, code: 'PT-AAAA-BBBB' });
  assert.equal(a.ok, true); assert.equal(a.outcome, 'confirmed'); assert.equal(a.duplicate, false);
  assert.equal(a.gift.created, true); assert.equal(a.gift.code, 'PT-AAAA-BBBB'); assert.equal(a.gift.amountCents, 50_000);
  assert.equal(balance(db, buyer), 5);
  const b = await settle({ db, event: evGift(id), now: NOW + 20, code: 'PT-ZZZZ-ZZZZ' });
  assert.equal(b.duplicate, true); assert.equal(b.gift.created, false); assert.equal(b.gift.code, 'PT-AAAA-BBBB');
  assert.equal(count(db, 'gift_cards'), 1); assert.equal(balance(db, buyer), 5); assert.equal(count(db, 'payment_events'), 1);
  const row = db.raw.prepare('SELECT * FROM payments WHERE id = ?').get(id);
  assert.equal(row.status, 'confirmed'); assert.equal(row.provider_ref, 'ord-' + id); assert.equal(row.confirmed_at, NOW + 10);
  assert.deepEqual(await getPaymentStatus(db, buyer, 'gift_card', id), { status: 'confirmed', code: 'PT-AAAA-BBBB' });
});

test('P4 the amount and the provider must match the order, or nothing is confirmed', async () => {
  const { db, buyer } = await setup();
  const id = await createPendingGiftPayment({ db, customerId: buyer, order: ORDER, now: NOW });
  assert.deepEqual(await settle({ db, event: evGift(id, { amountCents: 100 }), now: NOW }), { ok: false, error: 'amount_mismatch' });
  assert.deepEqual(await settle({ db, event: evGift(id, { provider: 'paguelofacil', eventId: 'x' }), now: NOW }), { ok: false, error: 'provider_mismatch' });
  assert.deepEqual(await settle({ db, event: evGift(9999), now: NOW }), { ok: false, error: 'not_found' });
  assert.equal(db.raw.prepare('SELECT status FROM payments WHERE id = ?').get(id).status, 'pending');
  assert.equal(count(db, 'gift_cards'), 0);
  const kinds = db.raw.prepare('SELECT outcome FROM payment_events ORDER BY id').all().map((r) => r.outcome);
  assert.deepEqual(kinds, ['amount_mismatch', 'ignored', 'ignored']);
});

test('P5 a failed notice closes a pending order but never undoes a confirmed one', async () => {
  const { db, buyer } = await setup();
  const a = await createPendingGiftPayment({ db, customerId: buyer, order: ORDER, now: NOW });
  const f = await settle({ db, event: evGift(a, { outcome: 'failed', eventId: 'f1' }), now: NOW });
  assert.deepEqual(f, { ok: true, outcome: 'failed', duplicate: false });
  assert.equal(count(db, 'gift_cards'), 0);
  const b = await createPendingGiftPayment({ db, customerId: buyer, order: ORDER, now: NOW });
  await settle({ db, event: evGift(b), now: NOW });
  const late = await settle({ db, event: evGift(b, { outcome: 'failed', eventId: 'f2' }), now: NOW + 5 });
  assert.equal(late.outcome, 'confirmed');
  assert.equal(db.raw.prepare('SELECT status FROM payments WHERE id = ?').get(b).status, 'confirmed');
  assert.equal(count(db, 'gift_cards'), 1);
  assert.equal(db.raw.prepare(`SELECT outcome FROM payment_events WHERE event_id = 'f2'`).get().outcome, 'ignored');
});

test('P6 an order we expired but that was paid anyway IS confirmed (not Yappy, see P15); expireStalePending only touches old pending rows', async () => {
  const { db, buyer } = await setup();
  const old = await createPendingGiftPayment({ db, customerId: buyer, order: { ...ORDER, method: 'paguelofacil' }, now: NOW });
  const fresh = await createPendingGiftPayment({ db, customerId: buyer, order: ORDER, now: NOW + PENDING_TTL_MS });
  assert.equal(await expireStalePending(db, NOW + PENDING_TTL_MS + 1), 1);
  assert.equal(db.raw.prepare('SELECT status FROM payments WHERE id = ?').get(old).status, 'expired');
  assert.equal(db.raw.prepare('SELECT status FROM payments WHERE id = ?').get(fresh).status, 'pending');
  const r = await settle({ db, event: evGift(old, { provider: 'paguelofacil' }), now: NOW + PENDING_TTL_MS + 5 });
  assert.equal(r.outcome, 'confirmed'); assert.equal(r.gift.created, true);
  await markCheckoutFailed(db, 'gift_card', old); // never touches a confirmed one
  assert.equal(db.raw.prepare('SELECT status FROM payments WHERE id = ?').get(old).status, 'confirmed');
});

test('P7 a retry after a crash between "confirmed" and "issued" still issues exactly once', async () => {
  const { db, buyer } = await setup();
  const id = await createPendingGiftPayment({ db, customerId: buyer, order: ORDER, now: NOW });
  db.raw.prepare(`UPDATE payments SET status = 'confirmed', confirmed_at = ? WHERE id = ?`).run(NOW, id); // the first call died right after this
  db.raw.prepare(`INSERT INTO payment_events (payment_id, provider, event_id, outcome, at) VALUES (?, 'yappy', ?, 'confirmed', ?)`).run(id, `tx-${id}`, NOW);
  assert.equal(count(db, 'gift_cards'), 0);
  const r = await settle({ db, event: evGift(id), now: NOW + 9, code: 'PT-RETR-YYYY' });
  assert.equal(r.duplicate, true); assert.equal(r.gift.created, true);
  assert.equal(count(db, 'gift_cards'), 1); assert.equal(balance(db, buyer), 5);
});

test('P8 a SECOND, different transaction for an order already paid is flagged and not issued again', async () => {
  const { db, buyer } = await setup();
  const id = await createPendingGiftPayment({ db, customerId: buyer, order: ORDER, now: NOW });
  await settle({ db, event: evGift(id), now: NOW });
  const r = await settle({ db, event: evGift(id, { eventId: 'another-tx' }), now: NOW + 1 });
  assert.equal(r.problem, 'extra_payment'); assert.equal(r.gift.created, false);
  assert.equal(count(db, 'gift_cards'), 1); assert.equal(balance(db, buyer), 5);
  assert.equal(db.raw.prepare(`SELECT outcome FROM payment_events WHERE event_id = 'another-tx'`).get().outcome, 'extra_payment');
});

test('P9 the provider’s order id belongs to one order only', async () => {
  const { db, buyer } = await setup();
  const a = await createPendingGiftPayment({ db, customerId: buyer, order: ORDER, now: NOW });
  const b = await createPendingGiftPayment({ db, customerId: buyer, order: ORDER, now: NOW });
  assert.equal(await attachProviderRef(db, 'gift_card', a, 'SAME'), true);
  assert.equal(await attachProviderRef(db, 'gift_card', b, 'SAME'), false);
  assert.equal(await attachProviderRef(db, 'gift_card', b, null), true);
  const r = await settle({ db, event: evGift(b, { providerRef: 'SAME' }), now: NOW });
  assert.deepEqual(r, { ok: false, error: 'ref_conflict' });
  assert.equal(db.raw.prepare('SELECT status FROM payments WHERE id = ?').get(b).status, 'pending');
  assert.equal(count(db, 'gift_cards'), 0);
});

test('P10 a customer sees only their own order', async () => {
  const { db, buyer } = await setup();
  const other = addCustomer(db, 'otro@example.com', 'Otro');
  const id = await createPendingGiftPayment({ db, customerId: buyer, order: ORDER, now: NOW });
  assert.equal(await getPaymentStatus(db, other, 'gift_card', id), null);
  assert.equal(await getPaymentStatus(db, buyer, 'contribution', id), null);
});

test('P11 a contribution: pending first, then ONE lingote for the owner, the contributor’s gems, and the goal flips once', async () => {
  const { db } = await setup();
  const { owner, contributor, slug } = await withList(db);
  const id = await createPendingContribution({ db, customerId: contributor, contribution: CONTRIB(slug), now: NOW });
  assert.equal(count(db, 'gift_cards'), 0);
  const a = await settle({ db, event: evK(id), now: NOW + 1, code: 'PT-KKKK-AAAA' });
  assert.equal(a.outcome, 'confirmed'); assert.equal(a.contribution.created, true); assert.equal(a.contribution.goalReachedNow, true);
  assert.equal(db.raw.prepare('SELECT owner_customer_id FROM gift_cards').get().owner_customer_id, owner);
  assert.equal(balance(db, contributor), 2);
  const b = await settle({ db, event: evK(id), now: NOW + 2, code: 'PT-KKKK-BBBB' });
  assert.equal(b.duplicate, true); assert.equal(b.contribution.created, false); assert.equal(b.contribution.goalReachedNow, false);
  assert.equal(count(db, 'gift_cards'), 1); assert.equal(balance(db, contributor), 2);
  assert.deepEqual(await getPaymentStatus(db, contributor, 'contribution', id), { status: 'confirmed', code: null });
  assert.equal(await getPaymentStatus(db, owner, 'contribution', id), null);
});

test('P12 a contribution needs an OPEN list; one paid after the list closed is still honoured', async () => {
  const { db } = await setup();
  const { owner, contributor, slug } = await withList(db);
  const id = await createPendingContribution({ db, customerId: contributor, contribution: CONTRIB(slug), now: NOW });
  db.raw.prepare(`UPDATE wishlists SET status = 'closed', closed_at = ? WHERE slug = ?`).run(NOW, slug); // closed while the customer was paying
  assert.equal(await createPendingContribution({ db, customerId: contributor, contribution: CONTRIB(slug), now: NOW }), null);
  assert.equal(await createPendingContribution({ db, customerId: contributor, contribution: CONTRIB('zzzzzzzzzz'), now: NOW }), null);
  const r = await settle({ db, event: evK(id), now: NOW + 1 });
  assert.equal(r.outcome, 'confirmed'); assert.equal(count(db, 'gift_cards', `owner_customer_id = ${owner}`), 1);
});

test('P13 mails: the recipient gets ONE mail on the first confirmation, the owner ONE goal notice, and a mail failure never undoes the payment', async () => {
  const { db, buyer } = await setup();
  const sent = [];
  const deps = (status = 'sent') => ({
    siteUrl: 'https://pt.test', copy: async () => ({}),
    sendGiftMail: async (to, m) => { sent.push(['gift', to, m.subject]); return status; },
    sendGoalMail: async (to, m) => { sent.push(['goal', to, m.subject]); return status; },
  });
  const id = await createPendingGiftPayment({ db, customerId: buyer, order: ORDER, now: NOW });
  const a = await settleAndNotify({ db, event: evGift(id), now: NOW }, deps());
  assert.equal(a.mail, 'sent'); assert.deepEqual(sent.map((s) => s.slice(0, 2)), [['gift', 'maria@example.com']]);
  const b = await settleAndNotify({ db, event: evGift(id), now: NOW + 1 }, deps());
  assert.equal(b.mail, 'not_needed'); assert.equal(sent.length, 1);
  const { owner, contributor, slug } = await withList(db);
  const k = await createPendingContribution({ db, customerId: contributor, contribution: CONTRIB(slug), now: NOW });
  const c = await settleAndNotify({ db, event: evK(k), now: NOW + 2 }, deps());
  assert.equal(c.mail, 'sent'); assert.deepEqual(sent.at(-1).slice(0, 2), ['goal', 'ana@example.com']);
  // a sender that throws or reports failure: the lingote is already saved
  const k2 = await createPendingGiftPayment({ db, customerId: buyer, order: ORDER, now: NOW });
  const boom = { ...deps(), sendGiftMail: async () => { throw new Error('smtp'); } };
  const d = await settleAndNotify({ db, event: evGift(k2), now: NOW + 3 }, boom);
  assert.equal(d.mail, 'failed'); assert.equal(d.ok, true); assert.equal(count(db, 'gift_cards', `payment_id = ${k2}`), 1);
  void owner;
});

test('P14 the stored order re-creates the same lingote the buyer asked for (recipient, message, amount)', async () => {
  const { db, buyer } = await setup();
  const p = parseGiftOrder({ amountCents: 25_000, recipientName: ' Sofía ', recipientEmail: 'SOFIA@Example.com', message: 'Con cariño', method: 'paguelofacil' }, DEFAULT_GIFT_LIMITS);
  assert.ok(p.ok);
  const id = await createPendingGiftPayment({ db, customerId: buyer, order: p.order, now: NOW });
  const r = await settle({ db, event: evGift(id, { provider: 'paguelofacil', amountCents: 25_000 }), now: NOW });
  const g = db.raw.prepare('SELECT * FROM gift_cards').get();
  assert.equal(g.recipient_name, 'Sofía'); assert.equal(g.recipient_email, 'sofia@example.com'); assert.equal(g.message, 'Con cariño'); assert.equal(g.amount_cents, 25_000);
  assert.equal(r.gift.buyerName, 'Daniela');
});
void DEFAULT_WISH_LIMITS;

test('P15 Yappy: a payment for a failed or expired order issues nothing and goes to manual review', async () => {
  const { db, buyer } = await setup();
  const failed = await createPendingGiftPayment({ db, customerId: buyer, order: ORDER, now: NOW });
  await settle({ db, event: evGift(failed, { outcome: 'failed', eventId: 'r1' }), now: NOW });
  const expired = await createPendingGiftPayment({ db, customerId: buyer, order: ORDER, now: NOW });
  await expireStalePending(db, NOW + PENDING_TTL_MS + 1);
  for (const [id, status] of [[failed, 'failed'], [expired, 'expired']]) {
    const event = evGift(id);
    assert.deepEqual(await settle({ db, event, now: NOW + PENDING_TTL_MS + 5 }), { ok: true, outcome: status, duplicate: false, problem: 'manual_review' });
    assert.deepEqual(await settle({ db, event, now: NOW + PENDING_TTL_MS + 9 }), { ok: true, outcome: status, duplicate: true, problem: 'manual_review' });
    assert.equal(db.raw.prepare('SELECT status FROM payments WHERE id = ?').get(id).status, status);
    assert.equal(db.raw.prepare('SELECT outcome FROM payment_events WHERE event_id = ?').get(event.eventId).outcome, 'manual_review');
  }
  assert.equal(count(db, 'gift_cards'), 0); assert.equal(balance(db, buyer), 0);
});

test('P16 a signed notice settles our order; a forged one changes nothing; a signed one for an unknown order is recorded', async () => {
  const { db, buyer } = await setup();
  const id = await createPendingGiftPayment({ db, customerId: buyer, order: ORDER, now: NOW });
  await attachProviderRef(db, 'gift_card', id, 'PTORDER1');
  const secret = Buffer.from('fake-key.rest').toString('base64');
  const provider = getProvider('yappy', (n) => ({ YAPPY_MERCHANT_ID: 'm', YAPPY_SECRET_KEY: secret, YAPPY_DOMAIN: 'https://pt.test', YAPPY_ENV: 'uat' })[n]);
  const req = (orderId, hash = createHmac('sha256', 'fake-key').update(`${orderId}Ehttps://pt.test`).digest('hex')) =>
    new Request(`https://pt.test/api/yappy/ipn?${new URLSearchParams({ orderId, status: 'E', domain: 'https://pt.test', Hash: hash })}`);
  const deps = { siteUrl: 'https://pt.test', copy: async () => ({}), sendGiftMail: async () => 'sent', sendGoalMail: async () => 'sent' };
  const go = (request) => receiveNotice({ db, provider, request, now: NOW + 1 }, deps);
  assert.deepEqual(await go(req('PTORDER1', 'f'.repeat(64))), { known: false });
  assert.equal(count(db, 'payment_events'), 0);
  assert.deepEqual(await go(req('PTNOBODY')), { known: false });
  assert.equal(db.raw.prepare(`SELECT outcome FROM payment_events WHERE event_id = 'PTNOBODY:E'`).get().outcome, 'unknown_order');
  const paid = await go(req('PTORDER1'));
  assert.equal(paid.result.outcome, 'confirmed'); assert.equal(count(db, 'gift_cards'), 1);
  await go(req('PTORDER1'));
  assert.equal(count(db, 'gift_cards'), 1);
});
