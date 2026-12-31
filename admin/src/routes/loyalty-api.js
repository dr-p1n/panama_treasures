// The Lealtad API: points, in-store purchases, certificates, settings. Authentication, host, role and CSRF are decided in index.js; roles.js maps
// `/admin/api/loyalty` to every role, and the owner-only parts (approve / reject, adjust points, void, settings, rewards) have their own, longer entries.
// Returns null when the path is not one of its, so api.js keeps matching.
import {
  adjustPoints, approvePurchase, createReward, getCardByCode, getCustomer, getDiscountByCode, listCustomerDiscounts, listDiscounts, useDiscount, getPurchase, getRewardRow, insertPurchase, listCardUses, listCards, listCustomerCards, listLedger,
  listPaymentsToReview, listPurchases, listRecentUses, getWishlistRow, listWishlistContributions, listWishlists, loyaltyReportRows, reportCustomers, listRewardRows, listSettingRows, loyaltySummary, rejectPurchase, saveSettings, searchCustomers, updateReward, useCard, voidCard,
} from '../lib/loyalty-db.js';
import { parseAdjust, parseDecision, parsePurchase, parseReward, parseSettings, parseUse, parseUseDiscount, parseVoid, presentCard, presentCustomer, presentDiscount, presentLedger, presentPurchase, presentUse, presentWishContribution, presentWishlist } from '../lib/loyalty.js';
import { cardState, discountState, earnPoints, normCode, normDiscountCode, settingsFrom } from '../../public/admin/loyalty-format.js';
import { copyFrom } from '../../public/admin/client-copy-format.js';
import { buildReport, parseOrder, parseWeeks, presentReportCustomer, weekList, weekStartMs } from '../lib/loyalty-reports.js';
import { fail, json, readJson } from './api.js';

const bad = (e) => fail(e.status, e.code, { fields: e.fields });
const settingsOut = (s) => ({ pointValueCents: s.pointValueCents, earnPercent: s.earnPercent, multiplier: s.multiplier, giftExpiryDays: s.giftExpiryDays, discountExpiryDays: s.discountExpiryDays, vipAfterPurchases: s.vipAfterPurchases, giftPartialUse: s.giftPartialUse, gift: s.gift, wish: s.wish, levels: s.levels });

/** In-store discounts for the dashboard: how many were redeemed, how many were used, how many still wait to be used (and their dollars). */
function discountTotals(rows, now) {
  const t = { redeemed: 0, used: 0, ready: 0, expired: 0, usedCents: 0, readyCents: 0 };
  for (const r of rows) {
    t.redeemed++;
    const st = discountState({ status: r.status, expiresAt: r.expires_at ?? null }, now);
    t[st]++;
    if (st === 'used') t.usedCents += r.amount_cents;
    if (st === 'ready') t.readyCents += r.amount_cents;
  }
  return t;
}

async function summary(env) {
  const now = Date.now();
  const [raw, rows] = await Promise.all([loyaltySummary(env.DB, now), listSettingRows(env.DB)]);
  const s = settingsFrom(rows);
  let active = 0; let outstanding = 0; let soldCents = 0; let issuedCents = 0; let usedCents = 0;
  for (const r of raw.cards) {
    if (r.status === 'void') continue;
    const c = { amountCents: r.amount_cents, usedCents: Number(r.used_cents), status: r.status, expiresAt: r.expires_at ?? null };
    issuedCents += c.amountCents; usedCents += c.usedCents;
    if (r.source === 'purchase') soldCents += c.amountCents;
    if (cardState(c, now) === 'active') { active++; outstanding += c.amountCents - c.usedCents; }
  }
  return json({
    points: { circulating: Number(raw.pts.circulating), issued30: Number(raw.pts.issued), redeemed30: Number(raw.pts.redeemed) },
    cards: { active, outstandingCents: outstanding, soldCents, issuedCents, usedCents },
    discounts: discountTotals(raw.discounts, now),
    pendingPurchases: raw.pending, customers: raw.customers, settings: settingsOut(s),
    recentUses: raw.recentUses.map((u) => ({ code: u.code, amountCents: u.amount_cents, appliedBy: u.applied_by, at: u.at })),
    now,
  });
}

