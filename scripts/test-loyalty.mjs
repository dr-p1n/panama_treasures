// Gate for loyalty, wallet and gift certificates (3.0): the ledger is insert-only, redeeming is atomic and cannot overdraw, nothing is invented
// (no point value → no earning), a certificate is born only from a confirmed payment and only once, and the recipient claims by e-mail.
//   node --test scripts/test-loyalty.mjs        # npm run test:loyalty
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { REPO } from './content-modules.mjs';
import { qrModules } from '../src/lib/qr.ts';
import {
  buildGiftMail, buildPointsView, buildWalletView, cardBalance, cardState, createGiftCardFromPayment, earnForPurchase, formatDate, getPointsView, getWalletView,
  discountScanUrl, discountState, levelFor, loadSettings, newDiscountCode, newGiftCode, normCode, normDiscountCode, isGiftAmount, parseGiftOrder, parseLevels, redeemDiscount, settingsFrom, usd, DAY_MS, DEFAULT_GIFT_LIMITS,
} from '../src/lib/loyalty-logic.ts';

import * as adminFmt from '../admin/public/admin/loyalty-format.js';
import * as adminCopy from '../admin/public/admin/client-copy-format.js';
import * as siteCopy from '../src/lib/client-copy-logic.ts';
import { giftMail } from '../admin/src/lib/gift-mail.js';
import { createOffsiteCard } from '../admin/src/lib/loyalty-db.js';

const NOW = 1_800_000_000_000;

