// Lealtad (3.0) in the admin: who may do what, a purchase earns points only when an owner approves it (and only once, and never without a value for a
// point), the ledger only ever grows, a certificate cannot be spent twice or past its balance, and every sensitive action leaves an audit row.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import worker from '../src/index.js';
import { allowedRoles, can, tabsFor } from '../src/lib/roles.js';
import { buildNav } from '../public/admin/nav.js';
import { cardState, earnPoints, normCode, parseUsdToCents, settingsFrom, usd } from '../public/admin/loyalty-format.js';
import { parseAdjust, parsePurchase, parseSettings, parseUse, parseUseDiscount } from '../src/lib/loyalty.js';
import { levelsFromRows } from '../public/admin/loyalty.js';
import { memoryDb } from './helpers.mjs';
import { getPublicWishlist } from '../../src/lib/wishlist-logic.ts';
import { buildReport, parseOrder, parseWeeks, weekList, weekStartMs, weekStartPanama } from '../src/lib/loyalty-reports.js';

globalThis.document ??= undefined; // loyalty.js only touches the DOM inside its render functions

const call = (db, email, path, init = {}) => worker.fetch(
  new Request(`http://localhost:8788${path}`, { ...init, headers: { 'X-Dev-Email': email, 'X-Requested-With': 'admin', 'Content-Type': 'application/json', ...(init.headers || {}) } }),
  { DEV_ADMIN_EMAIL: 'owner@localhost', DB: db },
);
const send = (db, email, method, path, body) => call(db, email, path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
const OWNER = 'boss@x.com'; const SALES = 'sales@x.com'; const EDITOR = 'ed@x.com';
const DAY = 86_400_000;

function fixture({ pointValue = true } = {}) {
  const db = memoryDb();
  db.raw.exec(`INSERT INTO admin_users (email, role) VALUES ('${SALES}','sales'), ('${EDITOR}','editor'), ('${OWNER}','owner')`);
  const c = db.raw.prepare(`INSERT INTO customers (email, name, whatsapp, consent_on, consent_version, created_at) VALUES (?,?,?,?,?,?)`);
  c.run('ana@example.com', 'Ana Prueba', '50760000000', 1, 'v', 1); c.run('beto@example.com', 'Beto', '', 1, 'v', 2);
  if (pointValue) db.raw.exec(`INSERT INTO loyalty_settings (key, value, updated_by, updated_at) VALUES ('point_value_cents', '100', 't', 1)`); // one point = $1
  return db;
}
const balance = (db, id) => Number(db.raw.prepare('SELECT COALESCE(SUM(delta),0) AS b FROM points_ledger WHERE customer_id = ?').get(id).b);
const events = (db) => db.raw.prepare('SELECT entity, field, actor FROM loyalty_events ORDER BY id').all().map((r) => ({ ...r }));
const addCard = (db, over = {}) => {
  const r = { code: 'PT-ABCD-EFGH', amount: 25_000, status: 'active', expires: null, owner: 1, ...over };
  return Number(db.raw.prepare(`INSERT INTO gift_cards (code, amount_cents, source, buyer_customer_id, owner_customer_id, recipient_name, recipient_email, message, status, created_at, expires_at) VALUES (?, ?, 'purchase', 2, ?, 'Ana', 'ana@example.com', 'Feliz Navidad', ?, ?, ?)`)
    .run(r.code, r.amount, r.owner, r.status, Date.now() - DAY, r.expires).lastInsertRowid);
};

test('roles: the team loads purchases and uses certificates; only an owner decides, adjusts, voids and sets the rules', () => {
  for (const r of ['owner', 'editor', 'sales']) {
    for (const [m, p] of [['GET', '/admin/api/loyalty/summary'], ['POST', '/admin/api/loyalty/purchases'], ['GET', '/admin/api/loyalty/customers'], ['GET', '/admin/api/loyalty/cards'], ['POST', '/admin/api/loyalty/cards/use']]) {
      assert.equal(can(r, m, p), true, `${r} ${m} ${p}`);
    }
  }
  for (const p of ['/admin/api/loyalty/purchases/approve', '/admin/api/loyalty/purchases/reject', '/admin/api/loyalty/adjust', '/admin/api/loyalty/cards/void', '/admin/api/loyalty/settings', '/admin/api/loyalty/rewards', '/admin/api/loyalty/rewards/3']) {
    assert.deepEqual(allowedRoles('POST', p), ['owner'], p);
  }
  assert.deepEqual(allowedRoles('GET', '/admin/api/loyalty/anything-new'), ['owner', 'editor', 'sales']); // the area itself; owner-only parts are listed above it
  assert.deepEqual(tabsFor('sales').filter((t) => t.startsWith('loyalty')), ['loyalty-purchases', 'loyalty-points', 'loyalty-cards']);
  assert.deepEqual(tabsFor('owner').filter((t) => t.startsWith('loyalty')), ['loyalty-summary', 'loyalty-purchases', 'loyalty-points', 'loyalty-cards', 'loyalty-wishlists', 'loyalty-reports', 'loyalty-settings', 'loyalty-texts']);
  assert.equal(buildNav(tabsFor('sales')).find((e) => e.id === 'loyalty').views.some((v) => v.id === 'loyalty-settings'), false);
});

test('money helpers: dollars typed by a person become exact cents; codes are forgiving; the points formula matches the brief', () => {
  assert.equal(parseUsdToCents('1,250.50'), 125_050); assert.equal(parseUsdToCents('$300'), 30_000); assert.equal(parseUsdToCents('0.05'), 5);
  for (const bad of ['', '0', '-5', '12.345', 'abc', '1e3', '99999999', null]) assert.equal(parseUsdToCents(bad), null, String(bad));
  assert.equal(usd(125_050), '$1,250.50'); assert.equal(usd(30_000), '$300');
  assert.equal(normCode('pt abcd efgh'), 'PT-ABCD-EFGH'); assert.equal(normCode('PT-ABCD-EFG0'), '');
  assert.deepEqual(earnPoints(500_000, settingsFrom([{ key: 'point_value_cents', value: '100' }])), { points: 50, multiplier: 1 });
  assert.deepEqual(earnPoints(500_000, settingsFrom([])), { error: 'point_value_unset' });
  assert.equal(cardState({ amountCents: 100, usedCents: 0, status: 'active', expiresAt: 5 }, 10), 'expired');
  assert.deepEqual(levelsFromRows([{ name: ' Coleccionista ', min: '0', benefits: '' }, { name: '', min: '', benefits: '  ' }, { name: 'Oro', min: '500', benefits: 'Acceso anticipado\n\n Envoltura de regalo ' }]),
    [{ name: 'Coleccionista', min: 0, benefits: [] }, { name: 'Oro', min: 500, benefits: ['Acceso anticipado', 'Envoltura de regalo'] }]);
  assert.equal(Number.isNaN(levelsFromRows([{ name: 'Oro', min: '', benefits: '' }])[0].min), true); // a level without points is sent as invalid, never guessed
});

test('parsers: unknown keys, bad amounts and missing reasons are refused with the field named', () => {
  assert.equal(parsePurchase({ customerId: 1, amountUsd: '12.5', note: 'x' }).amountCents, 1250);
  assert.deepEqual(parsePurchase({ customerId: 0, amountUsd: 'x' }).err.fields, { customerId: 'invalid', amountUsd: 'invalid' });
  assert.deepEqual(parsePurchase({ customerId: 1, amountUsd: '5', hacker: 1 }).err.fields, { hacker: 'unknown' });
  assert.deepEqual(parseAdjust({ customerId: 1, delta: 0, note: 'ab' }).err.fields, { delta: 'invalid', note: 'invalid' });
  assert.deepEqual(parseAdjust({ customerId: 1, delta: -50, note: 'Corrección' }), { customerId: 1, delta: -50, note: 'Corrección' });
  assert.equal(parseUse({ code: 'PT-ABCD-EFGH', all: true }).amountCents, null);
  assert.deepEqual(parseUse({ code: 'x', amountUsd: '0' }).err.fields, { code: 'invalid', amountUsd: 'invalid' });
  assert.deepEqual(parseSettings({ pointValueUsd: '1', earnPercent: 2, multiplier: 2, giftExpiryDays: '', levels: [{ name: 'Oro', min: 500 }] }),
    { sets: { point_value_cents: '100', earn_percent: '2', multiplier: '2', levels: '[{"name":"Oro","min":500,"benefits":[]}]' }, clears: ['gift_expiry_days'] });
  assert.deepEqual(parseSettings({ discountExpiryDays: 90, levels: [{ name: 'Oro', min: 500, benefits: ['Envoltura de regalo'] }] }),
    { sets: { discount_expiry_days: '90', levels: '[{"name":"Oro","min":500,"benefits":["Envoltura de regalo"]}]' }, clears: [] });
  assert.deepEqual(parseSettings({ discountExpiryDays: '' }), { sets: {}, clears: ['discount_expiry_days'] });
  assert.deepEqual(parseSettings({ giftPartialUse: false }), { sets: { gift_partial_use: '0' }, clears: [] });
  assert.deepEqual(parseSettings({ giftPartialUse: true }), { sets: { gift_partial_use: '1' }, clears: [] });
  assert.deepEqual(parseSettings({ giftPartialUse: 'no' }).err.fields, { giftPartialUse: 'invalid' });
  assert.deepEqual(parseSettings({ discountExpiryDays: 0 }).err.fields, { discountExpiryDays: 'invalid' });
  // lingote amounts (Admin → Lealtad → Ajustes): whole dollars, min <= max, 1 to 6 distinct quick amounts inside the range; all three together
  const G = (o) => parseSettings({ giftCustomMinUsd: 25, giftCustomMaxUsd: 2000, giftQuickAmountsUsd: [100, 250], ...o });
  assert.deepEqual(G({}), { sets: { gift_custom_min_cents: '2500', gift_custom_max_cents: '200000', gift_quick_amounts: '[10000,25000]' }, clears: [] });
  assert.deepEqual(G({ giftQuickAmountsUsd: [500, '100', 250] }).sets.gift_quick_amounts, '[10000,25000,50000]');
  assert.deepEqual(parseSettings({ giftCustomMinUsd: '', giftCustomMaxUsd: null, giftQuickAmountsUsd: [] }), { sets: {}, clears: ['gift_custom_min_cents', 'gift_custom_max_cents', 'gift_quick_amounts'] });
  assert.deepEqual(G({ giftCustomMinUsd: 3000 }).err.fields, { giftCustomMinUsd: 'invalid', giftQuickAmountsUsd: 'invalid' });   // min above max (and the buttons fall outside)
  assert.deepEqual(G({ giftCustomMinUsd: '25.5' }).err.fields, { giftCustomMinUsd: 'invalid' });                                   // cents are not allowed
  assert.deepEqual(G({ giftCustomMaxUsd: 50_001 }).err.fields, { giftCustomMaxUsd: 'invalid' });                                   // above $50,000
  assert.deepEqual(G({ giftCustomMaxUsd: '' }).err.fields, { giftCustomMaxUsd: 'invalid' });                                       // one end empty, the rest not
  for (const q of [[], [100, 100], [1, 2, 3, 4, 5, 6, 7], [100, 5000], [100.5], ['x'], 'nope', [100, '']]) assert.deepEqual(G({ giftQuickAmountsUsd: q }).err.fields, { giftQuickAmountsUsd: 'invalid' }, JSON.stringify(q));
  // customer-screen texts: each text on its own; empty = cleared (back to the draft); invalid = refused as copy_<id>; unknown id = refused as copy
  assert.deepEqual(parseSettings({ copy: { wish_reached: '  ¡Llegamos!  ', whatsapp_number: '+507 6731-3004', wish_thanks: '' } }), { sets: { copy_wish_reached: '¡Llegamos!', copy_whatsapp_number: '50767313004' }, clears: ['copy_wish_thanks'] });
  assert.deepEqual(parseSettings({ copy: { wish_reached: null } }), { sets: {}, clears: ['copy_wish_reached'] });
  assert.deepEqual(parseSettings({ copy: { wish_share_text: 'sin enlace' } }).err.fields, { copy_wish_share_text: 'invalid' });
  assert.deepEqual(parseSettings({ copy: { wish_reached: 'Hola {nombre}', whatsapp_number: 'abc' } }).err.fields, { copy_wish_reached: 'invalid', copy_whatsapp_number: 'invalid' });
  assert.deepEqual(parseSettings({ copy: { nope: 'x' } }).err.fields, { copy: 'invalid' });
  assert.deepEqual(parseSettings({ copy: ['x'] }).err.fields, { copy: 'invalid' });
  assert.deepEqual(parseSettings({ copy: 'x' }).err.fields, { copy: 'invalid' });
  // wishlist limits: the four travel together; the range needs min <= max; the open lists are a whole number 1..50
  const WL = (o) => parseSettings({ wishGoalMinUsd: 100, wishGoalMaxUsd: 10000, wishMaxOpen: 5, wishQuickCapUsd: 500, ...o });
  assert.deepEqual(WL({}), { sets: { wish_goal_min_cents: '10000', wish_goal_max_cents: '1000000', wish_max_open: '5', wish_quick_cap_cents: '50000' }, clears: [] });
  assert.deepEqual(parseSettings({ wishGoalMinUsd: '', wishGoalMaxUsd: null, wishMaxOpen: '', wishQuickCapUsd: '' }), { sets: {}, clears: ['wish_goal_min_cents', 'wish_goal_max_cents', 'wish_max_open', 'wish_quick_cap_cents'] });
  assert.deepEqual(WL({ wishGoalMinUsd: 20000 }).err.fields, { wishGoalMinUsd: 'invalid' });                    // min above max
  assert.deepEqual(WL({ wishGoalMinUsd: 99.5 }).err.fields, { wishGoalMinUsd: 'invalid' });                     // not whole dollars
  assert.deepEqual(WL({ wishGoalMaxUsd: 50001 }).err.fields, { wishGoalMaxUsd: 'invalid' });                    // above the bound
  for (const n of [0, 51, 2.5, 'x', '']) assert.deepEqual(WL({ wishMaxOpen: n }).err.fields, { wishMaxOpen: 'invalid' }, String(n));
  for (const n of [0, 50001, 1.5, 'x', '']) assert.deepEqual(WL({ wishQuickCapUsd: n }).err.fields, { wishQuickCapUsd: 'invalid' }, String(n));
  assert.deepEqual(parseSettings({ wishMaxOpen: 3 }).err.fields, { wishGoalMinUsd: 'invalid', wishGoalMaxUsd: 'invalid', wishQuickCapUsd: 'invalid' }); // sent alone: the four must travel together
  assert.deepEqual(parseSettings({ giftCustomMinUsd: 25 }).err.fields, { giftCustomMaxUsd: 'invalid', giftQuickAmountsUsd: 'invalid' }); // sent alone: the three must travel together
  assert.deepEqual(parseUseDiscount({ code: 'ds ab2d' }), { code: 'DS-AB2D' });
  assert.deepEqual(parseUseDiscount({ code: 'PT-ABCD-EFGH' }).err.fields, { code: 'invalid' });
  assert.deepEqual(parseUseDiscount({ code: 'DS-AB2D', amountUsd: 5 }).err.fields, { amountUsd: 'unknown' });
  assert.deepEqual(parseSettings({ multiplier: 3, earnPercent: 0, levels: [{ name: '', min: 1 }] }).err.fields, { earnPercent: 'invalid', multiplier: 'invalid', levels: 'invalid' });
});

test('purchase: anyone on the team loads it, it earns NOTHING until an owner approves; the owner approval writes one ledger row, once', async () => {
  const db = fixture();
  const posted = await send(db, SALES, 'POST', '/admin/api/loyalty/purchases', { customerId: 1, amountUsd: '5000', note: 'Rolex Datejust' });
  assert.equal(posted.status, 201);
  const { purchase } = await posted.json();
  assert.deepEqual([purchase.status, purchase.amountCents, purchase.customerEmail], ['pending', 500_000, 'ana@example.com']);
  assert.equal(balance(db, 1), 0);
  for (const who of [SALES, EDITOR]) assert.equal((await send(db, who, 'POST', '/admin/api/loyalty/purchases/approve', { id: purchase.id })).status, 403, who);
  assert.equal(balance(db, 1), 0);
  const ok = await send(db, OWNER, 'POST', '/admin/api/loyalty/purchases/approve', { id: purchase.id });
  assert.equal(ok.status, 200);
  const out = await ok.json();
  assert.equal(out.points, 50); assert.equal(out.purchase.status, 'approved'); assert.equal(out.purchase.points, 50);
  assert.equal(balance(db, 1), 50);
  const row = db.raw.prepare('SELECT * FROM points_ledger').get();
  assert.deepEqual([row.reason, row.ref, row.created_by, row.multiplier, row.note], ['purchase', `purchase:${purchase.id}`, OWNER, 1, 'Rolex Datejust']);
  const again = await send(db, OWNER, 'POST', '/admin/api/loyalty/purchases/approve', { id: purchase.id });
  assert.equal(again.status, 409); assert.equal((await again.json()).error, 'purchase_not_pending');
  assert.equal(balance(db, 1), 50);
  assert.deepEqual(events(db), [{ entity: 'purchase', field: 'approved', actor: OWNER }]);
});

test('approving with the x2 campaign on doubles the points and says so on the movement', async () => {
  const db = fixture();
  assert.equal((await send(db, OWNER, 'PUT', '/admin/api/loyalty/settings', { multiplier: 2 })).status, 200);
  const { purchase } = await (await send(db, SALES, 'POST', '/admin/api/loyalty/purchases', { customerId: 1, amountUsd: '1000' })).json();
  assert.equal((await (await send(db, OWNER, 'POST', '/admin/api/loyalty/purchases/approve', { id: purchase.id })).json()).points, 20);
  assert.equal(db.raw.prepare('SELECT multiplier FROM points_ledger').get().multiplier, 2);
  assert.ok(events(db).some((e) => e.field === 'multiplier_on'));
});

test('without a value for a point nothing is approved and nothing is invented', async () => {
  const db = fixture({ pointValue: false });
  const { purchase } = await (await send(db, SALES, 'POST', '/admin/api/loyalty/purchases', { customerId: 1, amountUsd: '1000' })).json();
  const res = await send(db, OWNER, 'POST', '/admin/api/loyalty/purchases/approve', { id: purchase.id });
  assert.equal(res.status, 409); assert.equal((await res.json()).error, 'point_value_unset');
  assert.equal(db.raw.prepare('SELECT status FROM store_purchases').get().status, 'pending');
  assert.equal(db.raw.prepare('SELECT COUNT(*) AS n FROM points_ledger').get().n, 0);
});

test('a purchase too small for one point is approved with no ledger row; a rejection needs a reason and earns nothing', async () => {
  const db = fixture();
  const mk = async (amountUsd) => (await (await send(db, SALES, 'POST', '/admin/api/loyalty/purchases', { customerId: 1, amountUsd })).json()).purchase.id;
  const small = await mk('50'); // 1% of $50 = $0.50 < one point ($1)
  const res = await (await send(db, OWNER, 'POST', '/admin/api/loyalty/purchases/approve', { id: small })).json();
  assert.equal(res.points, 0); assert.equal(res.purchase.status, 'approved'); assert.equal(balance(db, 1), 0);
  const big = await mk('2000');
  assert.equal((await send(db, OWNER, 'POST', '/admin/api/loyalty/purchases/reject', { id: big })).status, 400);
  const rej = await send(db, OWNER, 'POST', '/admin/api/loyalty/purchases/reject', { id: big, reason: 'Monto equivocado' });
  assert.equal((await rej.json()).purchase.rejectReason, 'Monto equivocado');
  assert.equal(balance(db, 1), 0);
  assert.equal((await send(db, OWNER, 'POST', '/admin/api/loyalty/purchases/approve', { id: big })).status, 409);
});

test('a purchase for a customer that does not exist (or cancelled their data) is refused', async () => {
  const db = fixture();
  assert.equal((await send(db, SALES, 'POST', '/admin/api/loyalty/purchases', { customerId: 99, amountUsd: '10' })).status, 404);
  db.raw.exec(`UPDATE customers SET anonymized_at = 5 WHERE id = 2`);
  assert.equal((await send(db, SALES, 'POST', '/admin/api/loyalty/purchases', { customerId: 2, amountUsd: '10' })).status, 404);
});

test('points adjustment: owner only, always a ledger row with a reason and a name, never below zero, never an edit', async () => {
  const db = fixture();
  assert.equal((await send(db, SALES, 'POST', '/admin/api/loyalty/adjust', { customerId: 1, delta: 10, note: 'cortesía' })).status, 403);
  assert.equal((await send(db, OWNER, 'POST', '/admin/api/loyalty/adjust', { customerId: 1, delta: 10, note: '' })).status, 400);
  assert.equal((await send(db, OWNER, 'POST', '/admin/api/loyalty/adjust', { customerId: 1, delta: 40, note: 'Cortesía por demora' })).status, 200);
  assert.equal(balance(db, 1), 40);
  const over = await send(db, OWNER, 'POST', '/admin/api/loyalty/adjust', { customerId: 1, delta: -41, note: 'Corrección' });
  assert.equal(over.status, 409); assert.equal((await over.json()).error, 'not_enough_points'); assert.equal(balance(db, 1), 40);
  assert.equal((await send(db, OWNER, 'POST', '/admin/api/loyalty/adjust', { customerId: 1, delta: -40, note: 'Corrección' })).status, 200);
  assert.equal(balance(db, 1), 0);
  const rows = db.raw.prepare(`SELECT delta, reason, note, created_by FROM points_ledger ORDER BY id`).all().map((r) => ({ ...r }));
  assert.deepEqual(rows, [{ delta: 40, reason: 'adjustment', note: 'Cortesía por demora', created_by: OWNER }, { delta: -40, reason: 'adjustment', note: 'Corrección', created_by: OWNER }]);
  assert.equal((await send(db, OWNER, 'POST', '/admin/api/loyalty/adjust', { customerId: 99, delta: 5, note: 'Prueba' })).status, 404);
  assert.equal(events(db).filter((e) => e.field === 'points_adjusted').length, 2);
});

test('customer search needs 2 letters, finds by e-mail or name, hides the cancelled ones; detail shows the ledger and certificates', async () => {
  const db = fixture();
  assert.deepEqual((await (await send(db, SALES, 'GET', '/admin/api/loyalty/customers?q=a')).json()).customers, []);
  const hit = await (await send(db, SALES, 'GET', '/admin/api/loyalty/customers?q=beto')).json();
  assert.deepEqual(hit.customers.map((c) => c.email), ['beto@example.com']);
  assert.equal((await (await send(db, SALES, 'GET', '/admin/api/loyalty/customers?q=%25')).json()).customers.length, 0); // a wildcard is text, not a pattern
  addCard(db);
  db.raw.prepare(`INSERT INTO points_ledger (customer_id, delta, reason, created_by, created_at) VALUES (1, 12, 'purchase', 't', 5)`).run();
  const d = await (await send(db, SALES, 'GET', '/admin/api/loyalty/customers/1')).json();
  assert.equal(d.customer.balance, 12); assert.equal(d.ledger.length, 1); assert.equal(d.cards[0].code, 'PT-ABCD-EFGH');
  db.raw.exec(`UPDATE customers SET anonymized_at = 9 WHERE id = 1`);
  assert.equal((await send(db, SALES, 'GET', '/admin/api/loyalty/customers/1')).status, 404);
});

test('certificate at the counter: look up by a forgiving code, use part, then the rest; it cannot be spent past its balance or twice', async () => {
  const db = fixture(); addCard(db);
  const look = await (await send(db, SALES, 'GET', '/admin/api/loyalty/cards?code=pt%20abcd%20efgh')).json();
  assert.deepEqual([look.card.code, look.card.balanceCents, look.card.state], ['PT-ABCD-EFGH', 25_000, 'active']);
  assert.equal((await send(db, SALES, 'GET', '/admin/api/loyalty/cards?code=PT-ZZZZ-ZZZZ')).status, 404);
  assert.equal((await send(db, SALES, 'GET', '/admin/api/loyalty/cards?code=nope')).status, 400);
  const part = await send(db, SALES, 'POST', '/admin/api/loyalty/cards/use', { code: 'PT-ABCD-EFGH', amountUsd: '100', note: 'Correa' });
  assert.equal(part.status, 200);
  const p = await part.json();
  assert.equal(p.card.balanceCents, 15_000); assert.deepEqual([p.uses[0].appliedBy, p.uses[0].note], [SALES, 'Correa']);
  const over = await send(db, EDITOR, 'POST', '/admin/api/loyalty/cards/use', { code: 'PT-ABCD-EFGH', amountUsd: '150.01' });
  assert.equal(over.status, 409); assert.equal((await over.json()).error, 'card_insufficient');
  const rest = await (await send(db, EDITOR, 'POST', '/admin/api/loyalty/cards/use', { code: 'PT-ABCD-EFGH', all: true })).json();
  assert.deepEqual([rest.card.balanceCents, rest.card.state], [0, 'used']);
  const twice = await send(db, SALES, 'POST', '/admin/api/loyalty/cards/use', { code: 'PT-ABCD-EFGH', all: true });
  assert.equal(twice.status, 409); assert.equal((await twice.json()).error, 'card_used');
  assert.equal(db.raw.prepare('SELECT SUM(amount_cents) AS s FROM gift_card_uses').get().s, 25_000);
  assert.throws(() => db.raw.prepare('DELETE FROM gift_card_uses').run(), /de solo inserciones/);
  assert.equal(events(db).filter((e) => e.field === 'used').length, 2);
});

test('two counters, one balance: the guarded insert refuses the second use even if the first check passed', async () => {
  const db = fixture(); addCard(db, { amount: 10_000 });
  const { useCard } = await import('../src/lib/loyalty-db.js');
  const a = await useCard(db, { code: 'PT-ABCD-EFGH', amountCents: 8_000, note: '', actor: SALES, now: Date.now() });
  const b = await useCard(db, { code: 'PT-ABCD-EFGH', amountCents: 8_000, note: '', actor: EDITOR, now: Date.now() });
  assert.deepEqual([a, b], [true, false]);
  assert.equal(db.raw.prepare('SELECT SUM(amount_cents) AS s FROM gift_card_uses').get().s, 8_000);
});

test('an expired, voided or unknown certificate is never used; only an owner voids, with a reason', async () => {
  const db = fixture();
  addCard(db, { code: 'PT-EXPR-EDDD', expires: Date.now() - 1000 }); addCard(db, { code: 'PT-VXYZ-DDDD' });
  const exp = await send(db, SALES, 'POST', '/admin/api/loyalty/cards/use', { code: 'PT-EXPR-EDDD', all: true });
  assert.equal(exp.status, 409); assert.equal((await exp.json()).error, 'card_expired');
  assert.equal((await send(db, SALES, 'POST', '/admin/api/loyalty/cards/void', { code: 'PT-VXYZ-DDDD', reason: 'Error' })).status, 403);
  assert.equal((await send(db, OWNER, 'POST', '/admin/api/loyalty/cards/void', { code: 'PT-VXYZ-DDDD', reason: '' })).status, 400);
  const voided = await send(db, OWNER, 'POST', '/admin/api/loyalty/cards/void', { code: 'PT-VXYZ-DDDD', reason: 'Emitido por error' });
  assert.equal((await voided.json()).card.state, 'void');
  const v = await send(db, SALES, 'POST', '/admin/api/loyalty/cards/use', { code: 'PT-VXYZ-DDDD', all: true });
  assert.equal((await v.json()).error, 'card_void');
  assert.equal((await send(db, SALES, 'POST', '/admin/api/loyalty/cards/use', { code: 'PT-MNPQ-ZZZZ', all: true })).status, 404);
  assert.equal(db.raw.prepare('SELECT COUNT(*) AS n FROM gift_card_uses').get().n, 0);
  assert.ok(events(db).some((e) => e.field === 'voided' && e.actor === OWNER));
});

test('partial use of a gold bar is on by default; the owner can turn it off, and then only the whole balance can be used', async () => {
  const db = fixture(); addCard(db);
  assert.equal((await (await send(db, SALES, 'GET', '/admin/api/loyalty/cards?code=PT-ABCD-EFGH')).json()).partialUse, true);
  const off = await (await send(db, OWNER, 'PUT', '/admin/api/loyalty/settings', { giftPartialUse: false })).json();
  assert.equal(off.settings.giftPartialUse, false);
  assert.equal((await (await send(db, SALES, 'GET', '/admin/api/loyalty/cards?code=PT-ABCD-EFGH')).json()).partialUse, false);
  const part = await send(db, SALES, 'POST', '/admin/api/loyalty/cards/use', { code: 'PT-ABCD-EFGH', amountUsd: '100' });
  assert.equal(part.status, 409); assert.equal((await part.json()).error, 'partial_use_off');
  const exact = await send(db, SALES, 'POST', '/admin/api/loyalty/cards/use', { code: 'PT-ABCD-EFGH', amountUsd: '250' });
  assert.equal(exact.status, 200); assert.equal((await exact.json()).card.state, 'used');
  const db2 = fixture(); addCard(db2);
  await send(db2, OWNER, 'PUT', '/admin/api/loyalty/settings', { giftPartialUse: false });
  const all = await send(db2, SALES, 'POST', '/admin/api/loyalty/cards/use', { code: 'PT-ABCD-EFGH', all: true });
  assert.equal(all.status, 200);
  const back = await send(fixture(), SALES, 'GET', '/admin/api/loyalty/settings');
  assert.equal(back.status, 403);
});

test('settings and rewards: owner only; each change is audited; clearing a value returns it to "not decided"; the summary reflects them', async () => {
  const db = fixture({ pointValue: false });
  assert.equal((await send(db, SALES, 'PUT', '/admin/api/loyalty/settings', { multiplier: 2 })).status, 403);
  assert.equal((await send(db, SALES, 'GET', '/admin/api/loyalty/settings')).status, 403);
  const put = await (await send(db, OWNER, 'PUT', '/admin/api/loyalty/settings', { pointValueUsd: '0.5', giftExpiryDays: 365, levels: [{ name: 'Oro', min: 500 }, { name: 'Coleccionista', min: 0 }] })).json();
  assert.deepEqual(put.settings, { pointValueCents: 50, earnPercent: 1, multiplier: 1, giftExpiryDays: 365, discountExpiryDays: null, vipAfterPurchases: 2, giftPartialUse: true, gift: { quickCents: [10_000, 25_000, 50_000, 100_000], minCents: 2_500, maxCents: 200_000 }, wish: { goalMinCents: 10_000, goalMaxCents: 1_000_000, maxOpen: 5, quickCapCents: 50_000 }, levels: [{ name: 'Coleccionista', min: 0, benefits: [] }, { name: 'Oro', min: 500, benefits: [] }], copy: {} });
  // the lingote amounts: whole dollars, the three travel together, saved in cents, and the customer site reads them back
  const giftPut = await (await send(db, OWNER, 'PUT', '/admin/api/loyalty/settings', { giftCustomMinUsd: '50', giftCustomMaxUsd: 300, giftQuickAmountsUsd: ['300', '50', 100] })).json();
  assert.deepEqual(giftPut.settings.gift, { quickCents: [5_000, 10_000, 30_000], minCents: 5_000, maxCents: 30_000 });
  const backToDefaults = await (await send(db, OWNER, 'PUT', '/admin/api/loyalty/settings', { giftCustomMinUsd: '', giftCustomMaxUsd: '', giftQuickAmountsUsd: [] })).json();
  assert.deepEqual(backToDefaults.settings.gift, { quickCents: [10_000, 25_000, 50_000, 100_000], minCents: 2_500, maxCents: 200_000 });
  // the wishlist limits: whole dollars / a whole number, the four travel together, saved in cents (or as is), and the customer site reads them back
  const wishPut = await (await send(db, OWNER, 'PUT', '/admin/api/loyalty/settings', { wishGoalMinUsd: '200', wishGoalMaxUsd: 3000, wishMaxOpen: '2', wishQuickCapUsd: 250 })).json();
  assert.deepEqual(wishPut.settings.wish, { goalMinCents: 20_000, goalMaxCents: 300_000, maxOpen: 2, quickCapCents: 25_000 });
  const wishBack = await (await send(db, OWNER, 'PUT', '/admin/api/loyalty/settings', { wishGoalMinUsd: '', wishGoalMaxUsd: null, wishMaxOpen: '', wishQuickCapUsd: '' })).json();
  assert.deepEqual(wishBack.settings.wish, { goalMinCents: 10_000, goalMaxCents: 1_000_000, maxOpen: 5, quickCapCents: 50_000 });
  const disc = await (await send(db, OWNER, 'PUT', '/admin/api/loyalty/settings', { discountExpiryDays: 60, levels: [{ name: 'Oro', min: 500, benefits: ['Acceso anticipado'] }] })).json();
  assert.deepEqual([disc.settings.discountExpiryDays, disc.settings.levels], [60, [{ name: 'Oro', min: 500, benefits: ['Acceso anticipado'] }]]);
  const cleared = await (await send(db, OWNER, 'PUT', '/admin/api/loyalty/settings', { pointValueUsd: '', giftExpiryDays: null, levels: [] })).json();
  assert.deepEqual([cleared.settings.pointValueCents, cleared.settings.giftExpiryDays, cleared.settings.levels], [null, null, []]);
  assert.ok(events(db).filter((e) => e.entity === 'setting').length >= 6);
  const bad = await send(db, OWNER, 'PUT', '/admin/api/loyalty/settings', { multiplier: 5 });
  assert.equal(bad.status, 400);
  const mk = await send(db, OWNER, 'POST', '/admin/api/loyalty/rewards', { title: 'Certificado de regalo', pointsCost: 250, amountUsd: '50' });
  assert.equal(mk.status, 201);
  const { reward } = await mk.json();
  assert.deepEqual([reward.pointsCost, reward.amountCents, reward.active], [250, 5_000, true]);
  const off = await (await send(db, OWNER, 'PATCH', `/admin/api/loyalty/rewards/${reward.id}`, { active: false })).json();
  assert.equal(off.reward.active, false);
  assert.equal((await send(db, OWNER, 'POST', '/admin/api/loyalty/rewards', { title: '', pointsCost: 0, amountUsd: 'x' })).status, 400);
  assert.equal((await send(db, OWNER, 'PATCH', '/admin/api/loyalty/rewards/999', { active: true })).status, 404);
});

test('summary: points in circulation, issued and redeemed, certificates by state, pending purchases', async () => {
  const db = fixture(); const now = Date.now();
  const l = db.raw.prepare(`INSERT INTO points_ledger (customer_id, delta, reason, ref, created_by, created_at) VALUES (?, ?, ?, ?, 't', ?)`);
  l.run(1, 300, 'purchase', 'p:1', now - DAY); l.run(1, -250, 'redeem', 'r:1', now - DAY); l.run(2, 100, 'purchase', 'p:2', now - 60 * DAY);
  addCard(db, { code: 'PT-AAAA-AAAA', amount: 25_000 }); addCard(db, { code: 'PT-BBBB-BBBB', amount: 10_000 }); addCard(db, { code: 'PT-CCCC-CCCC', amount: 5_000, status: 'void' });
  db.raw.exec(`INSERT INTO gift_card_uses (gift_card_id, amount_cents, applied_by, at) VALUES (2, 10000, 'caja', ${now})`);
  await send(db, SALES, 'POST', '/admin/api/loyalty/purchases', { customerId: 1, amountUsd: '100' });
  const d = await (await send(db, OWNER, 'GET', '/admin/api/loyalty/summary')).json();
  assert.deepEqual(d.points, { circulating: 150, issued30: 300, redeemed30: 250 });
  assert.deepEqual(d.cards, { active: 1, outstandingCents: 25_000, soldCents: 35_000, issuedCents: 35_000, usedCents: 10_000 });
  assert.equal(d.pendingPurchases, 1); assert.equal(d.customers, 2); assert.equal(d.recentUses[0].code, 'PT-BBBB-BBBB');
  assert.deepEqual(d.discounts, { redeemed: 0, used: 0, ready: 0, expired: 0, usedCents: 0, readyCents: 0 });
});

const addDiscount = (db, over = {}) => {
  const r = { code: 'DS-AB2D', customer: 1, amount: 5_000, status: 'ready', expires: null, ...over };
  return Number(db.raw.prepare(`INSERT INTO store_discounts (code, customer_id, title, amount_cents, points_spent, status, created_at, expires_at, used_by, used_at) VALUES (?, ?, '$50 en tienda', ?, 250, ?, ?, ?, ?, ?)`)
    .run(r.code, r.customer, r.amount, r.status, Date.now() - DAY, r.expires, r.status === 'used' ? 'caja@x.com' : null, r.status === 'used' ? Date.now() - 1000 : null).lastInsertRowid);
};

test('in-store discount at the counter: the whole team looks it up by a forgiving code and applies it once; a second try, an expired or an unknown one is refused', async () => {
  const db = fixture(); addDiscount(db);
  for (const who of [SALES, EDITOR, OWNER]) assert.equal((await send(db, who, 'GET', '/admin/api/loyalty/discounts?code=ds-ab2d')).status, 200, who);
  const look = await (await send(db, SALES, 'GET', '/admin/api/loyalty/discounts?code=ds%20ab2d')).json();
  assert.deepEqual([look.discount.code, look.discount.amountCents, look.discount.state, look.discount.customerName, look.discount.usedBy], ['DS-AB2D', 5_000, 'ready', 'Ana Prueba', null]);
  assert.equal((await send(db, SALES, 'GET', '/admin/api/loyalty/discounts?code=DS-ZZZZ')).status, 404);
  assert.equal((await send(db, SALES, 'GET', '/admin/api/loyalty/discounts?code=PT-ABCD-EFGH')).status, 400);
  assert.equal((await send(db, SALES, 'POST', '/admin/api/loyalty/discounts/use', { code: 'DS-ZZZZ' })).status, 404);
  const used = await send(db, SALES, 'POST', '/admin/api/loyalty/discounts/use', { code: 'DS-AB2D' });
  assert.equal(used.status, 200);
  const u = (await used.json()).discount;
  assert.deepEqual([u.state, u.usedBy], ['used', SALES]); assert.ok(u.usedAt > 0);
  const twice = await send(db, EDITOR, 'POST', '/admin/api/loyalty/discounts/use', { code: 'DS-AB2D' });
  assert.equal(twice.status, 409); assert.equal((await twice.json()).error, 'discount_used');
  addDiscount(db, { code: 'DS-LATE', expires: Date.now() - 1000 });
  const old = await send(db, SALES, 'POST', '/admin/api/loyalty/discounts/use', { code: 'DS-LATE' });
  assert.equal(old.status, 409); assert.equal((await old.json()).error, 'discount_expired');
  assert.equal((await (await send(db, SALES, 'GET', '/admin/api/loyalty/discounts?code=DS-LATE')).json()).discount.state, 'expired');
  assert.equal(db.raw.prepare("SELECT status FROM store_discounts WHERE code = 'DS-LATE'").get().status, 'ready'); // expiry is derived, never written by a lookup
  assert.deepEqual(events(db).filter((e) => e.entity === 'discount'), [{ entity: 'discount', field: 'used', actor: SALES }]);
  assert.equal((await send(db, SALES, 'POST', '/admin/api/loyalty/discounts/use', { code: 'DS-AB2D', amountUsd: '5' })).status, 400);
  assert.equal((await send(db, SALES, 'GET', '/admin/api/loyalty/discounts/use')).status, 405);
});

test('two counters, one discount: the guarded update refuses the second use even if the first check passed', async () => {
  const db = fixture(); addDiscount(db);
  const { useDiscount } = await import('../src/lib/loyalty-db.js');
  const a = await useDiscount(db, { code: 'DS-AB2D', actor: SALES, now: Date.now() });
  const b = await useDiscount(db, { code: 'DS-AB2D', actor: EDITOR, now: Date.now() });
  assert.deepEqual([a, b], [true, false]);
  assert.equal(db.raw.prepare("SELECT used_by FROM store_discounts WHERE code = 'DS-AB2D'").get().used_by, SALES);
  assert.equal(events(db).filter((e) => e.entity === 'discount').length, 1);
  addDiscount(db, { code: 'DS-CHKA' });
  assert.throws(() => db.raw.prepare("UPDATE store_discounts SET status = 'used' WHERE code = 'DS-CHKA'").run(), /CHECK/); // 'used' always carries who and when
});

test('summary and customer detail show the discounts: redeemed, used, ready (with dollars); a customer sees only theirs', async () => {
  const db = fixture();
  addDiscount(db, { code: 'DS-RDYA', amount: 5_000 }); addDiscount(db, { code: 'DS-RDYB', amount: 2_500, expires: Date.now() + DAY });
  addDiscount(db, { code: 'DS-USDA', amount: 2_500, status: 'used' }); addDiscount(db, { code: 'DS-EXPA', amount: 1_000, expires: Date.now() - DAY }); addDiscount(db, { code: 'DS-BETO', customer: 2 });
  const d = await (await send(db, OWNER, 'GET', '/admin/api/loyalty/summary')).json();
  assert.deepEqual(d.discounts, { redeemed: 5, used: 1, ready: 3, expired: 1, usedCents: 2_500, readyCents: 12_500 });
  const c = await (await send(db, SALES, 'GET', '/admin/api/loyalty/customers/1')).json();
  assert.deepEqual(c.discounts.map((x) => x.code).sort(), ['DS-EXPA', 'DS-RDYA', 'DS-RDYB', 'DS-USDA']);
  const list = await (await send(db, SALES, 'GET', '/admin/api/loyalty/discounts')).json();
  assert.equal(list.discounts.length, 5);
});

test('customer-screen texts: owner only; saved one by one, read back as only the edited ones; clearing returns a text to its draft; each change is audited', async () => {
  const db = fixture({ pointValue: false });
  assert.equal((await send(db, SALES, 'PUT', '/admin/api/loyalty/settings', { copy: { wish_reached: 'x' } })).status, 403);
  const first = await (await send(db, OWNER, 'PUT', '/admin/api/loyalty/settings', { copy: { wish_reached: '¡Lo logramos!', whatsapp_number: '+507 6000-1234' } })).json();
  assert.deepEqual(first.settings.copy, { wish_reached: '¡Lo logramos!', whatsapp_number: '50760001234' });
  // an invalid text refuses the whole save and names the text; nothing is written
  const bad = await send(db, OWNER, 'PUT', '/admin/api/loyalty/settings', { copy: { wish_thanks: 'Gracias', wish_share_text: 'sin enlace' } });
  assert.equal(bad.status, 400);
  assert.deepEqual((await bad.json()).fields, { copy_wish_share_text: 'invalid' });
  assert.deepEqual((await (await send(db, OWNER, 'GET', '/admin/api/loyalty/settings')).json()).settings.copy, { wish_reached: '¡Lo logramos!', whatsapp_number: '50760001234' });
  // clearing one leaves the other; the setting rows hold nothing for the cleared one
  const cleared = await (await send(db, OWNER, 'PUT', '/admin/api/loyalty/settings', { copy: { wish_reached: '' } })).json();
  assert.deepEqual(cleared.settings.copy, { whatsapp_number: '50760001234' });
  assert.equal(db.raw.prepare(`SELECT COUNT(*) AS n FROM loyalty_settings WHERE key = 'copy_wish_reached'`).get().n, 0);
  assert.deepEqual(events(db).filter((e) => e.field !== 'changed' || e.entity === 'setting').map((e) => e.field), ['changed', 'changed', 'cleared']);
});

test('wishlists (read-only): only an owner sees them; raised counts confirmed contributions only; the detail lists who gave what', async () => {
  const db = fixture();
  const w = db.raw.prepare(`INSERT INTO wishlists (owner_customer_id, slug, title, occasion, kind, goal_cents, status, goal_notified_at, created_at) VALUES (?,?,?,?,?,?,?,?,?)`);
  w.run(1, 'abcdefghjk', 'Cumple de Ana', 'cumpleanos', 'wallet', 50_000, 'open', 5, 10);
  w.run(2, 'bcdefghjkm', 'Regalos de Beto', 'navidad', 'open', 0, 'closed', null, 20);
  const k = db.raw.prepare(`INSERT INTO wishlist_contributions (wishlist_id, contributor_customer_id, amount_cents, provider, status, message, created_at) VALUES (?,?,?,?,?,?,?)`);
  k.run(1, 2, 30_000, 'yappy', 'confirmed', 'Feliz cumple', 11); k.run(1, 2, 20_000, 'paguelofacil', 'confirmed', '', 12); k.run(1, 2, 9_900, 'yappy', 'pending', '', 13); k.run(1, 2, 7_700, 'yappy', 'failed', '', 14);
  for (const who of [SALES, EDITOR]) {
    assert.equal((await call(db, who, '/admin/api/loyalty/wishlists')).status, 403);
    assert.equal((await call(db, who, '/admin/api/loyalty/wishlists/1')).status, 403);
  }
  const res = await call(db, OWNER, '/admin/api/loyalty/wishlists');
  assert.equal(res.status, 200);
  const d = await res.json();
  assert.equal(d.ready, true);
  assert.deepEqual(d.lists.map((l) => l.id), [1, 2]); // open first
  assert.equal(d.lists[0].raisedCents, 50_000); // pending and failed do not count
  assert.equal(d.lists[0].confirmedCount, 2);
  assert.equal(d.lists[0].pendingCount, 1);
  assert.equal(d.lists[0].reached, true);
  assert.equal(d.lists[1].reached, false); // no goal: never "reached"
  assert.deepEqual(d.totals, { open: 1, closed: 1, reached: 1, raisedCents: 50_000, contributions: 2 });
  const det = await (await call(db, OWNER, '/admin/api/loyalty/wishlists/1')).json();
  assert.equal(det.contributions.length, 4);
  assert.equal(det.contributions[0].status, 'failed'); // newest first
  assert.equal((await call(db, OWNER, '/admin/api/loyalty/wishlists/99')).status, 404);
  assert.equal((await send(db, OWNER, 'POST', '/admin/api/loyalty/wishlists', {})).status, 404); // nothing writes here
  assert.ok(!JSON.stringify(d).includes('abcdefghjk')); // the public link is not exposed in the admin
});

test('reports, pure: a week is Monday to Sunday in Panama time; the table has one row per week, newest first', () => {
  // Sunday 13 Dec 2026 23:59 in Panama = 14 Dec 04:59 UTC: still the week of Monday 7 Dec. Monday 14 Dec 00:00 Panama = 05:00 UTC: a new week.
  assert.equal(weekStartPanama(Date.parse('2026-12-14T04:59:59Z')), '2026-12-07');
  assert.equal(weekStartPanama(Date.parse('2026-12-14T05:00:00Z')), '2026-12-14');
  assert.equal(weekStartPanama(Date.parse('2026-12-07T05:00:00Z')), '2026-12-07');
  assert.equal(weekStartPanama(Date.parse('2026-12-07T04:59:59Z')), '2026-11-30');
  assert.equal(weekStartMs('2026-12-14'), Date.parse('2026-12-14T05:00:00Z'));
  assert.deepEqual(weekList(Date.parse('2026-12-11T15:00:00Z'), 3), ['2026-12-07', '2026-11-30', '2026-11-23']);
  assert.deepEqual([parseWeeks(undefined), parseWeeks('4'), parseWeeks('26'), parseWeeks('7'), parseWeeks('abc')], [12, 4, 26, 12, 12]);
  assert.deepEqual([parseOrder('recent'), parseOrder('x'), parseOrder(undefined)], ['recent', 'cold', 'cold']);
  const now = Date.parse('2026-12-11T15:00:00Z');
  const r = buildReport(now, 2, {
    ledger: [{ w: '2026-12-07', reason: 'purchase', issued: 100, redeemed: 0 }, { w: '2026-12-07', reason: 'game', issued: 20, redeemed: 0 }, { w: '2026-12-07', reason: 'redeem', issued: 0, redeemed: 50 },
      { w: '2026-11-30', reason: 'gift_purchase', issued: 7, redeemed: 0 }, { w: '2026-11-30', reason: 'adjustment', issued: 3, redeemed: 0 }, { w: '2026-11-23', reason: 'purchase', issued: 999, redeemed: 0 }],
    sold: [{ w: '2026-11-30', cents: 25_000, n: 1 }], used: [{ w: '2026-12-07', cents: 10_000 }], contrib: null, players: [{ w: '2026-12-07', n: 4 }], playersPeriod: 5,
  });
  assert.deepEqual(r.weeks.map((t) => t.weekStart), ['2026-12-07', '2026-11-30']); // a row outside the period is ignored
  assert.deepEqual(r.weeks[0].issued, { purchase: 100, game: 20, gift: 0, other: 0, total: 120 });
  assert.equal(r.weeks[0].redeemed, 50);
  assert.deepEqual(r.weeks[1].issued, { purchase: 0, game: 0, gift: 7, other: 3, total: 10 }); // adjustments in favour count as "other"
  assert.equal(r.weeks[1].soldCents, 25_000);
  assert.equal(r.weeks[0].contribCents, null); // the table is not in the database: "—", not a made-up 0
  assert.equal(r.totals.issued.total, 130);
  assert.equal(r.totals.contribCents, null);
  assert.equal(r.totals.players, 5); // distinct over the period, not 4 + 0
});

test('reports (read-only): only an owner; weekly numbers by reason, sales and uses, confirmed contributions, accepted players; customers first/last time', async () => {
  const db = fixture();
  for (const who of [SALES, EDITOR]) assert.equal((await call(db, who, '/admin/api/loyalty/reports')).status, 403);
  const empty = await (await call(db, OWNER, '/admin/api/loyalty/reports')).json();
  assert.equal(empty.period, 12);
  assert.equal(empty.weeks.length, 12);
  assert.equal(empty.totals.issued.total, 0);
  assert.deepEqual(empty.customers, []);
  const now = Date.now();
  const thisWeek = weekStartMs(weekStartPanama(now)) + 3_600_000; // this week's Monday + 1 h
  const lastWeek = thisWeek - 7 * DAY;
  const old = thisWeek - 40 * 7 * DAY; // outside even the 26-week period
  const led = db.raw.prepare(`INSERT INTO points_ledger (customer_id, delta, reason, ref, note, multiplier, created_by, created_at) VALUES (?,?,?,?,?,?,?,?)`);
  led.run(1, 100, 'purchase', 'purchase:1', '', 1, 'system', lastWeek); led.run(1, 40, 'game', 'run:1', '', 1, 'system', thisWeek); led.run(1, -60, 'redeem', 'redeem:1', '', 1, 'system', thisWeek + 1000);
  led.run(2, 30, 'gift_purchase', 'payment:1', '', 1, 'system', thisWeek + 2000); led.run(2, 5, 'adjustment', '', 'cortesía', 1, 'boss@x.com', thisWeek + 3000); led.run(2, -2, 'adjustment', '', 'error', 1, 'boss@x.com', thisWeek + 4000);
  led.run(2, 500, 'purchase', 'purchase:2', '', 1, 'system', old);
  const gc = db.raw.prepare(`INSERT INTO gift_cards (code, amount_cents, source, buyer_customer_id, owner_customer_id, recipient_name, recipient_email, message, status, created_at) VALUES (?,?,?,?,?,'A','a@x.com','',?,?)`);
  gc.run('PT-AAAA-AAAA', 25_000, 'purchase', 2, 1, 'active', thisWeek); gc.run('PT-BBBB-BBBB', 9_000, 'purchase', 2, 1, 'void', thisWeek); gc.run('PT-CCCC-CCCC', 5_000, 'reward', 2, 1, 'active', thisWeek);
  db.raw.prepare(`INSERT INTO gift_card_uses (gift_card_id, amount_cents, applied_by, at) VALUES (1, 10000, 'sales@x.com', ?)`).run(lastWeek);
  db.raw.prepare(`INSERT INTO wishlists (owner_customer_id, slug, title, occasion, kind, goal_cents, status, created_at) VALUES (1, 'abcdefghjk', 'L', 'boda', 'wallet', 50000, 'open', 1)`).run();
  const k = db.raw.prepare(`INSERT INTO wishlist_contributions (wishlist_id, contributor_customer_id, amount_cents, provider, status, created_at, confirmed_at) VALUES (1, 2, ?, 'yappy', ?, ?, ?)`);
  k.run(30_000, 'confirmed', lastWeek, lastWeek); k.run(9_900, 'pending', thisWeek, null);
  const run = db.raw.prepare(`INSERT INTO game_runs (customer_id, theme_id, started_at, week_start, status) VALUES (?,?,?,?,?)`);
  run.run(1, 't', thisWeek, weekStartPanama(thisWeek), 'accepted'); run.run(1, 't', thisWeek, weekStartPanama(thisWeek), 'accepted'); run.run(2, 't', thisWeek, weekStartPanama(thisWeek), 'rejected'); run.run(2, 't', lastWeek, weekStartPanama(lastWeek), 'accepted');

  const d = await (await call(db, OWNER, '/admin/api/loyalty/reports')).json();
  const [cur, prev] = d.weeks;
  assert.deepEqual(cur.issued, { purchase: 0, game: 40, gift: 30, other: 5, total: 75 }); // the -2 adjustment is not "issued"
  assert.equal(cur.redeemed, 60);
  assert.equal(cur.soldCents, 25_000); assert.equal(cur.soldCount, 1); // a void card and a reward card are not sales
  assert.equal(cur.usedCents, 0);
  assert.equal(cur.contribCents, 0); // the pending one does not count
  assert.equal(cur.players, 1); // two runs by one customer = one player; a rejected run does not count
  assert.equal(prev.issued.purchase, 100); assert.equal(prev.usedCents, 10_000); assert.equal(prev.contribCents, 30_000); assert.equal(prev.players, 1);
  assert.equal(d.totals.issued.total, 175); // the 500 from 40 weeks ago is outside the period
  assert.equal(d.totals.players, 2);
  assert.equal(d.totals.contribCents, 30_000);
  assert.equal((await (await call(db, OWNER, '/admin/api/loyalty/reports?weeks=4')).json()).weeks.length, 4);
  assert.equal((await (await call(db, OWNER, '/admin/api/loyalty/reports?weeks=9')).json()).period, 12);
  // customers: first / last time they RECEIVED points (not the redeem or the negative adjustment), the longest without receiving first
  assert.deepEqual(d.customers.map((c) => [c.id, c.firstAt, c.lastAt, c.receivedPoints]), [[1, lastWeek, thisWeek, 140], [2, old, thisWeek + 3000, 535]]);
  const recent = await (await call(db, OWNER, '/admin/api/loyalty/reports?order=recent')).json();
  assert.deepEqual(recent.customers.map((c) => c.id), [2, 1]);
  assert.equal(d.customersTotal, 2);
  db.raw.prepare(`UPDATE customers SET anonymized_at = 5, name = '', email = '' WHERE id = 2`).run();
  assert.deepEqual((await (await call(db, OWNER, '/admin/api/loyalty/reports')).json()).customers.map((c) => c.id), [1]); // an erased customer is not listed
  assert.equal((await send(db, OWNER, 'POST', '/admin/api/loyalty/reports', {})).status, 404); // nothing writes here
});

// ── lingotes charged outside the site ──
const offsite = (over = {}) => ({ requestId: 'req-0000-0000-0001', customerId: 2, amountUsd: '250', recipientName: 'Caro', recipientEmail: 'Caro@Example.com', recipientWhatsapp: '+507 6000-1111', message: 'Feliz cumpleaños', method: 'cash', reference: '', ...over });
const post = (db, email, over) => send(db, email, 'POST', '/admin/api/loyalty/cards/offsite', offsite(over));
const cards = (db) => Number(db.raw.prepare('SELECT COUNT(*) AS n FROM gift_cards').get().n);

test('offsite lingote: only an owner creates it, and only an owner reads how it was charged', async () => {
  const db = fixture();
  for (const who of [SALES, EDITOR]) assert.equal((await post(db, who)).status, 403, who);
  assert.equal(cards(db), 0);
  assert.equal(can('owner', 'POST', '/admin/api/loyalty/cards/offsite'), true);
  const res = await post(db, OWNER, { method: 'yappy', reference: 'YP-123' });
  assert.equal(res.status, 201);
  const d = await res.json();
  assert.equal(d.created, true);
  assert.match(d.card.code, /^PT-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  assert.equal(d.card.balanceCents, 25_000); assert.equal(d.card.recipientEmail, 'caro@example.com'); assert.equal(d.card.buyerName, 'Beto'); assert.equal(d.card.source, 'purchase'); assert.equal(d.card.claimed, false);
  assert.deepEqual([d.offsite.method, d.offsite.reference, d.offsite.pointsPending, d.offsite.createdBy], ['yappy', 'YP-123', 2, OWNER]);
  assert.equal(d.email, undefined); // the box was not ticked
  const seen = await (await send(db, SALES, 'GET', `/admin/api/loyalty/cards?code=${d.card.code}`)).json();
  assert.equal(seen.card.balanceCents, 25_000); assert.equal(seen.offsite, undefined);
  assert.equal((await (await send(db, OWNER, 'GET', `/admin/api/loyalty/cards?code=${d.card.code}`)).json()).offsite.reference, 'YP-123');
  assert.deepEqual(events(db), [{ entity: 'gift_card', field: 'created_offsite', actor: OWNER }]);
});

test('offsite lingote: the points are written down for phase 2 and nothing reaches the ledger', async () => {
  const db = fixture();
  db.raw.exec(`INSERT INTO loyalty_settings (key, value, updated_by, updated_at) VALUES ('multiplier', '2', 't', 1)`);
  await post(db, OWNER);
  assert.deepEqual({ ...db.raw.prepare('SELECT points_pending, multiplier FROM gift_card_offsite').get() }, { points_pending: 4, multiplier: 2 });
  assert.equal(Number(db.raw.prepare('SELECT COUNT(*) AS n FROM points_ledger').get().n), 0);
  const unset = fixture({ pointValue: false });
  const d = await (await post(unset, OWNER)).json();
  assert.equal(d.offsite.pointsPending, null);
});

test('offsite lingote: a double tap or a retry never makes a second one; a changed form is refused', async () => {
  const db = fixture();
  const first = await (await post(db, OWNER)).json();
  const again = await post(db, OWNER);
  assert.equal(again.status, 200);
  const d = await again.json();
  assert.equal(d.created, false); assert.equal(d.card.code, first.card.code);
  assert.equal(cards(db), 1); assert.equal(events(db).length, 1);
  const changed = await post(db, OWNER, { amountUsd: '500' });
  assert.equal(changed.status, 409);
  assert.equal((await changed.json()).code, first.card.code);
  assert.equal(cards(db), 1);
  const both = await Promise.all([post(db, OWNER, { requestId: 'req-0000-0000-0002' }), post(db, OWNER, { requestId: 'req-0000-0000-0002' })]);
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 201]);
  assert.equal(cards(db), 2);
});

