// Campaign measurement API: the sale recorded when a piece is marked Sold (and Dario's correction of it), spend lines per campaign,
// and the results (log, ROAS per campaign and per channel). Authentication, host, role and CSRF are decided in index.js before anything here
// runs; roles.js decides who sees money:
//   /admin/api/campaign-results and /admin/api/campaign-spend   owner only (spend, income and ROAS)
//   /admin/api/sales/<id>                                        every role that can mark a piece Sold (it is the piece they just sold)
import { getCampaignRow, listCampaignRows } from '../lib/admin-db.js';
import {
  campaignListsItem, createSpend, deleteSpend, getOpenSale, getSale, getSpendRow, listAllSpend, listLiveSales, listMoneyEvents, listSaleCandidates, listSpendRows,
  registrationCounts, updateSale, updateSpend, whatsappClickCounts,
} from '../lib/sales-db.js';
import { buildLog, campaignMetrics, channelBreakdown, parseSalePatch, parseSpend, planSale, saleChanges } from '../lib/campaign-sales.js';
import { phaseOf } from '../lib/campaigns.js';
import { fail, json, readJson } from './api.js';

const CAMPAIGN_ID_RE = /^cmp-\d{3,}$/;
const OTHER_SALES_SHOWN = 50;

// ── What the Sold routes (watches and jewelry) call ──

/** The sale to record for a piece that is becoming Sold now: which campaign it counts for and the expected price. */
export async function salePlanFor(env, { itemId, catalogPriceUsd, soldAt }) {
  return planSale({ catalogPriceUsd, candidates: await listSaleCandidates(env.DB, itemId), soldAt });
}

const titleOf = (row) => (row ? row.title_es || row.title_en || row.slug : null);

/** A sale as the screens need it, with the campaign names (the prompt after "Vendido"). */
export async function presentSale(env, sale) {
  if (!sale) return null;
  const titles = {};
  for (const id of new Set([sale.campaignId, sale.suggestedCampaignId].filter(Boolean))) titles[id] = titleOf(await getCampaignRow(env.DB, id));
  return {
    id: sale.id, itemId: sale.itemId, label: sale.label, soldAt: sale.soldAt, origin: sale.origin,
    suggestedCampaignId: sale.suggestedCampaignId, suggestedTitle: titles[sale.suggestedCampaignId] ?? null,
    campaignId: sale.campaignId, campaignTitle: titles[sale.campaignId] ?? null,
    channel: sale.channel, listPriceUsd: sale.listPriceUsd, priceUsd: sale.priceUsd,
    confirmed: sale.confirmedAt != null, confirmedAt: sale.confirmedAt, voided: sale.voidedAt != null, updatedAt: sale.updatedAt,
  };
}

/** The open sale of a piece, presented; null when there is none. */
export const saleOf = async (env, itemId) => presentSale(env, await getOpenSale(env.DB, itemId));

// ── Dario's correction of a sale ──

async function patchSale(request, env, id, user) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  const p = parseSalePatch(parsed.body);
  if (p.err) return fail(p.err.status, p.err.code, { fields: p.err.fields });
  const sale = await getSale(env.DB, id);
  if (!sale) return fail(404, 'not_found');
  if (sale.voidedAt != null) return fail(409, 'sale_voided');
  // Once confirmed, the figures are the owner's to change: whoever marked the piece Sold fixes it at that moment, not afterwards.
  if (user.role !== 'owner' && sale.confirmedAt != null) return fail(403, 'sale_locked');
  if (p.expectedUpdatedAt != null && p.expectedUpdatedAt !== sale.updatedAt) return fail(409, 'conflict', { sale: await presentSale(env, sale) });
  if (p.d.campaignId) {
    if (!(await getCampaignRow(env.DB, p.d.campaignId))) return fail(400, 'invalid', { fields: { campaignId: 'unknown_campaign' } });
    if (!(await campaignListsItem(env.DB, p.d.campaignId, sale.itemId))) return fail(400, 'invalid', { fields: { campaignId: 'not_listed' } });
  }
  const changes = saleChanges(sale, p.d);
  const confirms = p.d.confirmed === true && sale.confirmedAt == null;
  if (!changes.length && !confirms) return json({ sale: await presentSale(env, sale), changed: [] });
  const now = Math.max(Date.now(), sale.updatedAt + 1);
  if (!(await updateSale(env.DB, { sale, changes, confirm: p.d.confirmed === true, now, actor: user.email }))) {
    const fresh = await getSale(env.DB, id);
    return fail(409, 'conflict', { sale: await presentSale(env, fresh) });
  }
  return json({ sale: await presentSale(env, await getSale(env.DB, id)), changed: [...changes.map((c) => c.field), ...(confirms ? ['confirmed'] : [])] });
}

