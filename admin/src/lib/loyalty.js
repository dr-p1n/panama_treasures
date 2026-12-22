// Lealtad (3.0) for the admin: parsers for what the team sends, presenters for what the screens draw. Pure, no SQL, no I/O.
// The rules that move money are shared with the customer site (public/admin/loyalty-format.js; parity test in scripts/test-loyalty.mjs).
import { cleanText } from './validate.js';
import { COPY_PREFIX, cleanCopy, copyDef } from '../../public/admin/client-copy-format.js';
import { GIFT_LIMIT_BOUNDS, OFFSITE_METHOD_LABEL, WISH_LIMIT_BOUNDS, cardBalance, cardState, discountState, normCode, normDiscountCode, parseLevels, parseUsdToCents } from '../../public/admin/loyalty-format.js';

export { cardBalance, cardState, discountState, normCode, normDiscountCode, parseUsdToCents };
export const MAX_ADJUST = 100_000;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 32 symbols, no 0/O/1/I (same as the customer site)
/** `PT-XXXX-XXXX`, uniform over the alphabet (256 is a multiple of 32, so a byte maps without bias). */
export function newGiftCode() {
  const s = [...crypto.getRandomValues(new Uint8Array(8))].map((x) => CODE_ALPHABET[x % 32]).join('');
  return `PT-${s.slice(0, 4)}-${s.slice(4)}`;
}
const err = (fields, status = 400) => ({ err: { status, code: 'invalid', fields } });
const only = (body, allowed) => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { bad: { body: 'object' } };
  const unknown = Object.keys(body).filter((k) => !allowed.includes(k));
  return unknown.length ? { bad: Object.fromEntries(unknown.map((k) => [k, 'unknown'])) } : {};
};
const intIn = (v, min, max) => (Number.isInteger(v) && v >= min && v <= max ? v : null);

const EMAIL_RE = /^[^\s@<>"',;]{1,64}@[^\s@<>"',;]{1,255}\.[^\s@<>"',;]{2,}$/; // same as the customer site: it is what the recipient signs in with
/** A run of 13 to 19 digits that passes the card checksum: a card number typed by mistake. Never stored. */
function looksLikeCard(text) {
  for (const run of String(text).match(/\d(?:[ .-]?\d){12,18}/g) ?? []) {
    const d = run.replace(/\D/g, '');
    let sum = 0;
    for (let i = 0; i < d.length; i++) { let n = Number(d[d.length - 1 - i]); if (i % 2) { n *= 2; if (n > 9) n -= 9; } sum += n; }
    if (sum % 10 === 0) return true;
  }
  return false;
}

/** POST /loyalty/cards/offsite: a lingote charged outside the site. `requestId` is one per opened form, so a repeat cannot create a second one. */
export function parseOffsite(body) {
  const o = only(body, ['requestId', 'customerId', 'amountUsd', 'recipientName', 'recipientEmail', 'recipientWhatsapp', 'message', 'method', 'reference', 'sendEmail']);
  if (o.bad) return err(o.bad);
  const fields = {};
  const requestId = typeof body.requestId === 'string' && /^[A-Za-z0-9-]{16,64}$/.test(body.requestId) ? body.requestId : '';
  if (!requestId) fields.requestId = 'invalid';
  const customerId = intIn(body.customerId, 1, 1e12);
  if (!customerId) fields.customerId = 'invalid';
  const amountCents = parseUsdToCents(body.amountUsd);
  if (!amountCents) fields.amountUsd = 'invalid';
  const recipientName = cleanText(body.recipientName, 60).replace(/\s+/g, ' ');
  if (!recipientName) fields.recipientName = 'invalid';
  const recipientEmail = typeof body.recipientEmail === 'string' ? body.recipientEmail.trim().toLowerCase() : '';
  if (!(recipientEmail.length <= 254 && EMAIL_RE.test(recipientEmail))) fields.recipientEmail = 'invalid';
  const recipientWhatsapp = typeof body.recipientWhatsapp === 'string' ? body.recipientWhatsapp.replace(/\D/g, '') : '';
  if (recipientWhatsapp && (recipientWhatsapp.length < 8 || recipientWhatsapp.length > 15)) fields.recipientWhatsapp = 'invalid';
  const message = cleanText(body.message, 200).replace(/\s+/g, ' ');
  const method = Object.hasOwn(OFFSITE_METHOD_LABEL, body.method) ? body.method : '';
  if (!method) fields.method = 'invalid';
  const reference = cleanText(body.reference, 60);
  if (looksLikeCard(reference) || (method && method !== 'cash' && !reference)) fields.reference = 'invalid';
  if (body.sendEmail !== undefined && typeof body.sendEmail !== 'boolean') fields.sendEmail = 'invalid';
  if (Object.keys(fields).length) return err(fields);
  return { requestId, customerId, amountCents, recipientName, recipientEmail, recipientWhatsapp, message, method, reference, sendEmail: body.sendEmail === true };
}