test('offsite lingote: bad data creates nothing', async () => {
  const db = fixture();
  const bad = [
    { customerId: 99 }, { amountUsd: '10' }, { amountUsd: '2001' }, { amountUsd: '100.50' }, { amountUsd: '-5' },
    { recipientName: ' ' }, { recipientEmail: 'nope' }, { recipientWhatsapp: '12' }, { method: 'card' }, { method: 'toString' },
    { method: 'yappy', reference: '' }, { method: 'transfer', reference: '4111 1111 1111 1111' }, { requestId: 'short' }, { sendEmail: 'yes' }, { extra: 1 },
  ];
  for (const over of bad) assert.ok([400, 404].includes((await post(db, OWNER, over)).status), JSON.stringify(over));
  db.raw.exec('UPDATE customers SET anonymized_at = 9 WHERE id = 2');
  assert.equal((await post(db, OWNER)).status, 404);
  assert.equal(cards(db), 0); assert.equal(events(db).length, 0);
});

test('offsite lingote: expiry and amounts follow the settings, the recipient can spend it, and voiding returns the whole screen', async () => {
  const db = fixture();
  db.raw.exec(`INSERT INTO loyalty_settings (key, value, updated_by, updated_at) VALUES ('gift_expiry_days', '30', 't', 1)`);
  const { card } = await (await post(db, OWNER, { amountUsd: '25' })).json();
  assert.ok(card.expiresAt > Date.now() + 29 * DAY && card.expiresAt <= Date.now() + 30 * DAY);
  const used = await (await send(db, OWNER, 'POST', '/admin/api/loyalty/cards/use', { code: card.code, amountUsd: '10' })).json();
  assert.equal(used.card.balanceCents, 1_500); assert.equal(used.offsite.method, 'cash');
  const voided = await (await send(db, OWNER, 'POST', '/admin/api/loyalty/cards/void', { code: card.code, reason: 'Cobro devuelto' })).json();
  assert.equal(voided.card.state, 'void'); assert.equal(voided.uses.length, 1);
});