async function purchasesList(env, url) {
  const status = url.searchParams.get('status');
  const rows = await listPurchases(env.DB, ['pending', 'approved', 'rejected'].includes(status) ? status : null);
  return json({ purchases: rows.map(presentPurchase) });
}

async function purchasePost(request, env, user) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  const p = parsePurchase(parsed.body);
  if (p.err) return bad(p.err);
  const id = await insertPurchase(env.DB, { ...p, actor: user.email, now: Date.now() });
  if (!id) return fail(404, 'customer_not_found');
  return json({ purchase: presentPurchase(await getPurchase(env.DB, id)) }, 201);
}

async function purchaseApprove(request, env, user) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  const d = parseDecision(parsed.body);
  if (d.err) return bad(d.err);
  const row = await getPurchase(env.DB, d.id);
  if (!row) return fail(404, 'not_found');
  if (row.status !== 'pending') return fail(409, 'purchase_not_pending');
  const s = settingsFrom(await listSettingRows(env.DB));
  const earn = earnPoints(row.amount_cents, s);
  if (earn.error === 'point_value_unset') return fail(409, 'point_value_unset'); // never a default: the shop says what a point is worth first
  if (earn.error) return fail(400, 'invalid');
  const ok = await approvePurchase(env.DB, { purchase: row, points: earn.points, multiplier: earn.multiplier, actor: user.email, now: Date.now() });
  if (!ok) return fail(409, 'purchase_not_pending');
  return json({ purchase: presentPurchase(await getPurchase(env.DB, d.id)), points: earn.points });
}

async function purchaseReject(request, env, user) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  const d = parseDecision(parsed.body, true);
  if (d.err) return bad(d.err);
  if (!(await getPurchase(env.DB, d.id))) return fail(404, 'not_found');
  if (!(await rejectPurchase(env.DB, { id: d.id, reason: d.reason, actor: user.email, now: Date.now() }))) return fail(409, 'purchase_not_pending');
  return json({ purchase: presentPurchase(await getPurchase(env.DB, d.id)) });
}

async function customersSearch(env, url) {
  const q = String(url.searchParams.get('q') || '').trim();
  if (q.length < 2 || q.length > 80) return json({ customers: [] });
  return json({ customers: (await searchCustomers(env.DB, q)).map(presentCustomer) });
}

async function customerGet(env, id) {
  const c = await getCustomer(env.DB, id);
  if (!c || c.anonymized_at) return fail(404, 'not_found');
  const now = Date.now();
  const [ledger, cards, discounts] = await Promise.all([listLedger(env.DB, id), listCustomerCards(env.DB, id, now), listCustomerDiscounts(env.DB, id)]);
  return json({ customer: presentCustomer(c), ledger: ledger.map(presentLedger), cards: cards.map((r) => presentCard(r, now)), discounts: discounts.map((r) => presentDiscount(r, now)) });
}

async function adjust(request, env, user) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  const a = parseAdjust(parsed.body);
  if (a.err) return bad(a.err);
  const c = await getCustomer(env.DB, a.customerId);
  if (!c || c.anonymized_at) return fail(404, 'customer_not_found');
  if (!(await adjustPoints(env.DB, { ...a, actor: user.email, now: Date.now() }))) return fail(409, 'not_enough_points');
  return json({ customer: presentCustomer(await getCustomer(env.DB, a.customerId)) });
}

async function cardLookup(env, url) {
  const now = Date.now();
  const raw = url.searchParams.get('code');
  if (raw === null) return json({ cards: (await listCards(env.DB)).map((r) => presentCard(r, now)), recentUses: (await listRecentUses(env.DB)).map((u) => ({ ...presentUse(u), code: u.code })) });
  const code = normCode(raw);
  if (!code) return fail(400, 'invalid', { fields: { code: 'invalid' } });
  const row = await getCardByCode(env.DB, code);
  if (!row) return fail(404, 'card_not_found');
  const { giftPartialUse } = settingsFrom(await listSettingRows(env.DB));
  return json({ card: presentCard(row, now), uses: (await listCardUses(env.DB, row.id)).map(presentUse), partialUse: giftPartialUse });
}