/** POST /loyalty/wishlists/<id>/offsite: a contribution to a list, charged outside the site. The contributor must have an account. */
export function parseWishOffsite(body) {
  const o = only(body, ['requestId', 'customerId', 'amountUsd', 'message', 'method', 'reference', 'sendEmail']);
  if (o.bad) return err(o.bad);
  const fields = {};
  const requestId = typeof body.requestId === 'string' && /^[A-Za-z0-9-]{16,64}$/.test(body.requestId) ? body.requestId : '';
  if (!requestId) fields.requestId = 'invalid';
  const customerId = intIn(body.customerId, 1, 1e12);
  if (!customerId) fields.customerId = 'invalid';
  const amountCents = parseUsdToCents(body.amountUsd);
  if (!amountCents) fields.amountUsd = 'invalid';
  const message = cleanText(body.message, 140).replace(/\s+/g, ' ');
  const method = Object.hasOwn(OFFSITE_METHOD_LABEL, body.method) ? body.method : '';
  if (!method) fields.method = 'invalid';
  const reference = cleanText(body.reference, 60);
  if (looksLikeCard(reference) || (method && method !== 'cash' && !reference)) fields.reference = 'invalid';
  if (body.sendEmail !== undefined && typeof body.sendEmail !== 'boolean') fields.sendEmail = 'invalid';
  if (Object.keys(fields).length) return err(fields);
  return { requestId, customerId, amountCents, message, method, reference, sendEmail: body.sendEmail === true };
}

/** { customerId, amountCents, note } from POST /loyalty/purchases, or { err }. */
export function parsePurchase(body) {
  const o = only(body, ['customerId', 'amountUsd', 'note']);
  if (o.bad) return err(o.bad);
  const fields = {};
  const customerId = intIn(body.customerId, 1, 1e12);
  if (!customerId) fields.customerId = 'invalid';
  const amountCents = parseUsdToCents(body.amountUsd);
  if (!amountCents) fields.amountUsd = 'invalid';
  const note = cleanText(body.note, 120);
  if (Object.keys(fields).length) return err(fields);
  return { customerId, amountCents, note };
}

export function parseDecision(body, needReason = false) {
  const o = only(body, needReason ? ['id', 'reason'] : ['id']);
  if (o.bad) return err(o.bad);
  const id = intIn(body.id, 1, 1e12);
  if (!id) return err({ id: 'invalid' });
  const reason = cleanText(body.reason, 200);
  if (needReason && reason.length < 3) return err({ reason: 'invalid' });
  return { id, reason };
}

