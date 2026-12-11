// Gate for the wishlist (group gift, 3.0): the public view leaks nothing private, the catalog (not the browser) sets the piece and price, only CONFIRMED
// contributions count, each one becomes ONE lingote for the owner and pays the contributor's gems once, the goal notice fires once, only the owner closes.
//   node --test scripts/test-wishlist.mjs        # npm run test:wishlist
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { REPO } from './content-modules.mjs';
import {
  buildGoalMail, closeWishlist, confirmContribution, createWishlist, getPublicWishlist, isContributionAmount, listMyWishlists, newWishSlug, parseContribution,
  parseListInput, validSlug, wishQuickAmounts,
} from '../src/lib/wishlist-logic.ts';
import { DAY_MS, DEFAULT_GIFT_LIMITS } from '../src/lib/loyalty-logic.ts';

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
const PIECES = { 'pt-100': { id: 'pt-100', title: 'Cartier Santos', image: '/images/x.png', priceCents: 450_000 } };
const find = (id) => PIECES[id] ?? null;
const contrib = (db, wid, cid, cents, status = 'confirmed', msg = '') =>
  Number(db.raw.prepare(`INSERT INTO wishlist_contributions (wishlist_id, contributor_customer_id, amount_cents, provider, status, message, created_at, confirmed_at) VALUES (?,?,?,?,?,?,?,?)`)
    .run(wid, cid, cents, 'yappy', status, msg, NOW, status === 'confirmed' ? NOW : null).lastInsertRowid);
const wid = (db, slug) => Number(db.raw.prepare(`SELECT id FROM wishlists WHERE slug = ?`).get(slug).id);

test('A  the slug is 10 random characters from a safe alphabet', () => {
  const s = new Set(Array.from({ length: 200 }, newWishSlug));
  assert.equal(s.size, 200);
  for (const x of s) assert.ok(validSlug(x), x);
  assert.equal(validSlug('short'), false);
  assert.equal(validSlug('ABCDEFGHJK'), false);
  assert.equal(validSlug(undefined), false);
});

test('B  amounts: the configured quick buttons up to $500 or "Otro" in whole dollars inside its range (defaults $25 to $2,000)', () => {
  const L = DEFAULT_GIFT_LIMITS;
  assert.deepEqual(wishQuickAmounts(L), [10_000, 25_000, 50_000]);
  assert.deepEqual([10_000, 25_000, 50_000, 2_500, 7_500, 200_000].map((c) => isContributionAmount(c, L)), [true, true, true, true, true, true]);
  assert.deepEqual([2_400, 200_100, 7_550, 0, -100, NaN].map((c) => isContributionAmount(c, L)), [false, false, false, false, false, false]);
  const mine = { quickCents: [5_000, 30_000, 90_000], minCents: 5_000, maxCents: 90_000 };  // the shop's own limits
  assert.deepEqual(wishQuickAmounts(mine), [5_000, 30_000]);
  assert.deepEqual([5_000, 12_300, 90_000, 2_500, 90_100].map((c) => isContributionAmount(c, mine)), [true, true, true, false, false]);
  assert.equal(isContributionAmount(200_000, null), true);  // already paid: only sanity-checked
  assert.equal(isContributionAmount(2_550, null), false);
});

test('C  creating: the catalog sets the piece and the goal, the browser cannot', () => {
  const ok = parseListInput({ kind: 'piece', occasion: 'cumpleanos', pieceId: 'pt-100', goalCents: 1, title: '', message: ' Mi sueño \n ' }, find);
  assert.ok(ok.ok);
  assert.equal(ok.input.goalCents, 450_000);        // the price came from the catalog, not from the request
  assert.equal(ok.input.title, 'Cartier Santos');   // no title typed: the piece's own
  assert.equal(ok.input.message, 'Mi sueño');
  assert.deepEqual(parseListInput({ kind: 'piece', occasion: 'boda', pieceId: 'nope' }, find).fields, ['pieceId']);
  assert.deepEqual(parseListInput({ kind: 'wallet', occasion: 'boda', title: '', goalCents: 5_000 }, find).fields, ['goalCents', 'title']);
  assert.deepEqual(parseListInput({ kind: 'wallet', occasion: 'otra', title: 'Mi boda', goalCents: 150_050 }, find).fields, ['goalCents']); // not whole dollars
  assert.ok(parseListInput({ kind: 'wallet', occasion: 'otra', title: 'Mi boda', goalCents: 150_000 }, find).ok);
  assert.ok(parseListInput({ kind: 'wallet', occasion: 'evento', title: 'Mi fiesta', goalCents: 150_000 }, find).ok, 'evento especial is an occasion');
  assert.deepEqual(parseListInput(null, find).fields, ['kind', 'occasion']);
  assert.deepEqual(parseListInput({ kind: 'wallet', occasion: 'viaje', title: 'x', goalCents: 20_000 }, find).fields, ['occasion']);
});