function newDb() {
  const raw = new DatabaseSync(':memory:');
  for (const f of readdirSync(join(REPO, 'migrations')).sort()) raw.exec(readFileSync(join(REPO, 'migrations', f), 'utf8'));
  const stmt = (sql, args = []) => ({
    sql, args,
    bind: (...a) => stmt(sql, a),
    run: async () => { const r = raw.prepare(sql).run(...args); return { meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } }; },
    first: async () => raw.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: raw.prepare(sql).all(...args).map((r) => ({ ...r })) }),
  });
  return {
    raw, prepare: (sql) => stmt(sql),
    // D1's batch: all statements in one transaction, results in order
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

const addCustomer = (db, email = 'ana@example.com', name = 'Ana Prueba') =>
  Number(db.raw.prepare(`INSERT INTO customers (email, name, whatsapp, consent_on, consent_version, created_at) VALUES (?,?,?,?,?,?)`).run(email, name, '50760000000', NOW - 90 * DAY_MS, 'v', NOW - 90 * DAY_MS).lastInsertRowid);
const setSetting = (db, key, value) => db.raw.prepare(`INSERT OR REPLACE INTO loyalty_settings (key, value, updated_by, updated_at) VALUES (?,?,?,?)`).run(key, value, 't', NOW);
const addReward = (db, title, cost, cents, sort = 0) => Number(db.raw.prepare(`INSERT INTO rewards (title, points_cost, amount_cents, sort) VALUES (?,?,?,?)`).run(title, cost, cents, sort).lastInsertRowid);
const give = (db, cid, delta, reason = 'purchase', ref = '', at = NOW - DAY_MS, note = '') =>
  db.raw.prepare(`INSERT INTO points_ledger (customer_id, delta, reason, ref, note, created_by, created_at) VALUES (?,?,?,?,?,?,?)`).run(cid, delta, reason, ref, note, 'test', at);
const balance = (db, cid) => Number(db.raw.prepare(`SELECT COALESCE(SUM(delta),0) AS b FROM points_ledger WHERE customer_id = ?`).get(cid).b);

test('A  settings: nothing is invented — unset stays unset, malformed levels are ignored', async () => {
  const db = newDb();
  const s0 = await loadSettings(db);
  assert.equal(s0.pointValueCents, null);
  assert.equal(s0.giftExpiryDays, null);
  assert.deepEqual(s0.levels, []);
  assert.equal(s0.multiplier, 1);
  assert.equal(s0.earnPercent, 1);   // from the brief: 1% of each purchase
  setSetting(db, 'point_value_cents', '100'); setSetting(db, 'multiplier', '2'); setSetting(db, 'gift_expiry_days', '365');
  setSetting(db, 'levels', JSON.stringify([{ name: 'Oro', min: 500 }, { name: 'Coleccionista', min: 0 }]));
  const s = await loadSettings(db);
  assert.equal(s.pointValueCents, 100); assert.equal(s.multiplier, 2); assert.equal(s.giftExpiryDays, 365);
  assert.deepEqual(s.levels.map((l) => l.name), ['Coleccionista', 'Oro']); // sorted by threshold
  assert.deepEqual(parseLevels('not json'), []);
  assert.deepEqual(parseLevels([{ name: '', min: 1 }, { name: 'X', min: -5 }, { name: 'Y', min: 3 }]).map((l) => l.name), ['Y']);
  assert.equal(settingsFrom([{ key: 'point_value_cents', value: '-3' }]).pointValueCents, null);
  assert.equal(settingsFrom([{ key: 'multiplier', value: '7' }]).multiplier, 1);
});

test('B  earning: refuses without a point value; 1% / value, rounded down, times the multiplier', () => {
  const unset = settingsFrom([]);
  assert.deepEqual(earnForPurchase(500_000, unset), { error: 'point_value_unset' });
  const s = settingsFrom([{ key: 'point_value_cents', value: '100' }]); // one point = $1
  assert.deepEqual(earnForPurchase(500_000, s), { points: 50, multiplier: 1 });   // $5,000 → 1% = $50 → 50 points
  assert.deepEqual(earnForPurchase(99_999, s), { points: 9, multiplier: 1 });     // rounded down
  const x2 = settingsFrom([{ key: 'point_value_cents', value: '100' }, { key: 'multiplier', value: '2' }]);
  assert.deepEqual(earnForPurchase(500_000, x2), { points: 100, multiplier: 2 });
  assert.deepEqual(earnForPurchase(0, s), { error: 'invalid_amount' });
  assert.deepEqual(earnForPurchase(12.5, s), { error: 'invalid_amount' });
});

test('C  levels follow points EVER earned and show the distance to the next', () => {
  const levels = parseLevels([{ name: 'Coleccionista', min: 0 }, { name: 'Oro', min: 500 }]);
  assert.equal(levelFor(0, []), null);
  assert.deepEqual(levelFor(120, levels), { name: 'Coleccionista', next: { name: 'Oro', missing: 380 } });
  assert.deepEqual(levelFor(500, levels), { name: 'Oro', next: null });
  assert.equal(levelFor(5, parseLevels([{ name: 'Oro', min: 10 }])), null); // below the first threshold: no level yet
});

test('D  points view: balance from the ledger, progress to the cheapest locked reward, newest activity first', async () => {
  const db = newDb(); const cid = addCustomer(db);
  addReward(db, 'Certificado de regalo', 250, 5_000, 1); addReward(db, 'Limpieza', 150, 3_000, 2);
  give(db, cid, 100, 'purchase', 'purchase:1', NOW - 3 * DAY_MS); give(db, cid, 25, 'adjustment', '', NOW - 2 * DAY_MS, 'Cortesía'); give(db, cid, 70, 'purchase', 'purchase:2', NOW - DAY_MS);
  const v = await getPointsView(db, cid);
  assert.equal(v.balance, 195); assert.equal(v.earnedTotal, 195);
  assert.deepEqual(v.rewards.map((r) => [r.title, r.unlocked]), [['Limpieza', true], ['Certificado de regalo', false]]);
  assert.deepEqual(v.progress, { toTitle: 'Certificado de regalo', missing: 55, pct: 78 }); // the design's "55 puntos más", 78 %
  assert.deepEqual(v.activity.map((a) => a.delta), [70, 25, 100]);
  assert.equal(v.activity[1].label, 'Ajuste del equipo');
  assert.equal(v.level, null);                       // no levels defined: none shown
  assert.equal(v.rules.pointValueSet, false);
  assert.equal(v.memberSince, NOW - 90 * DAY_MS);
  const none = await getPointsView(db, addCustomer(db, 'b@example.com'));
  assert.equal(none.balance, 0); assert.deepEqual(none.activity, []);
});

test('E  the ledger is insert-only and a fact counts once (unique ref)', () => {
  const db = newDb(); const cid = addCustomer(db);
  give(db, cid, 10, 'purchase', 'purchase:1');
  assert.throws(() => give(db, cid, 10, 'purchase', 'purchase:1'), /UNIQUE/);
  assert.throws(() => db.raw.prepare('UPDATE points_ledger SET delta = 999').run(), /de solo inserciones/);
  assert.throws(() => db.raw.prepare('DELETE FROM points_ledger').run(), /de solo inserciones/);
  assert.throws(() => give(db, cid, 5, 'adjustment', '', NOW, ''), /CHECK/); // an adjustment needs a note
});

test('F  redeem: charges the points and creates the in-store discount together (DS-XXXX, not a gold bar); cannot overdraw; a retry of the same request does nothing', async () => {
  const db = newDb(); const cid = addCustomer(db);
  const rid = addReward(db, '$50 en tienda', 250, 5_000);
  give(db, cid, 300, 'purchase', 'purchase:1');
  setSetting(db, 'discount_expiry_days', '30');
  const r = await redeemDiscount({ db, customerId: cid, rewardId: rid, nonce: 'aaaaaaaa1', now: NOW, code: 'DS-AB2D' });
  assert.equal(r.status, 200); assert.equal(r.body.code, 'DS-AB2D'); assert.equal(r.body.balance, 50); assert.equal(r.body.amountCents, 5_000);
  const d = db.raw.prepare('SELECT * FROM store_discounts').get();
  assert.deepEqual([d.code, d.customer_id, d.reward_id, d.title, d.amount_cents, d.points_spent, d.status, d.created_at, d.expires_at, d.used_by, d.used_at],
    ['DS-AB2D', cid, rid, '$50 en tienda', 5_000, 250, 'ready', NOW, NOW + 30 * DAY_MS, null, null]);
  assert.equal(db.raw.prepare('SELECT COUNT(*) AS n FROM gift_cards').get().n, 0);       // redeeming points no longer makes a gold bar
  // the same request again (double tap, retry): no second charge, no second discount
  const again = await redeemDiscount({ db, customerId: cid, rewardId: rid, nonce: 'aaaaaaaa1', now: NOW + 1 });
  assert.equal(again.status, 409); assert.equal(again.body.error, 'already_done');
  // a new request but not enough points left (50 < 250): refused, nothing written
  const poor = await redeemDiscount({ db, customerId: cid, rewardId: rid, nonce: 'bbbbbbbb2', now: NOW + 2 });
  assert.equal(poor.status, 409); assert.equal(poor.body.error, 'not_enough_points');
  assert.equal(balance(db, cid), 50);
  assert.equal(db.raw.prepare('SELECT COUNT(*) AS n FROM store_discounts').get().n, 1);
  assert.equal(db.raw.prepare('SELECT COUNT(*) AS n FROM points_ledger WHERE reason = ?').get('redeem').n, 1);
  // invalid input and unknown or inactive reward
  assert.equal((await redeemDiscount({ db, customerId: cid, rewardId: 'x', nonce: 'cccccccc3', now: NOW })).status, 400);
  assert.equal((await redeemDiscount({ db, customerId: cid, rewardId: rid, nonce: 'short', now: NOW })).status, 400);
  assert.equal((await redeemDiscount({ db, customerId: cid, rewardId: 999, nonce: 'dddddddd4', now: NOW })).status, 404);
  db.raw.prepare('UPDATE rewards SET active = 0').run();
  assert.equal((await redeemDiscount({ db, customerId: cid, rewardId: rid, nonce: 'eeeeeeee5', now: NOW })).status, 404);
  assert.equal((await redeemDiscount({ db: undefined, customerId: cid, rewardId: rid, nonce: 'ffffffff6', now: NOW })).status, 503);
});

test('F2 redeem: with no validity set the discount does not expire; a code that already exists is replaced by a new one, charging the points once', async () => {
  const db = newDb(); const cid = addCustomer(db);
  const rid = addReward(db, '$25 en tienda', 100, 2_500);
  give(db, cid, 300, 'purchase', 'purchase:1');
  const a = await redeemDiscount({ db, customerId: cid, rewardId: rid, nonce: 'aaaaaaaa1', now: NOW, code: 'DS-AAAA' });
  assert.equal(a.status, 200);
  assert.equal(db.raw.prepare('SELECT expires_at FROM store_discounts').get().expires_at, null);   // nothing invented
  const b = await redeemDiscount({ db, customerId: cid, rewardId: rid, nonce: 'bbbbbbbb2', now: NOW + 1, code: 'DS-AAAA' }); // collides
  assert.equal(b.status, 200); assert.notEqual(b.body.code, 'DS-AAAA'); assert.match(b.body.code, /^DS-[A-Z2-9]{4}$/);
  assert.equal(db.raw.prepare('SELECT COUNT(*) AS n FROM store_discounts').get().n, 2);
  assert.equal(db.raw.prepare('SELECT COUNT(*) AS n FROM points_ledger WHERE reason = ?').get('redeem').n, 2);
  assert.equal(balance(db, cid), 100);
});

test('G  redeem: two different requests racing for points that cover only one → exactly one wins', async () => {
  const db = newDb(); const cid = addCustomer(db);
  const rid = addReward(db, '$50 en tienda', 250, 5_000);
  give(db, cid, 300, 'purchase', 'purchase:1');
  const [a, b] = await Promise.all([
    redeemDiscount({ db, customerId: cid, rewardId: rid, nonce: 'raceaaaa1', now: NOW }),
    redeemDiscount({ db, customerId: cid, rewardId: rid, nonce: 'racebbbb2', now: NOW }),
  ]);
  assert.deepEqual([a.status, b.status].sort(), [200, 409]);
  assert.equal(balance(db, cid), 50); assert.equal(db.raw.prepare('SELECT COUNT(*) AS n FROM store_discounts').get().n, 1);
});

test('G2 discount codes: DS-XXXX, no look-alikes, forgiving input; state is derived (ready / used / expired)', () => {
  for (let i = 0; i < 50; i++) assert.match(newDiscountCode(), /^DS-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/);
  for (const [input, want] of [['ds-ab2d', 'DS-AB2D'], ['DS AB2D', 'DS-AB2D'], ['DSAB2D', 'DS-AB2D'], ['DS-AB20', ''], ['DS-AB2', ''], ['PT-ABCD-EFGH', ''], ['', ''], [null, '']]) assert.equal(normDiscountCode(input), want, String(input));
  assert.equal(discountState({ status: 'ready', expires_at: null }, NOW), 'ready');
  assert.equal(discountState({ status: 'ready', expires_at: NOW + 1 }, NOW), 'ready');
  assert.equal(discountState({ status: 'ready', expires_at: NOW }, NOW), 'expired');
  assert.equal(discountState({ status: 'used', expires_at: NOW - 5 }, NOW), 'used');           // used wins over expired
  assert.equal(discountState({ status: 'expired', expires_at: null }, NOW), 'expired');
});

test('G5 the QR of a discount is a link the phone camera opens in the admin; the admin reads the code back; it fits the QR', () => {
  const url = discountScanUrl('DS-K7M2');
  assert.equal(url, 'https://admin.panamatreasures.com/?c=DS-K7M2');
  assert.ok(new TextEncoder().encode(url).length <= 62);                                    // QR_MAX_BYTES (src/lib/qr.ts)
  assert.equal(qrModules(url).length > 0, true);
  assert.equal(adminFmt.codeFromQuery(new URL(url).search), 'DS-K7M2');
  assert.equal(adminFmt.codeFromQuery('?c=ds%20k7m2'), 'DS-K7M2');
  assert.equal(adminFmt.codeFromQuery('?c=PT-ABCD-EFGH'), 'PT-ABCD-EFGH');
  for (const bad of ['', '?', '?c=', '?c=DS-AB20', '?c=hacker', '?x=DS-K7M2']) assert.equal(adminFmt.codeFromQuery(bad), '', bad);
});

test('G3 points view: ready discounts (not used, not expired) and the levels with their benefits, the current one marked', async () => {
  const db = newDb(); const cid = addCustomer(db); const other = addCustomer(db, 'b@example.com');
  addReward(db, '$25 en tienda', 100, 2_500);
  give(db, cid, 600, 'purchase', 'purchase:1');
  setSetting(db, 'levels', JSON.stringify([{ name: 'Oro', min: 500, benefits: ['Acceso anticipado', 'Envoltura de regalo'] }, { name: 'Base', min: 0 }]));
  const ins = db.raw.prepare(`INSERT INTO store_discounts (code, customer_id, title, amount_cents, points_spent, status, created_at, expires_at, used_by, used_at) VALUES (?,?,?,?,?,?,?,?,?,?)`);
  ins.run('DS-READ', cid, 'A', 2_500, 100, 'ready', NOW - 3 * DAY_MS, NOW + 2 * DAY_MS, null, null);
  ins.run('DS-FORX', cid, 'B', 5_000, 250, 'ready', NOW - 2 * DAY_MS, null, null, null);
  ins.run('DS-USED', cid, 'C', 2_500, 100, 'used', NOW - 9 * DAY_MS, null, 'caja@x.com', NOW - DAY_MS);
  ins.run('DS-LATE', cid, 'D', 2_500, 100, 'ready', NOW - 9 * DAY_MS, NOW - DAY_MS, null, null);
  ins.run('DS-THEM', other, 'E', 2_500, 100, 'ready', NOW - DAY_MS, null, null, null);
  const v = await getPointsView(db, cid, NOW);
  assert.deepEqual(v.discounts, [{ code: 'DS-READ', amountCents: 2_500, expiresAt: NOW + 2 * DAY_MS }, { code: 'DS-FORX', amountCents: 5_000, expiresAt: null }]); // soonest to expire first
  assert.deepEqual(v.tiers, [{ name: 'Base', benefits: [], current: false }, { name: 'Oro', benefits: ['Acceso anticipado', 'Envoltura de regalo'], current: true }]);
  assert.equal(v.level?.name, 'Oro');
  const bare = await getPointsView(db, other, NOW);
  assert.deepEqual(bare.discounts.map((d) => d.code), ['DS-THEM']);
  assert.deepEqual(bare.tiers.map((t) => [t.name, t.current]), [['Base', true], ['Oro', false]]);   // 0 points earned is still the first level (min 0)
});

test('G4 settings: discount validity is a setting (unset = no expiry); level benefits are trimmed, capped and never invented', () => {
  assert.equal(settingsFrom([]).discountExpiryDays, null);
  assert.equal(settingsFrom([{ key: 'discount_expiry_days', value: '90' }]).discountExpiryDays, 90);
  assert.equal(settingsFrom([{ key: 'discount_expiry_days', value: '0' }]).discountExpiryDays, null);
  const lv = parseLevels(JSON.stringify([{ name: 'Oro', min: 5, benefits: ['  Uno  ', '', 7, 'x'.repeat(200), 'a', 'b', 'c', 'd', 'e', 'f', 'g'] }, { name: 'Base', min: 0, benefits: 'no' }]));
  assert.deepEqual(lv[0], { name: 'Base', min: 0, benefits: [] });
  assert.equal(lv[1].benefits[0], 'Uno'); assert.equal(lv[1].benefits.length, 8); assert.equal(lv[1].benefits[1].length, 120);
});

test('H  certificate codes: PT-XXXX-XXXX, no look-alikes, forgiving input, never a near miss', () => {
  const seen = new Set();
  for (let i = 0; i < 500; i++) {
    const c = newGiftCode();
    assert.match(c, /^PT-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/);
    assert.equal(normCode(c), c); seen.add(c);
  }
  assert.ok(seen.size > 495);
  assert.equal(normCode(' pt abcd efgh '), 'PT-ABCD-EFGH');
  assert.equal(normCode('PTABCDEFGH'), 'PT-ABCD-EFGH');
  for (const bad of ['', 'PT-ABC', 'PT-ABCD-EFG0', 'PT-ABCD-EFGI', 'XX-ABCD-EFGH', 'PT-ABCD-EFGHJ', null, 42]) assert.equal(normCode(bad), '', String(bad));
});

test('I  wallet: states, balances after partial use, only active cards count, nearest expiry in the list', () => {
  const base = { id: 1, code: 'PT-AAAA-BBBB', source: 'purchase', status: 'active', recipient_name: 'M', message: 'hola', buyer_name: 'Daniela', created_at: NOW, expires_at: null, reward_title: null };
  assert.equal(cardBalance({ amount_cents: 25_000, used_cents: 10_000 }), 15_000);
  assert.equal(cardState({ ...base, amount_cents: 25_000, used_cents: 0 }, NOW), 'active');
  assert.equal(cardState({ ...base, amount_cents: 25_000, used_cents: 25_000 }, NOW), 'used');
  assert.equal(cardState({ ...base, amount_cents: 25_000, used_cents: 0, expires_at: NOW - 1 }, NOW), 'expired');
  assert.equal(cardState({ ...base, amount_cents: 25_000, used_cents: 0, status: 'void' }, NOW), 'void');
  const v = buildWalletView([
    { ...base, id: 1, code: 'PT-AAAA-BBBB', amount_cents: 25_000, used_cents: 10_000 },
    { ...base, id: 2, code: 'PT-CCCC-DDDD', amount_cents: 5_000, used_cents: 5_000 },
    { ...base, id: 3, code: 'PT-EEEE-FFFF', amount_cents: 10_000, used_cents: 0, expires_at: NOW - 5 },
    { ...base, id: 4, code: 'PT-GGGG-HHHH', amount_cents: 5_000, used_cents: 0, source: 'reward', reward_title: 'Premio' },
  ], [], 195, NOW);
  assert.equal(v.certificatesCents, 15_000 + 5_000); // the active ones only
  assert.deepEqual(v.cards.map((c) => c.state), ['active', 'active', 'expired', 'used']);
  assert.equal(v.cards.find((c) => c.code === 'PT-GGGG-HHHH').from, 'Canjeado con puntos');
  assert.equal(v.cards.find((c) => c.code === 'PT-AAAA-BBBB').from, 'De: Daniela');
});

test('J  wallet from the database: the recipient claims by signing in with the e-mail it was sent to; nobody else can take it', async () => {
  const db = newDb();
  const buyer = addCustomer(db, 'daniela@example.com', 'Daniela'); const maria = addCustomer(db, 'maria@example.com', 'María'); const eve = addCustomer(db, 'eve@example.com', 'Eve');
  const pay = Number(db.raw.prepare(`INSERT INTO payments (customer_id, provider, purpose, amount_cents, status, order_payload, created_at) VALUES (?, 'yappy', 'gift_card', 25000, 'confirmed', '{}', ?)`).run(buyer, NOW).lastInsertRowid);
  db.raw.prepare(`INSERT INTO gift_cards (code, amount_cents, source, payment_id, buyer_customer_id, recipient_name, recipient_email, message, status, created_at) VALUES ('PT-AAAA-BBBB', 25000, 'purchase', ?, ?, 'María', 'maria@example.com', '¡Feliz Navidad!', 'active', ?)`).run(pay, buyer, NOW);
  const forEve = await getWalletView(db, { id: eve, email: 'eve@example.com' }, NOW + 1);
  assert.equal(forEve.cards.length, 0); assert.equal(forEve.claimedNow, 0);
  const forBuyer = await getWalletView(db, { id: buyer, email: 'daniela@example.com' }, NOW + 1);
  assert.equal(forBuyer.cards.length, 0); assert.deepEqual(forBuyer.sent.map((s) => [s.to, s.amountCents, s.claimed]), [['María', 25_000, false]]);
  const forMaria = await getWalletView(db, { id: maria, email: 'maria@example.com' }, NOW + 2);
  assert.equal(forMaria.claimedNow, 1); assert.equal(forMaria.cards[0].code, 'PT-AAAA-BBBB'); assert.equal(forMaria.certificatesCents, 25_000); assert.equal(forMaria.cards[0].from, 'De: Daniela');
  const again = await getWalletView(db, { id: maria, email: 'maria@example.com' }, NOW + 3);
  assert.equal(again.claimedNow, 0); assert.equal(again.cards.length, 1);
  const buyerAfter = await getWalletView(db, { id: buyer, email: 'daniela@example.com' }, NOW + 4);
  assert.equal(buyerAfter.sent[0].claimed, true);
  // a partial use at the counter shows in the balance
  const gid = db.raw.prepare('SELECT id FROM gift_cards').get().id;
  db.raw.prepare(`INSERT INTO gift_card_uses (gift_card_id, amount_cents, applied_by, at) VALUES (?, 10000, 'caja@pt.com', ?)`).run(gid, NOW + 5);
  const used = await getWalletView(db, { id: maria, email: 'maria@example.com' }, NOW + 6);
  assert.equal(used.cards[0].balanceCents, 15_000); assert.equal(used.certificatesCents, 15_000);
});

test('J2 a lingote bought for oneself says no «De:» (it would name its own owner)', async () => {
  const db = newDb();
  const me = addCustomer(db, 'ana@example.com', 'Ana Prueba');
  db.raw.prepare(`INSERT INTO gift_cards (code, amount_cents, source, buyer_customer_id, owner_customer_id, created_at) VALUES ('PT-AAAA-CCCC', 10000, 'purchase', ?, ?, ?)`).run(me, me, NOW);
  assert.equal((await getWalletView(db, { id: me, email: 'ana@example.com' }, NOW + 1)).cards[0].from, '');
});

test('K  gift order: the configured amounts, e-mail required, WhatsApp optional, text cleaned and capped', () => {
  const L = DEFAULT_GIFT_LIMITS;
  const ok = parseGiftOrder({ amountCents: 25_000, recipientName: '  María \n Pérez ', recipientEmail: ' MARIA@Example.com ', recipientWhatsapp: '+507 6000-0000', message: '¡Feliz Navidad!', method: 'yappy' }, L);
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.order, { amountCents: 25_000, recipientName: 'María Pérez', recipientEmail: 'maria@example.com', recipientWhatsapp: '50760000000', message: '¡Feliz Navidad!', method: 'yappy' });
  assert.equal(parseGiftOrder({ amountCents: 25_000, recipientName: 'M', recipientEmail: 'm@example.com', method: 'paguelofacil' }, L).ok, true); // no WhatsApp, no message
  const bad = parseGiftOrder({ amountCents: 12_345, recipientName: '', recipientEmail: 'nope', recipientWhatsapp: '12', method: 'cash' }, L);
  assert.equal(bad.ok, false); assert.deepEqual(bad.fields.sort(), ['amount', 'method', 'recipientEmail', 'recipientName', 'recipientWhatsapp']);
  assert.equal(parseGiftOrder(null, L).ok, false);
  // "Otro": any whole-dollar amount between the limits (the defaults are $25 to $2,000); fractions, below and above are refused
  const g = (amountCents, limits = L) => parseGiftOrder({ amountCents, recipientName: 'M', recipientEmail: 'm@example.com', method: 'yappy' }, limits).ok;
  assert.deepEqual([g(2_500), g(7_500), g(200_000), g(2_400), g(200_100), g(7_550), g(0), g(-5_000), g('abc')], [true, true, true, false, false, false, false, false, false]);
  assert.equal(parseGiftOrder({ amountCents: 25_000, recipientName: 'M', recipientEmail: 'm@example.com', method: 'yappy', message: 'x'.repeat(500) }, L).order.message.length, 200);
  // the shop's own limits win: $50 to $300 with quick buttons $50 and $300
  const mine = settingsFrom([{ key: 'gift_custom_min_cents', value: '5000' }, { key: 'gift_custom_max_cents', value: '30000' }, { key: 'gift_quick_amounts', value: '[30000,5000]' }]).gift;
  assert.deepEqual(mine, { quickCents: [5_000, 30_000], minCents: 5_000, maxCents: 30_000 });
  assert.deepEqual([g(5_000, mine), g(12_300, mine), g(30_000, mine), g(2_500, mine), g(30_100, mine), g(200_000, mine)], [true, true, true, false, false, false]);
  // an order that was ALREADY PAID is never refused for a limit changed later (null = only "positive whole dollars")
  assert.equal(g(200_000, null), true); assert.equal(g(2_550, null), false); assert.equal(g(0, null), false);
});

