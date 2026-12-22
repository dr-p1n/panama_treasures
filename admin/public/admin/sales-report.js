// Inventario → Ventas (owner): what was sold week by week at the price recorded for each sale, the ad spend per channel (the lines of
// Campañas → Resultados) and the three ratios: cost per sale, cost per new client and ROAS. Read only. Spanish, "usted".
import { api, el } from './dom.js';
import { CHANNEL_LABEL } from './campaign-log-format.js';
import { REPORT_PERIODS, SALES_TEXT as T, countUsd, roasText, usd, usdOrDash, weekLabel } from './sales-report-format.js';

export function renderSalesReport(body) {
  const box = el('div', {}, el('p', { class: 'muted' }, 'Cargando…'));
  body.replaceChildren(box);
  let weeks = 12;

  const num = (v) => el('td', { class: 'num' }, v);

  function draw(d) {
    const chips = el('div', { class: 'chips', role: 'group', 'aria-label': 'Periodo' }, ...REPORT_PERIODS.map(([n, label]) =>
      el('button', { type: 'button', class: 'chip', 'aria-pressed': String(n === d.period), onclick: () => { weeks = n; load(); } }, label)));
    const row = (t, label, total) => el('tr', total ? { class: 'rep-total' } : {},
      el('th', { scope: 'row' }, label),
      num(countUsd(t.watches)), num(countUsd(t.jewelry)), num(countUsd(t.collectibles)), num(countUsd(t.lingotes)), num(usdOrDash(t.totalUsd)),
      ...d.channels.map((c) => num(usdOrDash(t.ad[c]))),
      num(usdOrDash(t.adUsd)), num(t.costPerSale == null ? '—' : usd(t.costPerSale)), num(t.newBuyers || '—'), num(t.costPerNewBuyer == null ? '—' : usd(t.costPerNewBuyer)), num(roasText(t.roas)), num(t.noBuyer || '—'));
    const head = ['Semana', 'Relojes', 'Joyería y gemas', 'Coleccionables', 'Lingotes comprados', 'Total vendido', ...d.channels.map((c) => `Anuncios: ${CHANNEL_LABEL[c] || c}`), 'Gasto en anuncios', 'Costo por venta', 'Clientes nuevos', 'Costo por cliente nuevo', 'ROAS', 'Sin comprador'];
    const table = el('table', { class: 'rep-table' },
      el('caption', { class: 'muted small' }, T.caption),
      el('thead', {}, el('tr', {}, ...head.map((h, i) => el('th', { scope: 'col', class: i ? 'num' : '' }, h)))),
      el('tbody', {}, row(d.totals, `Total de ${d.period} semanas`, true), ...d.weeks.map((t, i) => row(t, i === 0 ? `${weekLabel(t.weekStart)} (esta)` : weekLabel(t.weekStart), false))));
    const notes = [
      d.totals.estimated ? T.estimated(d.totals.estimated) : null,
      d.totals.noBuyer ? T.noBuyer : null,
      d.totals.hasAd ? null : T.noSpend,
    ].filter(Boolean);
    box.replaceChildren(el('section', { class: 'card' }, el('h2', {}, 'Ventas semana por semana'), chips,
      el('div', { class: 'rep-scroll', tabindex: '0', role: 'region', 'aria-label': 'Tabla de ventas (se desliza de lado)' }, table),
      ...notes.map((n) => el('p', { class: 'notice warn' }, n)),
      el('p', { class: 'muted small' }, T.formulas),
      el('p', { class: 'muted small' }, T.lingotes)));
  }

  async function load() {
    try { draw(await api(`/admin/api/sales-report?weeks=${weeks}`)); } catch (e) { box.replaceChildren(el('p', { class: 'notice error' }, e.message)); }
  }
  load();
}