/** { customerId, delta, note }: a note is always required; an adjustment is a movement in the ledger, never an edit. */
export function parseAdjust(body) {
  const o = only(body, ['customerId', 'delta', 'note']);
  if (o.bad) return err(o.bad);
  const fields = {};
  const customerId = intIn(body.customerId, 1, 1e12);
  if (!customerId) fields.customerId = 'invalid';
  const delta = Number(body.delta);
  if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > MAX_ADJUST) fields.delta = 'invalid';
  const note = cleanText(body.note, 200);
  if (note.length < 3) fields.note = 'invalid';
  if (Object.keys(fields).length) return err(fields);
  return { customerId, delta, note };
}

/** { code, amountCents | null (= the whole balance), note } from POST /loyalty/cards/use. */
export function parseUse(body) {
  const o = only(body, ['code', 'amountUsd', 'all', 'note']);
  if (o.bad) return err(o.bad);
  const fields = {};
  const code = normCode(body.code);
  if (!code) fields.code = 'invalid';
  const all = body.all === true;
  const amountCents = all ? null : parseUsdToCents(body.amountUsd);
  if (!all && !amountCents) fields.amountUsd = 'invalid';
  if (Object.keys(fields).length) return err(fields);
  return { code, amountCents, note: cleanText(body.note, 200) };
}

/** POST /loyalty/discounts/use: the whole discount is applied at once (no partial use), so only the code travels. */
export function parseUseDiscount(body) {
  const o = only(body, ['code']);
  if (o.bad) return err(o.bad);
  const code = normDiscountCode(body.code);
  return code ? { code } : err({ code: 'invalid' });
}

export function parseVoid(body) {
  const o = only(body, ['code', 'reason']);
  if (o.bad) return err(o.bad);
  const code = normCode(body.code);
  const reason = cleanText(body.reason, 200);
  const fields = {};
  if (!code) fields.code = 'invalid';
  if (reason.length < 3) fields.reason = 'invalid';
  return Object.keys(fields).length ? err(fields) : { code, reason };
}

/** A reward the shop lets customers redeem: it always produces an in-store discount of `amountCents` dollars (not a gold bar). */
export function parseReward(body, partial = false) {
  const o = only(body, ['title', 'pointsCost', 'amountUsd', 'active', 'sort']);
  if (o.bad) return err(o.bad);
  const out = {}; const fields = {};
  if (!partial || 'title' in body) { const t = cleanText(body.title, 80); if (t) out.title = t; else fields.title = 'invalid'; }
  if (!partial || 'pointsCost' in body) { const n = intIn(Number(body.pointsCost), 1, 1e7); if (n) out.pointsCost = n; else fields.pointsCost = 'invalid'; }
  if (!partial || 'amountUsd' in body) { const c = parseUsdToCents(body.amountUsd); if (c) out.amountCents = c; else fields.amountUsd = 'invalid'; }
  if ('active' in body) { if (typeof body.active === 'boolean') out.active = body.active; else fields.active = 'invalid'; }
  if ('sort' in body) { const n = intIn(Number(body.sort), 0, 1e6); if (n !== null) out.sort = n; else fields.sort = 'invalid'; }
  return Object.keys(fields).length ? err(fields) : out;
}

/**
 * PUT /loyalty/settings. Every key is optional; a key sent as null/'' is CLEARED (back to "not decided"). Returns { sets: {key: string}, clears: [key] }.
 *   pointValueUsd: dollars one point is worth (stored in cents)   earnPercent: 1..100   multiplier: 1 | 2
 *   giftExpiryDays: days a gold bar lasts (empty = never)         discountExpiryDays: days an in-store discount lasts (empty = never)
 *   vipAfterPurchases: 1..20, purchases that move a buyer into the VIP list (default 2)
 *   giftPartialUse: true | false, whether the counter may use part of a gold bar's balance (default on)
 *   giftCustomMinUsd, giftCustomMaxUsd, giftQuickAmountsUsd: what a lingote can be bought for ("Otro" range and the quick buttons), whole dollars. All three
 *     travel together (the range and the buttons must agree); all three empty = back to the defaults.
 *   wishGoalMinUsd, wishGoalMaxUsd, wishMaxOpen, wishQuickCapUsd: the wishlist limits (goal range in whole dollars, lists open at once, and the cap of the quick
 *     contribution buttons in whole dollars). The four travel together; all four empty = back to the defaults.
 *   copy: { <textId>: string | '' | null } the texts of the customer screens (Admin → Lealtad → Textos; ids in client-copy-format.js). Each one is independent: a text sent
 *     empty/null is CLEARED (that text goes back to the draft); one that fails cleanCopy is refused as `copy_<id>`; an unknown id is refused as `copy`.
 *   levels: [{ name, min, benefits?: string[] }]
 */