test('K2 gift limits: defaults when unset, and anything inconsistent falls back to ALL the defaults (never half applied)', () => {
  const D = DEFAULT_GIFT_LIMITS;
  assert.deepEqual(settingsFrom([]).gift, D);
  const bad = [
    [{ key: 'gift_custom_min_cents', value: '5000' }],                                                                                    // only one end
    [{ key: 'gift_custom_min_cents', value: '30000' }, { key: 'gift_custom_max_cents', value: '5000' }],                                    // min above max
    [{ key: 'gift_custom_min_cents', value: '5050' }, { key: 'gift_custom_max_cents', value: '20000' }],                                    // not whole dollars
    [{ key: 'gift_custom_min_cents', value: '5000' }, { key: 'gift_custom_max_cents', value: '99999999' }],                                // above the bound
  ];
  for (const rows of bad) assert.deepEqual(settingsFrom(rows).gift, D, JSON.stringify(rows));
  // quick buttons: invalid / out of range / too many / duplicates fall back to the defaults that fit the range (or the two ends)
  const r = (quick) => settingsFrom([{ key: 'gift_custom_min_cents', value: '5000' }, { key: 'gift_custom_max_cents', value: '60000' }, { key: 'gift_quick_amounts', value: quick }]).gift;
  assert.deepEqual(r('[10000,5000,10000]').quickCents, [5_000, 10_000]);
  assert.deepEqual(r('nope').quickCents, [10_000, 25_000, 50_000]);       // the default buttons that fit $50 to $600
  assert.deepEqual(r('[1000]').quickCents, [10_000, 25_000, 50_000]);     // below the minimum
  assert.deepEqual(r('[100,200,300,400,500,600,700]').quickCents, [10_000, 25_000, 50_000]);
  for (const x of ['[]', '[10050]']) assert.deepEqual(r(x).quickCents, [10_000, 25_000, 50_000], x);
  // the admin's plain-JS copy reads the same
  for (const rows of [[], ...bad, [{ key: 'gift_custom_min_cents', value: '5000' }, { key: 'gift_custom_max_cents', value: '60000' }, { key: 'gift_quick_amounts', value: '[60000,5000]' }]]) {
    assert.deepEqual(adminFmt.settingsFrom(rows).gift, settingsFrom(rows).gift, JSON.stringify(rows));
  }
});