async function cardUse(request, env, user) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  const u = parseUse(parsed.body);
  if (u.err) return bad(u.err);
  const now = Date.now();
  const before = await getCardByCode(env.DB, u.code);
  if (!before) return fail(404, 'card_not_found');
  const card = presentCard(before, now);
  if (card.state === 'void') return fail(409, 'card_void');
  if (card.state === 'expired') return fail(409, 'card_expired');
  if (card.state === 'used') return fail(409, 'card_used');
  if (u.amountCents !== null && u.amountCents > card.balanceCents) return fail(409, 'card_insufficient', { balanceCents: card.balanceCents });
  // With partial use off (Admin → Lealtad) only the whole remaining balance can be used: an exact-balance amount is the same thing as "todo el saldo".
  if (u.amountCents !== null && u.amountCents !== card.balanceCents && !settingsFrom(await listSettingRows(env.DB)).giftPartialUse) return fail(409, 'partial_use_off', { balanceCents: card.balanceCents });
  // The statement re-checks all of this at the moment of writing (two counters, one balance).
  if (!(await useCard(env.DB, { ...u, note: u.note, actor: user.email, now }))) return fail(409, 'card_insufficient', { balanceCents: card.balanceCents });
  const after = await getCardByCode(env.DB, u.code);
  return json({ card: presentCard(after, now), uses: (await listCardUses(env.DB, after.id)).map(presentUse) });
}

async function discountLookup(env, url) {
  const now = Date.now();
  const raw = url.searchParams.get('code');
  if (raw === null) return json({ discounts: (await listDiscounts(env.DB)).map((r) => presentDiscount(r, now)) });
  const code = normDiscountCode(raw);
  if (!code) return fail(400, 'invalid', { fields: { code: 'invalid' } });
  const row = await getDiscountByCode(env.DB, code);
  if (!row) return fail(404, 'discount_not_found');
  return json({ discount: presentDiscount(row, now) });
}

async function discountUse(request, env, user) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  const u = parseUseDiscount(parsed.body);
  if (u.err) return bad(u.err);
  const now = Date.now();
  const before = await getDiscountByCode(env.DB, u.code);
  if (!before) return fail(404, 'discount_not_found');
  const state = presentDiscount(before, now).state;
  if (state === 'used') return fail(409, 'discount_used');
  if (state === 'expired') return fail(409, 'discount_expired');
  if (!(await useDiscount(env.DB, { code: u.code, actor: user.email, now }))) return fail(409, 'discount_used');
  return json({ discount: presentDiscount(await getDiscountByCode(env.DB, u.code), now) });
}

async function cardVoid(request, env, user) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  const v = parseVoid(parsed.body);
  if (v.err) return bad(v.err);
  const row = await getCardByCode(env.DB, v.code);
  if (!row) return fail(404, 'card_not_found');
  if (!(await voidCard(env.DB, { ...v, actor: user.email, now: Date.now() }))) return fail(409, 'card_void');
  return json({ card: presentCard(await getCardByCode(env.DB, v.code), Date.now()) });
}

async function settingsGet(env) {
  const rows = await listSettingRows(env.DB);
  return json({ settings: { ...settingsOut(settingsFrom(rows)), copy: copyFrom(rows) }, rewards: (await listRewardRows(env.DB)).map(presentReward) }); // copy = only the texts the shop edited
}
const presentReward = (r) => ({ id: r.id, title: r.title, pointsCost: r.points_cost, amountCents: r.amount_cents, active: Boolean(r.active), sort: r.sort });

async function settingsPut(request, env, user) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  const p = parseSettings(parsed.body);
  if (p.err) return bad(p.err);
  await saveSettings(env.DB, { ...p, actor: user.email, now: Date.now() });
  return settingsGet(env);
}

async function rewardPost(request, env) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  const r = parseReward(parsed.body);
  if (r.err) return bad(r.err);
  const id = await createReward(env.DB, r);
  return json({ reward: presentReward(await getRewardRow(env.DB, id)) }, 201);
}

async function rewardPatch(request, env, id) {
  if (!(await getRewardRow(env.DB, id))) return fail(404, 'not_found');
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  const r = parseReward(parsed.body, true);
  if (r.err) return bad(r.err);
  await updateReward(env.DB, id, r);
  return json({ reward: presentReward(await getRewardRow(env.DB, id)) });
}

