// Campaign measurement, pure (no SQL, no I/O): which campaign a sale counts for, the checks on a spend line or a sale correction,
// and the numbers of the log (sales, income, spend, ROAS per campaign and per channel). SQL lives in sales-db.js.
//
// Rules decided by the owner:
//   - A sale counts for a campaign automatically when the piece is marked Sold inside the campaign's window AND the campaign lists it;
//     Dario then confirms the price really charged and can untick the attribution.
//   - Income for ROAS is ONLY the attributed sales of pieces the campaign lists. "Other sales of the period" is shown apart, as context.
//   - ROAS = attributed income / total spend. With no spend there is no ROAS (null), never a division by zero.
// Money: sales are whole dollars (like items.price_usd); spend is whole CENTS, so $12.50 is exact. Nothing here is rounded until display.
import { cleanText, intIn, oneOf } from './validate.js';
import { parseBuyer } from './buyers.js';

/** Where a client came from / where money went. 'print' is "impresos". Keep in step with the CHECKs in migrations/0018. */
export const CHANNELS = ['meta', 'google', 'influencer', 'print', 'other'];
export const CAMPAIGN_ID_RE = /^cmp-\d{3,}$/;
const MAX_NOTE = 200;
const MAX_USD = 10_000_000;

// ── Attribution ──

/**
 * The campaign a sale made at `soldAt` counts for, among `candidates` = [{ id, status, startsAt, endsAt, priceUsd }] (the campaigns that list
 * the piece). Only a campaign that is published ('ready') with BOTH dates counts: without an end date it would claim sales forever.
 * The window is [startsAt, endsAt). If several overlap, the one that started last wins (the more specific offer), then the higher id.
 */
export function pickCampaign(candidates, soldAt) {
  const open = (candidates || []).filter((c) => c.status === 'ready' && c.startsAt != null && c.endsAt != null && soldAt >= c.startsAt && soldAt < c.endsAt);
  open.sort((a, b) => b.startsAt - a.startsAt || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));
  return open[0] ?? null;
}

/**
 * What to record when a piece becomes Sold: { suggestedCampaignId, campaignId, listPriceUsd, priceUsd }.
 * The expected price is the campaign's price for the piece, or the catalog price when the campaign set none (or there is no campaign).
 */
export function planSale({ catalogPriceUsd, candidates, soldAt }) {
  const c = pickCampaign(candidates, soldAt);
  const listPriceUsd = c && c.priceUsd != null ? c.priceUsd : catalogPriceUsd;
  return { suggestedCampaignId: c ? c.id : null, campaignId: c ? c.id : null, listPriceUsd, priceUsd: listPriceUsd };
}

// ── Money ──

/** A USD amount (number or text, "12.50" or "12,50") -> whole cents, or null if it is not a positive amount with at most two decimals. */
export function centsFromUsd(v) {
  if (typeof v === 'string') {
    const t = v.trim().replace(/^\$\s*/, '').replace(/,(?=\d{1,2}$)/, '.').replace(/,(?=\d{3})/g, '');
    if (!/^\d{1,9}(\.\d{1,2})?$/.test(t)) return null;
    v = Number(t);
  }
  if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0 || v > MAX_USD) return null;
  const cents = Math.round(v * 100);
  return Math.abs(cents - v * 100) < 1e-6 ? cents : null;
}
export const usdFromCents = (c) => c / 100;

/** ROAS = attributed income / spend, to two decimals. No spend, no ROAS: null (the screen says "sin gasto registrado"). */
export function roasOf(revenueUsd, spendCents) {
  if (!(spendCents > 0)) return null;
  return Math.round((revenueUsd * 10000) / spendCents) / 100;
}

// ── Validation ──

/** 'YYYY-MM-DD' that is a real calendar day. */
export function isPanamaDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d && y >= 2020 && y <= 2100;
}

const bad = (fields) => ({ err: { status: 400, code: 'invalid', fields } });

/**
 * A spend line. Creating needs campaignId, spentOn, channel and amountUsd; a patch needs at least one of the last four
 * (the campaign of a line never changes). Returns { d: { campaignId?, spentOn?, channel?, amountCents?, note? } } or { err }.
 */