test('D  at most 5 open lists per person; closing frees a place; only the owner closes', async () => {
  const db = newDb();
  const ana = addCustomer(db, 'ana@example.com', 'Ana María Pérez');
  const bea = addCustomer(db, 'bea@example.com', 'Beatriz Gómez');
  const input = { kind: 'wallet', occasion: 'navidad', title: 'Navidad', message: '', pieceId: '', goalCents: 20_000 };
  const slugs = [];
  for (let i = 0; i < 5; i++) { const r = await createWishlist({ db, ownerId: ana, input, piece: null, now: NOW }); assert.ok(r.ok); slugs.push(r.slug); }
  assert.deepEqual(await createWishlist({ db, ownerId: ana, input, piece: null, now: NOW }), { ok: false, error: 'too_many_open' });
  assert.deepEqual(await closeWishlist(db, bea, slugs[0], NOW), { ok: false });       // somebody else cannot close it
  assert.deepEqual(await closeWishlist(db, ana, slugs[0], NOW), { ok: true });
  assert.deepEqual(await closeWishlist(db, ana, slugs[0], NOW), { ok: false });       // already closed: nothing changes
  assert.ok((await createWishlist({ db, ownerId: ana, input, piece: null, now: NOW })).ok);
  assert.deepEqual(await closeWishlist(db, ana, 'not-a-slug', NOW), { ok: false });
});

test('E  the public view shows first name + initial and sums only CONFIRMED contributions; it leaks no e-mail or phone', async () => {
  const db = newDb();
  const ana = addCustomer(db, 'ana@example.com', 'Ana María Pérez');
  const luis = addCustomer(db, 'luis@example.com', 'Luis Carlos Rodríguez');
  const r = await createWishlist({ db, ownerId: ana, input: parseListInput({ kind: 'piece', occasion: 'aniversario', pieceId: 'pt-100', message: 'Gracias' }, find).input, piece: PIECES['pt-100'], now: NOW });
  const id = wid(db, r.slug);
  contrib(db, id, luis, 25_000, 'confirmed', '¡Felicidades!');
  contrib(db, id, luis, 50_000, 'pending');
  contrib(db, id, luis, 10_000, 'failed');
  const v = await getPublicWishlist(db, r.slug);
  assert.equal(v.raisedCents, 25_000);
  assert.equal(v.goalCents, 450_000);
  assert.equal(v.pct, 5);
  assert.equal(v.reached, false);
  assert.equal(v.count, 1);
  assert.equal(v.ownerName, 'Ana M.');
  assert.deepEqual(v.contributions.map((c) => [c.name, c.amountCents, c.message]), [['Luis C.', 25_000, '¡Felicidades!']]);
  assert.equal(v.occasionLabel, 'Aniversario');
  const text = JSON.stringify(v);
  for (const secret of ['ana@example.com', 'luis@example.com', '50760001111', 'Pérez', 'Rodríguez']) assert.ok(!text.includes(secret), `leaked ${secret}`);
  assert.equal(await getPublicWishlist(db, 'zzzzzzzzzz'), null);
  assert.equal(await getPublicWishlist(db, 'x'), null);
});

