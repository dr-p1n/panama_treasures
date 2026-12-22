// Ventas → reporte, pure: the weekly table (Monday to Sunday, Panama time) of what was sold and what was spent on ads, and the three ratios the
// owner asked for. No I/O (the queries are in sales-db.js); tests in admin/test/sales-reports.test.mjs. The sales are item_sales (the price really
// charged, once confirmed) and the spend is campaign_spend, the same numbers as Campañas → Resultados, so the two screens never disagree.
//   total vendido   = mercancía (relojes + joyería y gemas + coleccionables, al precio cobrado) + lingotes comprados
//   costo por venta = gasto en anuncios ÷ piezas vendidas       costo por cliente nuevo = gasto ÷ compradores cuya primera compra cae en la semana
//   ROAS            = total vendido ÷ gasto en anuncios
// A ratio with no spend (or nothing to divide by) is null: the screen shows "—", never a made-up 0.
import { weekList } from './loyalty-reports.js';
import { CHANNELS } from './campaign-sales.js';

/** The period choices (weeks); the first is the default. */
export const SALES_WEEKS = [12, 4, 26];
export const parseSalesWeeks = (raw) => (SALES_WEEKS.includes(Number(raw)) ? Number(raw) : SALES_WEEKS[0]);

const num = (v) => Number(v) || 0;
const money = (v) => Math.round(v * 100) / 100;
export const ratio = (a, b) => (b > 0 ? money(a / b) : null);

/**
 * rows: { sold: [{w, sold_kind, usd, n, estimated, noBuyer}], lingotes: [{w, cents, n}], newBuyers: [{w, n}], ad: [{w, channel, usd}] }
 *   sold: pieces marked Sold that week; `usd` is the price recorded (the list price until someone confirms it; `estimated` counts the sales whose
 *   price is not confirmed or is from before the record existed).
 *   ad: spend per week and channel ('meta', 'google'… as in campaign_spend), in dollars.
 */
export function buildSalesReport(now, weeks, rows) {
  const list = weekList(now, weeks);
  const blank = () => ({ watches: { n: 0, usd: 0 }, jewelry: { n: 0, usd: 0 }, collectibles: { n: 0, usd: 0 }, lingotes: { n: 0, usd: 0 }, estimated: 0, noBuyer: 0, newBuyers: 0, ad: {} });
  const by = new Map(list.map((w) => [w, { weekStart: w, ...blank() }]));
  for (const r of rows.sold || []) {
    const t = by.get(r.w); if (!t) continue;
    const k = r.sold_kind === 'watch' ? t.watches : r.sold_kind === 'collectible' ? t.collectibles : t.jewelry; // jewelry and gems together
    k.n += num(r.n); k.usd += num(r.usd); t.estimated += num(r.estimated); t.noBuyer += num(r.noBuyer);
  }
  for (const r of rows.lingotes || []) { const t = by.get(r.w); if (t) { t.lingotes.n += num(r.n); t.lingotes.usd += num(r.cents) / 100; } }
  for (const r of rows.newBuyers || []) { const t = by.get(r.w); if (t) t.newBuyers += num(r.n); }
  const channels = new Set();
  for (const r of rows.ad || []) { const t = by.get(r.w); if (t) { t.ad[r.channel] = money((t.ad[r.channel] || 0) + num(r.usd)); channels.add(r.channel); } }
  const finish = (t) => {
    const pieces = t.watches.n + t.jewelry.n + t.collectibles.n;
    const merch = t.watches.usd + t.jewelry.usd + t.collectibles.usd;
    const adUsd = money(Object.values(t.ad).reduce((a, v) => a + v, 0));
    const totalUsd = money(merch + t.lingotes.usd);
    return { ...t, pieces, merchUsd: money(merch), totalUsd, adUsd, hasAd: Object.keys(t.ad).length > 0, costPerSale: adUsd > 0 ? ratio(adUsd, pieces) : null, costPerNewBuyer: adUsd > 0 ? ratio(adUsd, t.newBuyers) : null, roas: ratio(totalUsd, adUsd) }; // no spend = no cost per sale (not $0)
  };
  const weeksOut = list.map((w) => finish(by.get(w)));
  const sumKind = (k) => ({ n: weeksOut.reduce((a, t) => a + t[k].n, 0), usd: money(weeksOut.reduce((a, t) => a + t[k].usd, 0)) });
  const ad = {};
  for (const c of channels) ad[c] = money(weeksOut.reduce((a, t) => a + (t.ad[c] || 0), 0));
  const total = finish({
    weekStart: 'total', watches: sumKind('watches'), jewelry: sumKind('jewelry'), collectibles: sumKind('collectibles'), lingotes: sumKind('lingotes'),
    estimated: weeksOut.reduce((a, t) => a + t.estimated, 0), noBuyer: weeksOut.reduce((a, t) => a + t.noBuyer, 0), newBuyers: weeksOut.reduce((a, t) => a + t.newBuyers, 0), ad,
  });
  const order = (c) => (CHANNELS.includes(c) ? CHANNELS.indexOf(c) : CHANNELS.length);
  return { weeks: weeksOut, totals: total, channels: [...channels].sort((a, b) => order(a) - order(b)) };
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