test('offsite lingote: the e-mail goes only when asked, once, and its result is written down', async () => {
  const db = fixture();
  const real = globalThis.fetch;
  const sent = [];
  globalThis.fetch = async (url, init) => { sent.push(JSON.parse(init.body)); return new Response('{}', { status: 200 }); };
  const env = { DEV_ADMIN_EMAIL: 'owner@localhost', DB: db, RESEND_API_KEY: 'test', VIP_MAIL_FROM: 'PT <x@example.com>' };
  const go = (e, over) => worker.fetch(new Request('http://localhost:8788/admin/api/loyalty/cards/offsite', { method: 'POST', headers: { 'X-Dev-Email': OWNER, 'X-Requested-With': 'admin', 'Content-Type': 'application/json' }, body: JSON.stringify(offsite(over)) }), e);
  try {
    assert.equal((await (await go(env, { sendEmail: true })).json()).email, 'sent');
    await go(env, { sendEmail: true }); // the same form again
    assert.equal(sent.length, 1);
    assert.deepEqual(sent[0].to, ['caro@example.com']); assert.ok(!sent[0].text.includes('PT-'));
    const skipped = await (await go({ ...env, RESEND_API_KEY: '' }, { sendEmail: true, requestId: 'req-0000-0000-0003' })).json();
    assert.equal(skipped.email, 'skipped'); assert.equal(skipped.created, true);
  } finally { globalThis.fetch = real; }
  assert.deepEqual(events(db).map((e) => e.field), ['created_offsite', 'gift_mail_sent', 'created_offsite', 'gift_mail_skipped']);
});