test('F  a confirmed contribution becomes ONE lingote in the owner Bóveda and pays the contributor gems once', async () => {
  const db = newDb();
  setSetting(db, 'point_value_cents', '100');
  const ana = addCustomer(db, 'ana@example.com', 'Ana María Pérez');
  const luis = addCustomer(db, 'luis@example.com', 'Luis Carlos Rodríguez');
  const r = await createWishlist({ db, ownerId: ana, input: { kind: 'wallet', occasion: 'cumpleanos', title: 'Mi cumple', message: '', pieceId: '', goalCents: 50_000 }, piece: null, now: NOW });
  const id = wid(db, r.slug);
  const k = contrib(db, id, luis, 25_000, 'confirmed', 'Con cariño');
  const a = await confirmContribution({ db, contributionId: k, now: NOW, code: 'PT-AAAA-BBBB' });
  assert.ok(a.ok && a.created);
  assert.equal(a.code, 'PT-AAAA-BBBB');
  assert.equal(a.goalReachedNow, false);
  const card = db.raw.prepare(`SELECT * FROM gift_cards WHERE id = ?`).get(a.cardId);
  assert.equal(card.owner_customer_id, ana);               // in the OWNER's Bóveda
  assert.equal(card.buyer_customer_id, luis);
  assert.equal(card.amount_cents, 25_000);
  assert.equal(card.payment_id, null);
  assert.equal(card.message, 'Con cariño');
  assert.equal(card.status, 'active');
  assert.equal(Number(db.raw.prepare(`SELECT COUNT(*) AS n FROM points_ledger WHERE customer_id = ? AND ref = ?`).get(luis, `wishlist:${k}`).n), 1);
  assert.equal(Number(db.raw.prepare(`SELECT delta FROM points_ledger WHERE customer_id = ?`).get(luis).delta), 2); // 1 % of $250 at $1 per point
  // a repeated webhook writes nothing more
  const b = await confirmContribution({ db, contributionId: k, now: NOW + 5_000, code: 'PT-CCCC-DDDD' });
  assert.ok(b.ok && !b.created);
  assert.equal(b.code, 'PT-AAAA-BBBB');
  assert.equal(Number(db.raw.prepare(`SELECT COUNT(*) AS n FROM gift_cards`).get().n), 1);
  assert.equal(Number(db.raw.prepare(`SELECT COUNT(*) AS n FROM points_ledger`).get().n), 1);
});

test('G  not confirmed, unknown or tampered: nothing is created', async () => {
  const db = newDb();
  const ana = addCustomer(db, 'ana@example.com', 'Ana');
  const luis = addCustomer(db, 'luis@example.com', 'Luis');
  const r = await createWishlist({ db, ownerId: ana, input: { kind: 'wallet', occasion: 'otra', title: 'x', message: '', pieceId: '', goalCents: 20_000 }, piece: null, now: NOW });
  const id = wid(db, r.slug);
  assert.deepEqual(await confirmContribution({ db, contributionId: 999, now: NOW }), { ok: false, error: 'not_found' });
  assert.deepEqual(await confirmContribution({ db, contributionId: contrib(db, id, luis, 10_000, 'pending'), now: NOW }), { ok: false, error: 'not_confirmed' });
  assert.deepEqual(await confirmContribution({ db, contributionId: contrib(db, id, luis, 1_234, 'confirmed'), now: NOW }), { ok: false, error: 'bad_order' });
  assert.equal(Number(db.raw.prepare(`SELECT COUNT(*) AS n FROM gift_cards`).get().n), 0);
});

test('H  with no point value set the lingote is still issued and the contributor gets 0 gems', async () => {
  const db = newDb();
  const ana = addCustomer(db, 'ana@example.com', 'Ana');
  const luis = addCustomer(db, 'luis@example.com', 'Luis');
  const r = await createWishlist({ db, ownerId: ana, input: { kind: 'wallet', occasion: 'otra', title: 'x', message: '', pieceId: '', goalCents: 20_000 }, piece: null, now: NOW });
  const k = contrib(db, wid(db, r.slug), luis, 10_000);
  assert.ok((await confirmContribution({ db, contributionId: k, now: NOW })).ok);
  assert.equal(Number(db.raw.prepare(`SELECT COUNT(*) AS n FROM gift_cards`).get().n), 1);
  assert.equal(Number(db.raw.prepare(`SELECT COUNT(*) AS n FROM points_ledger`).get().n), 0);
});

test('I  the "goal reached" notice fires once, on the contribution that completes the goal', async () => {
  const db = newDb();
  const ana = addCustomer(db, 'ana@example.com', 'Ana María Pérez');
  const luis = addCustomer(db, 'luis@example.com', 'Luis');
  const r = await createWishlist({ db, ownerId: ana, input: { kind: 'wallet', occasion: 'boda', title: 'Boda', message: '', pieceId: '', goalCents: 30_000 }, piece: null, now: NOW });
  const id = wid(db, r.slug);
  // like the real flow: the provider confirms one payment at a time, and only then is the contribution confirmed here
  const confirmPayment = (k) => db.raw.prepare(`UPDATE wishlist_contributions SET status = 'confirmed', confirmed_at = ? WHERE id = ?`).run(NOW, k);
  const k1 = contrib(db, id, luis, 10_000, 'pending'); const k2 = contrib(db, id, luis, 25_000, 'pending'); const k3 = contrib(db, id, luis, 10_000, 'pending');
  confirmPayment(k1);
  assert.equal((await confirmContribution({ db, contributionId: k1, now: NOW })).goalReachedNow, false);
  confirmPayment(k2);
  const second = await confirmContribution({ db, contributionId: k2, now: NOW });
  assert.equal(second.goalReachedNow, true);
  assert.equal(second.ownerEmail, 'ana@example.com');
  confirmPayment(k3);
  assert.equal((await confirmContribution({ db, contributionId: k3, now: NOW })).goalReachedNow, false); // past the goal: already notified
  assert.equal((await confirmContribution({ db, contributionId: k2, now: NOW })).goalReachedNow, false); // a repeated webhook: nothing
  const v = await getPublicWishlist(db, r.slug);
  assert.equal(v.reached, true);
  assert.equal(v.pct, 100);
  assert.equal(v.raisedCents, 45_000);
  const mail = buildGoalMail({ ownerName: second.ownerName, title: second.title, goalCents: second.goalCents }, 'https://panamatreasures.com');
  assert.match(mail.subject, /Boda/);
  assert.match(mail.text, /^Ana: su lista «Boda» llegó a su meta de \$300/);
});