test('K3 wishlist limits: the admin\'s plain-JS copy reads the same as the customer site, defaults included', () => {
  const row = (k, v) => ({ key: k, value: v });
  const sets = [
    [], [row('wish_goal_min_cents', '20000')], [row('wish_goal_min_cents', '300000'), row('wish_goal_max_cents', '20000')], [row('wish_goal_min_cents', '20050'), row('wish_goal_max_cents', '300000')],
    [row('wish_max_open', '0')], [row('wish_max_open', '51')], [row('wish_max_open', '7')], [row('wish_quick_cap_cents', '12345')], [row('wish_quick_cap_cents', '10000')],
    [row('wish_goal_min_cents', '20000'), row('wish_goal_max_cents', '300000'), row('wish_max_open', '2'), row('wish_quick_cap_cents', '25000')],
  ];
  for (const rows of sets) assert.deepEqual(adminFmt.settingsFrom(rows).wish, settingsFrom(rows).wish, JSON.stringify(rows));
  assert.deepEqual(settingsFrom([]).wish, { goalMinCents: 10_000, goalMaxCents: 1_000_000, maxOpen: 5, quickCapCents: 50_000 });
});

test('K4 customer-screen texts: the admin\'s plain-JS copy and the site agree; every draft is itself valid; the drafts are what customers read today', () => {
  assert.deepEqual(adminCopy.CLIENT_COPY, siteCopy.CLIENT_COPY);
  assert.equal(adminCopy.COPY_MAX, siteCopy.COPY_MAX);
  assert.equal(new Set(adminCopy.CLIENT_COPY.map((c) => c.id)).size, adminCopy.CLIENT_COPY.length);
  for (const c of adminCopy.CLIENT_COPY) {
    assert.equal(adminCopy.cleanCopy(c.id, c.def), c.def, c.id);
    assert.equal(siteCopy.cleanCopy(c.id, c.def), c.def, c.id);
    assert.ok(c.required.every((r) => c.vars.includes(r)), c.id);
  }
  const bad = ['', '   ', '<b>x</b>', 'Hola {nombre}', 'Hola {', 'x'.repeat(301), 123, null, '{enlace', '}{', 'Hola {monto} {monto}'];
  const probes = [['wish_reached', ...bad], ['wish_share_text', 'sin enlace', 'Mire {enlace}', 'Mire {enlace} y {enlace}', 'Mire {correo}'], ['goal_mail_subject', 'Meta {lista}', 'Meta', 'Hola {enlace} {lista}'], ['goal_mail_body', 'Entre en {enlace}', 'Sin enlace {lista}', 'Hola {nombre} {lista} {monto} {enlace}', 'Hola {correo} {enlace}'], ['wa_gift_text', 'Hola {monto} {nombre}', 'Hola {monto}'], ['whatsapp_number', '+507 6731-3004', '(507) 67313004', '0507', '1234567', '1234567890123456', 'abc', '50767313004']];
  for (const [id, ...vals] of probes) for (const v of vals) assert.equal(adminCopy.cleanCopy(id, v), siteCopy.cleanCopy(id, v), `${id} ${JSON.stringify(v)}`);
  assert.equal(adminCopy.cleanCopy('wish_reached', '<b>¡Meta!</b>  lista'), '¡Meta! lista');
  assert.equal(adminCopy.cleanCopy('whatsapp_number', '+507 6731-3004'), '50767313004');
  assert.equal(adminCopy.cleanCopy('wish_share_text', 'sin enlace'), null);
  assert.equal(adminCopy.cleanCopy('wish_reached', 'Hola {nombre}'), null);
  assert.equal(adminCopy.cleanCopy('nope', 'x'), null);
  const rows = [{ key: 'copy_wish_reached', value: 'Llegamos' }, { key: 'copy_wish_thanks', value: '' }, { key: 'copy_wish_share_text', value: 'sin enlace' }, { key: 'copy_nope', value: 'x' }, { key: 'point_value_cents', value: '100' }];
  assert.deepEqual(adminCopy.copyFrom(rows), { wish_reached: 'Llegamos' });
  assert.deepEqual(siteCopy.copyFrom(rows), { wish_reached: 'Llegamos' });
  const all = siteCopy.resolveCopy({ wish_reached: 'Llegamos', wish_thanks: 5, wish_share_text: 'sin enlace' });
  assert.equal(all.wish_reached, 'Llegamos');
  assert.equal(all.wish_thanks, '¡Gracias por su aporte!');           // not a string: the draft
  assert.equal(all.wish_share_text, 'Te comparto mi wishlist de Panama Treasures: {enlace}'); // invalid: the draft
  assert.deepEqual(adminCopy.resolveCopy({ wish_reached: 'Llegamos' }), siteCopy.resolveCopy({ wish_reached: 'Llegamos' }));
  assert.deepEqual(siteCopy.DEFAULT_COPY, siteCopy.resolveCopy({}));
  assert.equal(siteCopy.DEFAULT_COPY.whatsapp_number, '50767313004');
  assert.equal(siteCopy.fillCopy('Hola, quiero regalar un lingote de {monto} a {nombre}.', { monto: '$250', nombre: 'Ana' }), 'Hola, quiero regalar un lingote de $250 a Ana.');
  assert.equal(siteCopy.fillCopy('A {nombre} B', {}), 'A  B');
});