export function parseSettings(body) {
  const o = only(body, ['pointValueUsd', 'earnPercent', 'multiplier', 'giftExpiryDays', 'discountExpiryDays', 'vipAfterPurchases', 'giftPartialUse', 'giftCustomMinUsd', 'giftCustomMaxUsd', 'giftQuickAmountsUsd', 'wishGoalMinUsd', 'wishGoalMaxUsd', 'wishMaxOpen', 'wishQuickCapUsd', 'copy', 'levels']);
  if (o.bad) return err(o.bad);
  const sets = {}; const clears = []; const fields = {};
  const empty = (v) => v === null || v === '';
  if ('pointValueUsd' in body) {
    if (empty(body.pointValueUsd)) clears.push('point_value_cents');
    else { const c = parseUsdToCents(body.pointValueUsd); if (c) sets.point_value_cents = String(c); else fields.pointValueUsd = 'invalid'; }
  }
  if ('earnPercent' in body) { const n = intIn(Number(body.earnPercent), 1, 100); if (n) sets.earn_percent = String(n); else fields.earnPercent = 'invalid'; }
  if ('multiplier' in body) { const n = Number(body.multiplier); if (n === 1 || n === 2) sets.multiplier = String(n); else fields.multiplier = 'invalid'; }
  if ('giftExpiryDays' in body) {
    if (empty(body.giftExpiryDays)) clears.push('gift_expiry_days');
    else { const n = intIn(Number(body.giftExpiryDays), 1, 3650); if (n) sets.gift_expiry_days = String(n); else fields.giftExpiryDays = 'invalid'; }
  }
  if ('discountExpiryDays' in body) {
    if (empty(body.discountExpiryDays)) clears.push('discount_expiry_days');
    else { const n = intIn(Number(body.discountExpiryDays), 1, 3650); if (n) sets.discount_expiry_days = String(n); else fields.discountExpiryDays = 'invalid'; }
  }
  if ('vipAfterPurchases' in body) { const n = intIn(Number(body.vipAfterPurchases), 1, 20); if (n) sets.vip_after_purchases = String(n); else fields.vipAfterPurchases = 'invalid'; } // buyers who reach this many purchases join the VIP list
  if ('giftPartialUse' in body) {
    if (typeof body.giftPartialUse === 'boolean') sets.gift_partial_use = body.giftPartialUse ? '1' : '0'; else fields.giftPartialUse = 'invalid';
  }
  const gk = ['giftCustomMinUsd', 'giftCustomMaxUsd', 'giftQuickAmountsUsd'];
  if (gk.some((k) => k in body)) {
    const allEmpty = gk.every((k) => k in body && (empty(body[k]) || (Array.isArray(body[k]) && !body[k].length)));
    if (allEmpty) clears.push('gift_custom_min_cents', 'gift_custom_max_cents', 'gift_quick_amounts');
    else {
      const min = intIn(Number(body.giftCustomMinUsd), GIFT_LIMIT_BOUNDS.minCents / 100, GIFT_LIMIT_BOUNDS.maxCents / 100);
      const max = intIn(Number(body.giftCustomMaxUsd), GIFT_LIMIT_BOUNDS.minCents / 100, GIFT_LIMIT_BOUNDS.maxCents / 100);
      if (!min || empty(body.giftCustomMinUsd)) fields.giftCustomMinUsd = 'invalid';
      if (!max || empty(body.giftCustomMaxUsd)) fields.giftCustomMaxUsd = 'invalid';
      if (min && max && min > max) fields.giftCustomMinUsd = 'invalid';
      const q = Array.isArray(body.giftQuickAmountsUsd) ? body.giftQuickAmountsUsd.map((x) => (empty(x) ? NaN : Number(x))) : null;
      const okQ = q && q.length >= 1 && q.length <= GIFT_LIMIT_BOUNDS.quickMax && q.every((n) => intIn(n, 1, GIFT_LIMIT_BOUNDS.maxCents / 100)) && new Set(q).size === q.length;
      if (!okQ || (min && max && !q.every((n) => n >= min && n <= max))) fields.giftQuickAmountsUsd = 'invalid';
      if (!fields.giftCustomMinUsd && !fields.giftCustomMaxUsd && !fields.giftQuickAmountsUsd) {
        sets.gift_custom_min_cents = String(min * 100); sets.gift_custom_max_cents = String(max * 100);
        sets.gift_quick_amounts = JSON.stringify(q.map((n) => n * 100).sort((a, b) => a - b));
      }
    }
  }
  const wk = ['wishGoalMinUsd', 'wishGoalMaxUsd', 'wishMaxOpen', 'wishQuickCapUsd'];
  if (wk.some((k) => k in body)) {
    if (wk.every((k) => k in body && empty(body[k]))) clears.push('wish_goal_min_cents', 'wish_goal_max_cents', 'wish_max_open', 'wish_quick_cap_cents');
    else {
      const lo = WISH_LIMIT_BOUNDS.minCents / 100; const hi = WISH_LIMIT_BOUNDS.maxCents / 100;
      const gmin = empty(body.wishGoalMinUsd) ? null : intIn(Number(body.wishGoalMinUsd), lo, hi);
      const gmax = empty(body.wishGoalMaxUsd) ? null : intIn(Number(body.wishGoalMaxUsd), lo, hi);
      const open = empty(body.wishMaxOpen) ? null : intIn(Number(body.wishMaxOpen), 1, WISH_LIMIT_BOUNDS.maxOpen);
      const cap = empty(body.wishQuickCapUsd) ? null : intIn(Number(body.wishQuickCapUsd), lo, hi);
      if (!gmin) fields.wishGoalMinUsd = 'invalid';
      if (!gmax) fields.wishGoalMaxUsd = 'invalid';
      if (gmin && gmax && gmin > gmax) fields.wishGoalMinUsd = 'invalid';
      if (!open) fields.wishMaxOpen = 'invalid';
      if (!cap) fields.wishQuickCapUsd = 'invalid';
      if (!fields.wishGoalMinUsd && !fields.wishGoalMaxUsd && !fields.wishMaxOpen && !fields.wishQuickCapUsd) {
        sets.wish_goal_min_cents = String(gmin * 100); sets.wish_goal_max_cents = String(gmax * 100);
        sets.wish_max_open = String(open); sets.wish_quick_cap_cents = String(cap * 100);
      }
    }
  }
  if ('copy' in body) {
    if (!body.copy || typeof body.copy !== 'object' || Array.isArray(body.copy)) fields.copy = 'invalid';
    else {
      for (const [id, v] of Object.entries(body.copy)) {
        if (!copyDef(id)) { fields.copy = 'invalid'; continue; }
        if (empty(v) || (typeof v === 'string' && !v.trim())) clears.push(COPY_PREFIX + id);
        else { const c = cleanCopy(id, v); if (c !== null) sets[COPY_PREFIX + id] = c; else fields[`copy_${id}`] = 'invalid'; }
      }
    }
  }
  if ('levels' in body) {
    if (!Array.isArray(body.levels)) fields.levels = 'invalid';
    else if (!body.levels.length) clears.push('levels');
    else {
      const parsed = parseLevels(body.levels);
      if (parsed.length !== body.levels.length) fields.levels = 'invalid';
      else sets.levels = JSON.stringify(parsed);
    }
  }
  return Object.keys(fields).length ? err(fields) : { sets, clears };
}