test('offsite lingote: before the migration nothing is created and the rest of the screen still works', async () => {
  const db = fixture();
  db.raw.exec('DROP TABLE gift_card_offsite'); addCard(db);
  assert.equal((await post(db, OWNER)).status, 503);
  assert.equal(cards(db), 1);
  assert.equal((await send(db, OWNER, 'GET', '/admin/api/loyalty/cards?code=PT-ABCD-EFGH')).status, 200);
});

// ── a contribution to a wishlist charged outside the site ──
const SLUG = 'abcdefghjk';
function wishFixture(opts) {
  const db = fixture(opts); // customer 1 (Ana) made the list; customer 2 (Beto) contributes
  db.raw.prepare(`INSERT INTO wishlists (owner_customer_id, slug, title, occasion, kind, goal_cents, created_at) VALUES (1, ?, 'Mi reloj', 'navidad', 'wallet', 10000, 1)`).run(SLUG);
  return db;
}
const gift = (over = {}) => ({ requestId: 'wish-0000-0000-0001', customerId: 2, amountUsd: '50', message: 'Con cariño', method: 'yappy', reference: 'YP-9', ...over });
const contribute = (db, over, email = OWNER, list = 1) => send(db, email, 'POST', `/admin/api/loyalty/wishlists/${list}/offsite`, gift(over));
const count = (db, table) => Number(db.raw.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n);