function confirmedPayment(db, buyer, order, status = 'confirmed') {
  return Number(db.raw.prepare(`INSERT INTO payments (customer_id, provider, purpose, amount_cents, status, order_payload, created_at) VALUES (?, 'yappy', 'gift_card', ?, ?, ?, ?)`)
    .run(buyer, order.amountCents, status, JSON.stringify(order), NOW).lastInsertRowid);
}
const ORDER = { amountCents: 50_000, recipientName: 'María', recipientEmail: 'maria@example.com', recipientWhatsapp: '', message: 'Feliz Navidad' };

test('L2 a PAID order is never lost because the shop changed its limits afterwards', async () => {
  const db = newDb(); const buyer = addCustomer(db, 'daniela@example.com', 'Daniela');
  setSetting(db, 'gift_custom_min_cents', '5000'); setSetting(db, 'gift_custom_max_cents', '30000'); setSetting(db, 'gift_quick_amounts', '[5000,30000]');
  const big = { ...ORDER, amountCents: 150_000 }; // paid when the limit was higher: $1,500 is now above the shop's $300
  const pid = confirmedPayment(db, buyer, big);
  const r = await createGiftCardFromPayment({ db, paymentId: pid, now: NOW, code: 'PT-ABCD-EFGH' });
  assert.equal(r.created, true); assert.equal(r.amountCents, 150_000);
});