async function reportsGet(env, url) {
  const now = Date.now();
  const weeks = parseWeeks(url.searchParams.get('weeks'));
  const order = parseOrder(url.searchParams.get('order'));
  const list = weekList(now, weeks);
  const first = list[list.length - 1];
  const [rows, customers] = await Promise.all([loyaltyReportRows(env.DB, weekStartMs(first), first), reportCustomers(env.DB, order)]);
  return json({ now, period: weeks, order, ...buildReport(now, weeks, rows), customers: customers.rows.map(presentReportCustomer), customersTotal: customers.total });
}

async function wishlistsList(env) {
  const d = await listWishlists(env.DB);
  const t = d.totals;
  return json({
    ready: d.ready, lists: d.lists.map(presentWishlist),
    totals: t ? { open: Number(t.open_n), closed: Number(t.closed_n), reached: Number(t.reached_n), raisedCents: Number(t.raised_cents), contributions: Number(t.contributions_n) } : null,
  });
}

async function wishlistGet(env, id) {
  if (!(await getWishlistRow(env.DB, id))) return fail(404, 'not_found');
  return json({ contributions: (await listWishlistContributions(env.DB, id)).map(presentWishContribution) });
}

async function paymentsReview(env) {
  const rows = await listPaymentsToReview(env.DB);
  return json({ payments: rows.map((r) => ({
    issue: r.issue, provider: r.provider, ref: r.ref || '', at: r.at, amountCents: r.amount_cents ?? null, kind: r.kind || null,
    name: r.name || '', email: r.email || '', whatsapp: r.whatsapp || '',
  })) });
}

export async function handleLoyalty(request, env, user, path, url) {
  if (path !== '/admin/api/loyalty' && !path.startsWith('/admin/api/loyalty/')) return null;
  const method = request.method;
  const GET = method === 'GET';
  const POST = method === 'POST';
  const sub = path.slice('/admin/api/loyalty'.length);
  if (sub === '/summary' && GET) return summary(env);
  if (sub === '/purchases') return GET ? purchasesList(env, url) : POST ? purchasePost(request, env, user) : fail(405, 'method_not_allowed');
  if (sub === '/purchases/approve') return POST ? purchaseApprove(request, env, user) : fail(405, 'method_not_allowed');
  if (sub === '/purchases/reject') return POST ? purchaseReject(request, env, user) : fail(405, 'method_not_allowed');
  if (sub === '/customers' && GET) return customersSearch(env, url);
  const cu = sub.match(/^\/customers\/(\d{1,12})$/);
  if (cu && GET) return customerGet(env, Number(cu[1]));
  if (sub === '/adjust') return POST ? adjust(request, env, user) : fail(405, 'method_not_allowed');
  if (sub === '/cards' && GET) return cardLookup(env, url);
  if (sub === '/cards/use') return POST ? cardUse(request, env, user) : fail(405, 'method_not_allowed');
  if (sub === '/discounts' && GET) return discountLookup(env, url);
  if (sub === '/discounts/use') return POST ? discountUse(request, env, user) : fail(405, 'method_not_allowed');
  if (sub === '/cards/void') return POST ? cardVoid(request, env, user) : fail(405, 'method_not_allowed');
  if (sub === '/reports' && GET) return reportsGet(env, url);
  if (sub === '/wishlists' && GET) return wishlistsList(env);
  const wl = sub.match(/^\/wishlists\/(\d{1,12})$/);
  if (wl && GET) return wishlistGet(env, Number(wl[1]));
  if (sub === '/payments-review') return GET ? paymentsReview(env) : fail(405, 'method_not_allowed');
  if (sub === '/settings') return GET ? settingsGet(env) : method === 'PUT' ? settingsPut(request, env, user) : fail(405, 'method_not_allowed');
  if (sub === '/rewards') return POST ? rewardPost(request, env) : fail(405, 'method_not_allowed');
  const rw = sub.match(/^\/rewards\/(\d{1,12})$/);
  if (rw) return method === 'PATCH' ? rewardPatch(request, env, Number(rw[1])) : fail(405, 'method_not_allowed');
  return fail(404, 'not_found');
}