// ── presenters (camelCase for the screens) ──
export const presentCustomer = (r) => ({ id: r.id, name: r.name || '', email: r.email || '', whatsapp: r.whatsapp || '', balance: Number(r.balance ?? 0), earnedTotal: Number(r.earned_total ?? 0), anonymized: Boolean(r.anonymized_at) });
export const presentPurchase = (r) => ({
  id: r.id, customerId: r.customer_id, customerName: r.customer_name || '', customerEmail: r.customer_email || '', amountCents: r.amount_cents, note: r.note || '', status: r.status,
  submittedBy: r.submitted_by, submittedAt: r.submitted_at, decidedBy: r.decided_by ?? null, decidedAt: r.decided_at ?? null, rejectReason: r.reject_reason || '', points: r.points ?? null,
});
export const presentLedger = (r) => ({ id: r.id, delta: r.delta, reason: r.reason, note: r.note || '', ref: r.ref || '', multiplier: r.multiplier, createdBy: r.created_by, createdAt: r.created_at });
export function presentCard(r, now) {
  const c = {
    id: r.id, code: r.code, amountCents: r.amount_cents, usedCents: Number(r.used_cents ?? 0), source: r.source === 'reward' && !r.reward_id ? 'prize' : r.source, status: r.status,
    recipientName: r.recipient_name || '', recipientEmail: r.recipient_email || '', message: r.message || '', buyerName: r.buyer_name || '', ownerName: r.owner_name || '', ownerEmail: r.owner_email || '',
    claimed: r.owner_customer_id !== null && r.owner_customer_id !== undefined, createdAt: r.created_at, expiresAt: r.expires_at ?? null,
  };
  return { ...c, balanceCents: cardBalance(c), state: cardState(c, now) };
}
export function presentDiscount(r, now) {
  return {
    id: r.id, code: r.code, title: r.title, amountCents: r.amount_cents, pointsSpent: r.points_spent, state: discountState({ status: r.status, expiresAt: r.expires_at ?? null }, now),
    createdAt: r.created_at, expiresAt: r.expires_at ?? null, usedBy: r.used_by ?? null, usedAt: r.used_at ?? null,
    customerId: r.customer_id, customerName: r.customer_name || '', customerEmail: r.customer_email || '',
  };
}
export const presentWishlist = (r) => ({
  id: r.id, title: r.title, occasion: r.occasion, kind: r.kind, pieceTitle: r.piece_title || '', goalCents: Number(r.goal_cents), status: r.status,
  ownerName: r.owner_name || '', ownerEmail: r.owner_email || '', raisedCents: Number(r.raised_cents ?? 0), confirmedCount: Number(r.confirmed_n ?? 0), pendingCount: Number(r.pending_n ?? 0),
  reached: Number(r.goal_cents) > 0 && Number(r.raised_cents ?? 0) >= Number(r.goal_cents), createdAt: r.created_at, closedAt: r.closed_at ?? null,
});
export const presentWishContribution = (r) => ({
  id: r.id, amountCents: r.amount_cents, provider: r.provider, status: r.status, message: r.message || '', createdAt: r.created_at, confirmedAt: r.confirmed_at ?? null,
  contributorName: r.contributor_name || '', contributorEmail: r.contributor_email || '',
  method: r.method || '', reference: r.reference || '',
});
export const presentOffsite = (r) => ({ method: r.method, reference: r.reference || '', pointsPending: r.points_pending ?? null, createdBy: r.created_by, createdAt: r.created_at });
export const presentUse = (r) => ({ id: r.id, amountCents: r.amount_cents, appliedBy: r.applied_by, note: r.note || '', at: r.at });