test('L  a certificate is born only from a CONFIRMED payment, once, and pays the buyer’s points once', async () => {
  const db = newDb(); const buyer = addCustomer(db, 'daniela@example.com', 'Daniela');
  setSetting(db, 'point_value_cents', '100'); setSetting(db, 'gift_expiry_days', '90');
  const pending = confirmedPayment(db, buyer, ORDER, 'pending');
  assert.deepEqual(await createGiftCardFromPayment({ db, paymentId: pending, now: NOW }), { error: 'not_confirmed' });
  assert.equal(db.raw.prepare('SELECT COUNT(*) AS n FROM gift_cards').get().n, 0);
  assert.deepEqual(await createGiftCardFromPayment({ db, paymentId: 999, now: NOW }), { error: 'not_found' });
  const pid = confirmedPayment(db, buyer, ORDER);
  const first = await createGiftCardFromPayment({ db, paymentId: pid, now: NOW, code: 'PT-ABCD-EFGH' });
  assert.equal(first.code, 'PT-ABCD-EFGH'); assert.equal(first.created, true); assert.equal(first.buyerName, 'Daniela'); assert.equal(first.recipientEmail, 'maria@example.com');
  assert.equal(balance(db, buyer), 5); // $500 × 1% = $5 = 5 points at $1 each
  const card = db.raw.prepare('SELECT * FROM gift_cards').get();
  assert.equal(card.owner_customer_id, null); assert.equal(card.expires_at, NOW + 90 * DAY_MS); assert.equal(card.status, 'active');
  // the webhook fires again: same card back, nothing more written
  const second = await createGiftCardFromPayment({ db, paymentId: pid, now: NOW + 5, code: 'PT-ZZZZ-ZZZZ' });
  assert.equal(second.code, 'PT-ABCD-EFGH'); assert.equal(second.created, false);
  assert.equal(db.raw.prepare('SELECT COUNT(*) AS n FROM gift_cards').get().n, 1); assert.equal(balance(db, buyer), 5);
  // a payment whose stored order does not match its amount is refused (never trust a half-written order)
  const tampered = confirmedPayment(db, buyer, { ...ORDER, amountCents: 100_000 }); db.raw.prepare('UPDATE payments SET amount_cents = 10000 WHERE id = ?').run(tampered);
  assert.deepEqual(await createGiftCardFromPayment({ db, paymentId: tampered, now: NOW }), { error: 'bad_order' });
});