export function parseSpend(body, { creating = false } = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return bad({ body: 'object' });
  const known = creating ? ['campaignId', 'spentOn', 'channel', 'amountUsd', 'note'] : ['spentOn', 'channel', 'amountUsd', 'note', 'expectedUpdatedAt'];
  const unknown = Object.keys(body).filter((k) => !known.includes(k));
  if (unknown.length) return bad(Object.fromEntries(unknown.map((k) => [k, 'unknown'])));
  const d = {};
  const f = {};
  if (creating) {
    if (typeof body.campaignId === 'string' && CAMPAIGN_ID_RE.test(body.campaignId)) d.campaignId = body.campaignId; else f.campaignId = 'invalid';
  }
  if (creating || 'spentOn' in body) { if (isPanamaDate(body.spentOn)) d.spentOn = body.spentOn; else f.spentOn = 'invalid'; }
  if (creating || 'channel' in body) { const v = oneOf(body.channel, CHANNELS); if (v) d.channel = v; else f.channel = 'invalid'; }
  if (creating || 'amountUsd' in body) { const v = centsFromUsd(body.amountUsd); if (v !== null) d.amountCents = v; else f.amountUsd = 'invalid'; }
  if ('note' in body) d.note = cleanText(body.note, MAX_NOTE).replace(/\s*\n\s*/g, ' ');
  else if (creating) d.note = '';
  if ('expectedUpdatedAt' in body && intIn(body.expectedUpdatedAt, 0, 1e15) === null) f.expectedUpdatedAt = 'invalid';
  if (Object.keys(f).length) return bad(f);
  if (!creating && !Object.keys(d).length) return bad({ body: 'empty' });
  return { d, expectedUpdatedAt: !creating && 'expectedUpdatedAt' in body ? intIn(body.expectedUpdatedAt, 0, 1e15) : null };
}

/**
 * Dario's correction of a sale: the price really charged, the campaign it counts for (null = it did not come from a campaign),
 * the channel the client came through (null = unknown), and `confirmed: true` once he has looked at it.
 * Returns { d } or { err }.
 */
export function parseSalePatch(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return bad({ body: 'object' });
  const known = ['priceUsd', 'campaignId', 'channel', 'buyer', 'confirmed', 'expectedUpdatedAt'];
  const unknown = Object.keys(body).filter((k) => !known.includes(k));
  if (unknown.length) return bad(Object.fromEntries(unknown.map((k) => [k, 'unknown'])));
  const d = {};
  const f = {};
  if ('priceUsd' in body) { const v = intIn(body.priceUsd, 0, MAX_USD); if (v !== null) d.priceUsd = v; else f.priceUsd = 'invalid'; }
  if ('campaignId' in body) {
    if (body.campaignId === null) d.campaignId = null;
    else if (typeof body.campaignId === 'string' && CAMPAIGN_ID_RE.test(body.campaignId)) d.campaignId = body.campaignId;
    else f.campaignId = 'invalid';
  }
  if ('channel' in body) {
    if (body.channel === null || body.channel === '') d.channel = null;
    else { const v = oneOf(body.channel, CHANNELS); if (v) d.channel = v; else f.channel = 'invalid'; }
  }
  if ('buyer' in body) { const b = parseBuyer(body.buyer); if ('fields' in b) Object.assign(f, b.fields); else d.buyer = b.buyer; } // who bought it: personal data, owner and sales only (sales-api.js)
  if ('confirmed' in body) { if (body.confirmed === true) d.confirmed = true; else f.confirmed = 'invalid'; }
  if ('expectedUpdatedAt' in body && intIn(body.expectedUpdatedAt, 0, 1e15) === null) f.expectedUpdatedAt = 'invalid';
  if (Object.keys(f).length) return bad(f);
  if (!Object.keys(d).length) return bad({ body: 'empty' });
  return { d, expectedUpdatedAt: 'expectedUpdatedAt' in body ? intIn(body.expectedUpdatedAt, 0, 1e15) : null };
}

/** The fields of a sale that differ from `d` (a validated patch), as [{ field, old, new }]; `confirmed` is handled by the caller. */
export function saleChanges(sale, d) {
  const out = [];
  for (const k of ['priceUsd', 'campaignId', 'channel']) {
    if (k in d && (sale[k] ?? null) !== d[k]) out.push({ field: k, old: sale[k] ?? null, new: d[k] });
  }
  return out;
}

// ── The numbers ──