// ── Spend lines ──

const presentSpend = (x) => ({ id: x.id, campaignId: x.campaignId, spentOn: x.spentOn, channel: x.channel, amountUsd: x.amountUsd, note: x.note, createdBy: x.createdBy, updatedBy: x.updatedBy, updatedAt: x.updatedAt });

async function postSpend(request, env, user) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  const p = parseSpend(parsed.body, { creating: true });
  if (p.err) return fail(p.err.status, p.err.code, { fields: p.err.fields });
  if (!(await getCampaignRow(env.DB, p.d.campaignId))) return fail(400, 'invalid', { fields: { campaignId: 'unknown_campaign' } });
  const id = await createSpend(env.DB, { d: p.d, now: Date.now(), actor: user.email });
  return json({ spend: presentSpend(await getSpendRow(env.DB, id)) }, 201);
}

async function patchSpend(request, env, id, user) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  const p = parseSpend(parsed.body);
  if (p.err) return fail(p.err.status, p.err.code, { fields: p.err.fields });
  const before = await getSpendRow(env.DB, id);
  if (!before) return fail(404, 'not_found');
  if (p.expectedUpdatedAt != null && p.expectedUpdatedAt !== before.updatedAt) return fail(409, 'conflict', { spend: presentSpend(before) });
  const next = { spentOn: p.d.spentOn ?? before.spentOn, channel: p.d.channel ?? before.channel, amountCents: p.d.amountCents ?? before.amountCents, note: p.d.note ?? before.note };
  const same = next.spentOn === before.spentOn && next.channel === before.channel && next.amountCents === before.amountCents && next.note === before.note;
  if (same) return json({ spend: presentSpend(before), changed: false });
  const now = Math.max(Date.now(), before.updatedAt + 1);
  if (!(await updateSpend(env.DB, { before, next, now, actor: user.email }))) return fail(409, 'conflict', { spend: presentSpend(await getSpendRow(env.DB, id)) });
  return json({ spend: presentSpend(await getSpendRow(env.DB, id)), changed: true });
}

async function removeSpend(request, env, id, user) {
  const before = await getSpendRow(env.DB, id);
  if (!before) return fail(404, 'not_found');
  if (!(await deleteSpend(env.DB, { before, now: Math.max(Date.now(), before.updatedAt + 1), actor: user.email }))) return fail(409, 'conflict', { spend: presentSpend(await getSpendRow(env.DB, id)) });
  return json({ deleted: id });
}

// ── Results ──

const campaignHead = (r) => {
  const c = { status: r.status, startsAt: r.starts_at ?? null, endsAt: r.ends_at ?? null };
  return { id: r.id, slug: r.slug, status: r.status, phase: phaseOf(c), titleEs: r.title_es, titleEn: r.title_en, startsAt: c.startsAt, endsAt: c.endsAt, pieces: r.piece_count };
};