test('offsite contribution: only an owner, and it lands as a lingote in the list owner’s Bóveda with the points pending', async () => {
  const db = wishFixture();
  assert.equal(can('sales', 'POST', '/admin/api/loyalty/wishlists/1/offsite'), false);
  assert.equal((await contribute(db, {}, SALES)).status, 403);
  const res = await contribute(db, {});
  assert.equal(res.status, 201);
  const card = { ...db.raw.prepare('SELECT amount_cents, buyer_customer_id, owner_customer_id, recipient_email, status FROM gift_cards').get() };
  assert.deepEqual(card, { amount_cents: 5000, buyer_customer_id: 2, owner_customer_id: 1, recipient_email: 'ana@example.com', status: 'active' });
  assert.deepEqual({ ...db.raw.prepare('SELECT method, reference, points_pending FROM gift_card_offsite').get() }, { method: 'yappy', reference: 'YP-9', points_pending: 0 }); // 1% of $50, rounded down, with a point worth $1
  assert.equal(count(db, 'points_ledger'), 0);
  assert.equal((await getPublicWishlist(db, SLUG)).raisedCents, 5000);
  const d = await (await send(db, OWNER, 'GET', '/admin/api/loyalty/wishlists/1')).json();
  assert.deepEqual([d.contributions[0].provider, d.contributions[0].method, d.contributions[0].reference, d.contributions[0].status], ['offsite', 'yappy', 'YP-9', 'confirmed']);
  assert.deepEqual(events(db), [{ entity: 'gift_card', field: 'created_offsite_wishlist', actor: OWNER }]);
});