const live = (s) => s.voidedAt == null;

/** Totals of a list of sales: { n, revenueUsd, pending } (pending = still waiting for someone to confirm the price). */
export function totalSales(sales) {
  const l = sales.filter(live);
  return { n: l.length, revenueUsd: l.reduce((t, s) => t + s.priceUsd, 0), pending: l.filter((s) => s.confirmedAt == null).length };
}

/**
 * The measures of one campaign. `data` = { sales, spend, registrations, clicks }: every sale and spend line of the shop (or at least of the
 * period), the count of form sign-ups and the count of WhatsApp clicks from this campaign's page.
 *   sales / revenueUsd  attributed sales of pieces the campaign lists (the ROAS income)
 *   other               sales in the window that do NOT count for this campaign (context only); null when the window is open-ended
 *   roas                null when no spend was recorded (`roasState: 'no_spend'`)
 */
export function campaignMetrics(c, data) {
  const mine = data.sales.filter((s) => live(s) && s.campaignId === c.id);
  const spendCents = data.spend.filter((x) => x.campaignId === c.id).reduce((t, x) => t + x.amountCents, 0);
  const t = totalSales(mine);
  const windowed = c.startsAt != null && c.endsAt != null;
  const other = windowed
    ? totalSales(data.sales.filter((s) => live(s) && s.campaignId !== c.id && s.soldAt >= c.startsAt && s.soldAt < c.endsAt))
    : null;
  const roas = roasOf(t.revenueUsd, spendCents);
  return {
    sales: t.n, revenueUsd: t.revenueUsd, pending: t.pending,
    spendCents, spendUsd: usdFromCents(spendCents),
    roas, roasState: roas === null ? 'no_spend' : 'ok',
    other: other ? { sales: other.n, revenueUsd: other.revenueUsd } : null,
    registrations: data.registrations ?? 0, clicks: data.clicks ?? 0,
  };
}

/**
 * ROAS by channel for one campaign: a row per channel that has spend or attributed sales, plus 'unknown' for sales whose channel
 * nobody recorded (their income cannot be assigned to a channel, so that row never has a ROAS), and a total row.
 */
export function channelBreakdown(campaignId, { sales, spend }) {
  const rows = new Map();
  const row = (ch) => { if (!rows.has(ch)) rows.set(ch, { channel: ch, spendCents: 0, sales: 0, revenueUsd: 0 }); return rows.get(ch); };
  for (const x of spend) if (x.campaignId === campaignId) row(x.channel).spendCents += x.amountCents;
  for (const s of sales) if (live(s) && s.campaignId === campaignId) { const r = row(s.channel || 'unknown'); r.sales += 1; r.revenueUsd += s.priceUsd; }
  const order = [...CHANNELS, 'unknown'];
  const list = [...rows.values()].sort((a, b) => order.indexOf(a.channel) - order.indexOf(b.channel)).map((r) => {
    const roas = r.channel === 'unknown' ? null : roasOf(r.revenueUsd, r.spendCents);
    return { ...r, spendUsd: usdFromCents(r.spendCents), roas, roasState: r.channel === 'unknown' ? 'no_channel' : roas === null ? 'no_spend' : 'ok' };
  });
  return list;
}

/** The log: every campaign (any status, newest first as given) with its measures, and the grand totals. */
export function buildLog(campaigns, { sales, spend, registrations = {}, clicks = {} }) {
  const rows = campaigns.map((c) => ({ id: c.id, ...campaignMetrics(c, { sales, spend, registrations: registrations[c.id] ?? 0, clicks: clicks[c.id] ?? 0 }) }));
  const spendCents = rows.reduce((t, r) => t + r.spendCents, 0);
  const revenueUsd = rows.reduce((t, r) => t + r.revenueUsd, 0);
  const roas = roasOf(revenueUsd, spendCents);
  const totals = {
    sales: rows.reduce((t, r) => t + r.sales, 0), revenueUsd, spendCents, spendUsd: usdFromCents(spendCents),
    roas, roasState: roas === null ? 'no_spend' : 'ok',
    pending: rows.reduce((t, r) => t + r.pending, 0),
    registrations: rows.reduce((t, r) => t + r.registrations, 0), clicks: rows.reduce((t, r) => t + r.clicks, 0),
  };
  return { rows, totals };
}