/** The log: every campaign, whatever its status, with its numbers. Nothing here depends on a campaign still being listed on the site. */
async function getResults(env) {
  const [rows, sales, spend, registrations, clicks] = await Promise.all([listCampaignRows(env.DB), listLiveSales(env.DB), listAllSpend(env.DB), registrationCounts(env.DB), whatsappClickCounts(env.DB)]);
  const campaigns = rows.map((r) => ({ id: r.id, startsAt: r.starts_at ?? null, endsAt: r.ends_at ?? null }));
  const log = buildLog(campaigns, { sales, spend, registrations, clicks });
  const metrics = Object.fromEntries(log.rows.map((m) => [m.id, m]));
  return json({
    campaigns: rows.map((r) => ({ ...campaignHead(r), ...metrics[r.id] })),
    totals: log.totals,
    now: Date.now(),
  });
}

const presentLine = (s) => ({
  id: s.id, itemId: s.itemId, label: s.label, soldAt: s.soldAt, campaignId: s.campaignId, channel: s.channel,
  listPriceUsd: s.listPriceUsd, priceUsd: s.priceUsd, origin: s.origin, confirmed: s.confirmedAt != null, updatedAt: s.updatedAt,
});

async function getResult(env, id) {
  const row = await getCampaignRow(env.DB, id);
  if (!row) return fail(404, 'not_found');
  const [sales, spendLines, registrations, clicks, events] = await Promise.all([
    listLiveSales(env.DB), listSpendRows(env.DB, id), registrationCounts(env.DB), whatsappClickCounts(env.DB), listMoneyEvents(env.DB, id),
  ]);
  const c = { id, startsAt: row.starts_at ?? null, endsAt: row.ends_at ?? null };
  const spend = spendLines.map((x) => ({ campaignId: x.campaignId, channel: x.channel, amountCents: x.amountCents }));
  const metrics = campaignMetrics(c, { sales, spend, registrations: registrations[id] ?? 0, clicks: clicks[id] ?? 0 });
  const windowed = c.startsAt != null && c.endsAt != null;
  const other = windowed ? sales.filter((s) => s.campaignId !== id && s.soldAt >= c.startsAt && s.soldAt < c.endsAt) : [];
  return json({
    campaign: campaignHead({ ...row, piece_count: undefined }),
    metrics,
    byChannel: channelBreakdown(id, { sales, spend }),
    sales: sales.filter((s) => s.campaignId === id).map(presentLine),
    otherSales: { total: other.length, shown: other.slice(0, OTHER_SALES_SHOWN).map(presentLine) },
    spend: spendLines.map(presentSpend),
    events: events.map((e) => ({ field: e.field, old: e.old_value && JSON.parse(e.old_value), new: e.new_value && JSON.parse(e.new_value), actor: e.actor, at: e.at })),
    now: Date.now(),
  });
}

/** Routes of campaign measurement. Returns a response, or null when `path` is not one of its routes. */
export async function handleSales(request, env, user, path) {
  const method = request.method;
  const GET = method === 'GET' || method === 'HEAD';
  if (path === '/admin/api/campaign-results') return GET ? getResults(env) : fail(405, 'method_not_allowed');
  const r = path.match(/^\/admin\/api\/campaign-results\/([^/]+)$/);
  if (r) {
    if (!CAMPAIGN_ID_RE.test(r[1])) return fail(404, 'not_found');
    return GET ? getResult(env, r[1]) : fail(405, 'method_not_allowed');
  }
  if (path === '/admin/api/campaign-spend') return method === 'POST' ? postSpend(request, env, user) : fail(405, 'method_not_allowed');
  const sp = path.match(/^\/admin\/api\/campaign-spend\/(\d{1,12})$/);
  if (sp) {
    if (method === 'PATCH') return patchSpend(request, env, Number(sp[1]), user);
    if (method === 'DELETE') return removeSpend(request, env, Number(sp[1]), user);
    return fail(405, 'method_not_allowed');
  }
  const sa = path.match(/^\/admin\/api\/sales\/(\d{1,12})$/);
  if (sa) return method === 'PATCH' ? patchSale(request, env, Number(sa[1]), user) : fail(405, 'method_not_allowed');
  return null;
}