test('offsite contribution: a repeat never counts twice; a changed form is refused; the goal is reached once', async () => {
  const db = wishFixture();
  await contribute(db, {});
  assert.equal((await (await contribute(db, {})).json()).created, false);
  assert.equal((await contribute(db, { amountUsd: '60' })).status, 409);
  assert.equal(count(db, 'gift_cards'), 1); assert.equal(count(db, 'wishlist_contributions'), 1);
  assert.equal((await (await contribute(db, { requestId: 'wish-0000-0000-0002' })).json()).goalReachedNow, true);
  assert.equal((await (await contribute(db, { requestId: 'wish-0000-0000-0003' })).json()).goalReachedNow, false);
});

test('offsite contribution: no account, the list owner, a closed list or bad data create nothing', async () => {
  const db = wishFixture();
  assert.equal((await contribute(db, { customerId: 99 })).status, 404);
  assert.equal((await (await contribute(db, { customerId: 1 })).json()).error, 'wishlist_self');
  assert.equal((await contribute(db, {}, OWNER, 99)).status, 404);
  assert.equal((await contribute(db, { reference: '' })).status, 400);
  assert.equal((await contribute(db, { reference: '4111 1111 1111 1111' })).status, 400);
  db.raw.exec(`UPDATE wishlists SET status = 'closed'`);
  assert.equal((await (await contribute(db, {})).json()).error, 'wishlist_closed');
  assert.equal(count(db, 'gift_cards'), 0); assert.equal(count(db, 'wishlist_contributions'), 0);
});