test('M  without a point value the certificate is still issued (the buyer paid) and the buyer simply earns 0 until the shop sets it', async () => {
  const db = newDb(); const buyer = addCustomer(db);
  const pid = confirmedPayment(db, buyer, ORDER);
  const r = await createGiftCardFromPayment({ db, paymentId: pid, now: NOW });
  assert.ok(r.code); assert.equal(balance(db, buyer), 0);
});

test('N  the gift e-mail names the amount and the sender, escapes what people typed, and points to the wallet', () => {
  const m = buildGiftMail({ recipientName: 'María <b>', buyerName: 'Daniela', amountCents: 25_000, message: '¡Feliz "Navidad"!', expiresAt: NOW }, 'https://panamatreasures.com');
  assert.match(m.subject, /Daniela le regaló un lingote de \$250/);
  assert.match(m.text, /https:\/\/panamatreasures\.com\/cuenta\/billetera/);
  assert.ok(!m.html.includes('<b>')); assert.ok(m.html.includes('&lt;b&gt;'));
  assert.ok(!m.text.includes('PT-')); // the code itself is never e-mailed: the recipient sees it signed in
});

test('N2 the admin sends the same gift e-mail as the site, and sells the same amounts', () => {
  const c = { recipientName: 'María <b>', buyerName: 'Daniela', amountCents: 25_000, message: '¡Feliz "Navidad"!', expiresAt: NOW };
  for (const x of [c, { ...c, buyerName: '', message: '', expiresAt: null }]) assert.deepEqual(giftMail(x, 'https://panamatreasures.com'), buildGiftMail(x, 'https://panamatreasures.com'));
  for (const cents of [0, 2_400, 2_500, 2_550, 25_000, 200_000, 200_100]) assert.equal(adminFmt.isGiftAmount(cents, DEFAULT_GIFT_LIMITS), isGiftAmount(cents, DEFAULT_GIFT_LIMITS), String(cents));
});