test('J  contributions validate: slug, amount and method; the message is trimmed', () => {
  const ok = parseContribution({ slug: 'abcdefghjk', amountCents: 25_000, method: 'yappy', message: '  hola \n mundo ' }, DEFAULT_GIFT_LIMITS);
  assert.ok(ok.ok);
  assert.equal(ok.contribution.message, 'hola mundo');
  assert.deepEqual(parseContribution({ slug: 'bad', amountCents: 25, method: 'cash' }, DEFAULT_GIFT_LIMITS).fields, ['slug', 'amount', 'method']);
  assert.equal(parseContribution({ slug: 'abcdefghjk', amountCents: 25_000, method: 'paguelofacil', message: 'x'.repeat(500) }, DEFAULT_GIFT_LIMITS).contribution.message.length, 140);
});

test('K  "mis listas": mine only, open first, with the totals', async () => {
  const db = newDb();
  const ana = addCustomer(db, 'ana@example.com', 'Ana');
  const bea = addCustomer(db, 'bea@example.com', 'Bea');
  const mk = (owner, title) => createWishlist({ db, ownerId: owner, input: { kind: 'wallet', occasion: 'otra', title, message: '', pieceId: '', goalCents: 20_000 }, piece: null, now: NOW });
  const a1 = await mk(ana, 'Vieja'); const a2 = await mk(ana, 'Nueva'); await mk(bea, 'De Bea');
  contrib(db, wid(db, a1.slug), bea, 10_000);
  await closeWishlist(db, ana, a1.slug, NOW + 1);
  const mine = await listMyWishlists(db, ana);
  assert.deepEqual(mine.map((l) => [l.title, l.open, l.raisedCents, l.pct]), [['Nueva', true, 0, 0], ['Vieja', false, 10_000, 50]]);
  assert.equal(JSON.stringify(mine).includes('bea@example.com'), false);
  assert.ok(a2.ok);
});

test('L  a list with no figure ("regalos de Panama Treasures"): no goal, no bar, never "reached", the notice never fires, every confirmed contribution is a lingote', async () => {
  const db = newDb();
  const ana = addCustomer(db, 'ana@example.com', 'Ana María Pérez');
  const luis = addCustomer(db, 'luis@example.com', 'Luis Castro');
  const p = parseListInput({ kind: 'open', occasion: 'evento', title: 'Mi fiesta', goalCents: 999_900, pieceId: 'x' }, () => null);
  assert.ok(p.ok); assert.equal(p.input.goalCents, 0, 'a typed goal is ignored: an open list has none');
  assert.deepEqual(parseListInput({ kind: 'open', occasion: 'evento', title: '' }, () => null).fields, ['title']);
  const r = await createWishlist({ db, ownerId: ana, input: p.input, piece: null, now: NOW });
  const id = wid(db, r.slug);
  const k = contrib(db, id, luis, 50_000);
  const c = await confirmContribution({ db, contributionId: k, now: NOW });
  assert.ok(c.ok && c.created && !c.goalReachedNow, 'no goal: nothing to reach');
  const pub = await getPublicWishlist(db, r.slug);
  assert.equal(pub.goalCents, 0); assert.equal(pub.pct, 0); assert.equal(pub.reached, false); assert.equal(pub.raisedCents, 50_000); assert.equal(pub.open, true);
  const mine = (await listMyWishlists(db, ana))[0];
  assert.equal(mine.kind, 'open'); assert.equal(mine.reached, false);
  assert.equal(Number(db.raw.prepare(`SELECT COUNT(*) AS n FROM gift_cards`).get().n), 1);
});