test('offsite contribution: voiding its lingote takes it off the list', async () => {
  const db = wishFixture();
  const { code } = await (await contribute(db, {})).json();
  assert.equal((await send(db, OWNER, 'POST', '/admin/api/loyalty/cards/void', { code, reason: 'error de monto' })).status, 200);
  assert.equal((await getPublicWishlist(db, SLUG)).raisedCents, 0);
});

test('offsite contribution: the list owner gets a mail only when asked, and the goal text when it completes the goal', async () => {
  const db = wishFixture();
  const real = globalThis.fetch;
  const sent = [];
  globalThis.fetch = async (url, init) => { sent.push(JSON.parse(init.body)); return new Response('{}', { status: 200 }); };
  const env = { DEV_ADMIN_EMAIL: 'owner@localhost', DB: db, RESEND_API_KEY: 'test', VIP_MAIL_FROM: 'PT <x@example.com>' };
  const go = (over) => worker.fetch(new Request('http://localhost:8788/admin/api/loyalty/wishlists/1/offsite', { method: 'POST', headers: { 'X-Dev-Email': OWNER, 'X-Requested-With': 'admin', 'Content-Type': 'application/json' }, body: JSON.stringify(gift(over)) }), env);
  try {
    await go({});
    assert.equal(sent.length, 0);
    assert.equal((await (await go({ requestId: 'wish-0000-0000-0002', sendEmail: true })).json()).email, 'sent');
    await go({ requestId: 'wish-0000-0000-0003', sendEmail: true });
    assert.deepEqual(sent.map((m) => m.to), [['ana@example.com'], ['ana@example.com']]);
    assert.match(sent[0].subject, /llegó a la meta/); assert.match(sent[1].subject, /Beto te regaló un lingote/);
  } finally { globalThis.fetch = real; }
});

