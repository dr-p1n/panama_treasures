// Ventas → reporte, pure: the weekly table (Monday to Sunday, Panama time) of what was sold and what was spent on ads, and the three ratios
// the owner asked for. No I/O (the queries are in sales-db.js); tests in admin/test/sales-reports.test.mjs.
//   total vendido  = mercancía (relojes + joyería y gemas, al monto realmente cobrado) + lingotes comprados
//   costo por venta = gasto en anuncios ÷ piezas vendidas            costo por cliente nuevo = gasto ÷ compradores cuya primera compra cae en la semana
//   ROAS            = total vendido ÷ gasto en anuncios
// A ratio with no spend (or nothing to divide by) is null: the screen shows "—", never a made-up 0.
import { weekList, weekStartMs, weekStartPanama } from './loyalty-reports.js';

/** The period choices (weeks); the first is the default. */
export const SALES_WEEKS = [12, 4, 26];
export const parseSalesWeeks = (raw) => (SALES_WEEKS.includes(Number(raw)) ? Number(raw) : SALES_WEEKS[0]);

const num = (v) => Number(v) || 0;
const money = (v) => Math.round(v * 100) / 100;
export const ratio = (a, b) => (b > 0 ? money(a / b) : null);

const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;
export const cleanPlatform = (v) => (typeof v === 'string' ? v.replace(CONTROL, '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim().slice(0, 40) : '');

/** PUT ad-spend body → { weekStart, platform, amountUsd | null } or { err }. A null / '' amount clears that cell. weekStart must be a Monday. */
export function parseAdSpend(body) {
  const bad = (fields) => ({ err: { status: 400, code: 'invalid', fields } });
  if (!body || typeof body !== 'object' || Array.isArray(body)) return bad({ body: 'object' });
  const unknown = Object.keys(body).filter((k) => !['weekStart', 'platform', 'amountUsd'].includes(k));
  if (unknown.length) return bad(Object.fromEntries(unknown.map((k) => [k, 'unknown'])));
  const fields = {};
  const ws = body.weekStart;
  const okWeek = typeof ws === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(ws) && !Number.isNaN(Date.parse(`${ws}T00:00:00Z`)) && weekStartPanama(weekStartMs(ws)) === ws;
  if (!okWeek) fields.weekStart = 'invalid';
  const platform = cleanPlatform(body.platform);
  if (platform.length < 2) fields.platform = 'invalid';
  let amountUsd = null;
  const a = body.amountUsd;
  if (a !== null && a !== undefined && a !== '') {
    const n = typeof a === 'string' && /^\d{1,9}$/.test(a.trim()) ? Number(a.trim()) : a;
    if (Number.isInteger(n) && n >= 0 && n <= 100_000_000) amountUsd = n; else fields.amountUsd = 'invalid';
  }
  return Object.keys(fields).length ? bad(fields) : { weekStart: ws, platform, amountUsd };
}

/**
 * rows: { sold: [{w, kind, usd, n, estimated, noBuyer}], lingotes: [{w, cents, n}], newBuyers: [{w, n}], ad: [{w, platform, usd}] }
 *   sold: pieces marked Sold that week; `usd` is what was charged (the list price when the sale was skipped; `estimated` counts those).
 */
export function buildSalesReport(now, weeks, rows) {
  const list = weekList(now, weeks);
  const blank = () => ({ watches: { n: 0, usd: 0 }, jewelry: { n: 0, usd: 0 }, lingotes: { n: 0, usd: 0 }, estimated: 0, noBuyer: 0, newBuyers: 0, ad: {} });
  const by = new Map(list.map((w) => [w, { weekStart: w, ...blank() }]));
  for (const r of rows.sold || []) {
    const t = by.get(r.w); if (!t) continue;
    const k = r.kind === 'watch' ? t.watches : t.jewelry; // jewelry and gems together
    k.n += num(r.n); k.usd += num(r.usd); t.estimated += num(r.estimated); t.noBuyer += num(r.noBuyer);
  }
  for (const r of rows.lingotes || []) { const t = by.get(r.w); if (t) { t.lingotes.n += num(r.n); t.lingotes.usd += num(r.cents) / 100; } }
  for (const r of rows.newBuyers || []) { const t = by.get(r.w); if (t) t.newBuyers += num(r.n); }
  const platforms = new Set();
  for (const r of rows.ad || []) { const t = by.get(r.w); if (t) { t.ad[r.platform] = num(r.usd); platforms.add(r.platform); } }
  const finish = (t) => {
    const pieces = t.watches.n + t.jewelry.n;
    const merch = t.watches.usd + t.jewelry.usd;
    const adUsd = Object.values(t.ad).reduce((a, v) => a + v, 0);
    const totalUsd = money(merch + t.lingotes.usd);
    return { ...t, pieces, merchUsd: money(merch), totalUsd, adUsd, hasAd: Object.keys(t.ad).length > 0, costPerSale: ratio(adUsd, pieces), costPerNewBuyer: ratio(adUsd, t.newBuyers), roas: ratio(totalUsd, adUsd) };
  };
  const weeksOut = list.map((w) => finish(by.get(w)));
  const sumKind = (k) => ({ n: weeksOut.reduce((a, t) => a + t[k].n, 0), usd: money(weeksOut.reduce((a, t) => a + t[k].usd, 0)) });
  const ad = {};
  for (const p of platforms) ad[p] = weeksOut.reduce((a, t) => a + (t.ad[p] || 0), 0);
  const total = finish({
    weekStart: 'total', watches: sumKind('watches'), jewelry: sumKind('jewelry'), lingotes: sumKind('lingotes'),
    estimated: weeksOut.reduce((a, t) => a + t.estimated, 0), noBuyer: weeksOut.reduce((a, t) => a + t.noBuyer, 0), newBuyers: weeksOut.reduce((a, t) => a + t.newBuyers, 0), ad,
  });
  return { weeks: weeksOut, totals: total, platforms: [...platforms].sort((a, b) => a.localeCompare(b, 'es')) };
}

/** The Escritorio block (owner): the last 4 weeks and everything so far, from the same numbers. `all` = { merchUsd, pieces, lingotesUsd, adUsd }. */
export function deskSales(report4, all) {
  const t = report4.totals;
  const allTotal = money(num(all.merchUsd) + num(all.lingotesUsd));
  return {
    last4: { merchUsd: t.merchUsd, pieces: t.pieces, totalUsd: t.totalUsd, adUsd: t.adUsd, roas: t.roas, costPerSale: t.costPerSale },
    all: { merchUsd: money(num(all.merchUsd)), pieces: num(all.pieces), totalUsd: allTotal, adUsd: money(num(all.adUsd)), roas: ratio(allTotal, num(all.adUsd)) },
  };
}