test('N3 a lingote created in the admin lands in the Bóveda of the person who receives it', async () => {
  const db = newDb();
  const c = db.raw.prepare(`INSERT INTO customers (email, name, whatsapp, consent_on, consent_version, created_at) VALUES (?,?,'',1,'v',1)`);
  c.run('beto@example.com', 'Beto'); c.run('caro@example.com', 'Caro');
  assert.equal(await createOffsiteCard(db, { code: 'PT-ABCD-EFGH', amountCents: 25_000, recipientName: 'Caro', recipientWhatsapp: '', recipientEmail: 'caro@example.com', message: '', now: NOW, expiresAt: null, customerId: 1, requestId: 'req-0000-0000-0001', method: 'cash', reference: '', pointsPending: 2, multiplier: 1, actor: 'duena@x.com' }), true);
  const w = await getWalletView(db, { id: 2, email: 'caro@example.com' }, NOW + 1);
  assert.equal(w.claimedNow, 1); assert.equal(w.certificatesCents, 25_000); assert.equal(w.points, 0);
  assert.equal((await getWalletView(db, { id: 1, email: 'beto@example.com' }, NOW + 2)).sent.length, 1);
});

test('O  formatting: dollars without cents when whole, Panama dates (UTC-5)', () => {
  assert.equal(usd(25_000), '$250'); assert.equal(usd(100_000), '$1,000'); assert.equal(usd(1_250), '$12.50'); assert.equal(usd(5), '$0.05');
  assert.equal(formatDate(Date.UTC(2026, 11, 25, 3, 0, 0)), '24 de diciembre de 2026'); // 03:00 UTC is still the 24th in Panama
  assert.equal(formatDate(Date.UTC(2026, 11, 25, 12, 0, 0)), '25 de diciembre de 2026');
});

test('P  parity: the admin (plain JS) and the customer site (TypeScript) compute the same points, codes, dollars and states', () => {
  const rows = [{ key: 'point_value_cents', value: '25' }, { key: 'earn_percent', value: '3' }, { key: 'multiplier', value: '2' }, { key: 'levels', value: '[{"name":"Oro","min":500},{"name":"Base","min":0}]' }];
  const a = adminFmt.settingsFrom(rows); const b = settingsFrom(rows);
  assert.deepEqual([a.pointValueCents, a.earnPercent, a.multiplier, a.levels], [b.pointValueCents, b.earnPercent, b.multiplier, b.levels]);
  for (const cents of [1, 99, 100, 12_345, 99_999, 500_000, 1_234_567]) assert.deepEqual(adminFmt.earnPoints(cents, a), earnForPurchase(cents, b), String(cents));
  assert.deepEqual(adminFmt.earnPoints(1000, adminFmt.settingsFrom([])), earnForPurchase(1000, settingsFrom([])));
  for (const c of ['pt-abcd-efgh', 'PTABCDEFGH', 'PT-ABCD-EFG0', '', 'PT-ABCD-EFGHJ']) assert.equal(adminFmt.normCode(c), normCode(c), c);
  for (const c of [0, 5, 100, 1250, 25_000, 100_000]) assert.equal(adminFmt.usd(c), usd(c), String(c));
  const rows2 = [{ key: 'discount_expiry_days', value: '45' }, { key: 'levels', value: JSON.stringify([{ name: 'Oro', min: 5, benefits: ['  Uno ', '', 3, 'x'.repeat(200), 'a', 'b', 'c', 'd', 'e', 'f', 'g'] }, { name: 'Base', min: 0 }]) }];
  assert.deepEqual(adminFmt.settingsFrom(rows2), { ...adminFmt.settingsFrom(rows2), ...settingsFrom(rows2), pointValueCents: null, earnPercent: 1, multiplier: 1, giftExpiryDays: null });
  assert.equal(adminFmt.settingsFrom(rows2).discountExpiryDays, 45);
  for (const c of ['ds-ab2d', 'DS AB2D', 'DSAB2D', 'DS-AB20', 'DS-AB2', 'PT-ABCD-EFGH', '']) assert.equal(adminFmt.normDiscountCode(c), normDiscountCode(c), c);
  for (const [st, exp] of [['ready', null], ['ready', NOW + 1], ['ready', NOW], ['used', NOW - 5], ['expired', null]]) assert.equal(adminFmt.discountState({ status: st, expiresAt: exp }, NOW), discountState({ status: st, expires_at: exp }, NOW), `${st} ${exp}`);
  const card = { amountCents: 25_000, usedCents: 5_000, status: 'active', expiresAt: NOW + 5 };
  for (const now of [NOW, NOW + 10]) assert.equal(adminFmt.cardState(card, now), cardState({ amount_cents: 25_000, used_cents: 5_000, status: 'active', expires_at: NOW + 5 }, now));
});

test('gift by WhatsApp: the message always names who receives it, even with a text the shop edited', async () => {
  const { giftWaText, DEFAULT_COPY } = await import('../src/lib/client-copy-logic.ts');
  const v = { monto: '$250', nombre: 'Caro Ruiz', correo: 'caro@example.com' };
  assert.equal(giftWaText(DEFAULT_COPY.wa_gift_text, v), 'Hola, quiero regalar un lingote de $250 a Caro Ruiz (caro@example.com).');
  assert.equal(giftWaText('Quiero un lingote de {monto} para {nombre}.', v), 'Quiero un lingote de $250 para Caro Ruiz. Lo recibe: caro@example.com.');
  assert.equal(giftWaText('Quiero regalar {monto}.', v), 'Quiero regalar $250. Lo recibe: Caro Ruiz, caro@example.com.');
});