test('offsite contribution: before migration 0040 nothing is created', async () => {
  const db = wishFixture();
  db.raw.exec('DROP TABLE wishlist_contributions');
  db.raw.exec(readFileSync(new URL('../../migrations/0031_wishlists.sql', import.meta.url), 'utf8')); // the table as it was
  const res = await contribute(db, {});
  assert.equal(res.status, 503);
  assert.equal(count(db, 'gift_cards'), 0); assert.equal(count(db, 'gift_card_offsite'), 0);
});

test('offsite lingote: «Avisar por WhatsApp» writes to whoever receives it, only when a WhatsApp was noted', async () => {
  const db = fixture();
  const d = await (await post(db, OWNER)).json();
  const url = new URL(d.offsite.notifyUrl);
  assert.equal(url.origin + url.pathname, 'https://wa.me/50760001111');
  assert.match(url.searchParams.get('text'), /^Hola Caro: tienes un lingote de \$250 .*caro@example\.com: https:\/\/\S+\/cuenta\/billetera$/);
  const none = await (await post(db, OWNER, { requestId: 'req-0000-0000-0002', recipientWhatsapp: '' })).json();
  assert.equal(none.offsite.notifyUrl, undefined);
  const local = await (await post(db, OWNER, { requestId: 'req-0000-0000-0003', recipientWhatsapp: '6000-1111' })).json();
  assert.match(local.offsite.notifyUrl, /^https:\/\/wa\.me\/50760001111\?/);
});
