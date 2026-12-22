// Inventario → Ventas (owner): what was sold week by week at the price recorded for each sale, the ad spend per channel (the lines of
// Campañas → Resultados) and the three ratios: cost per sale, cost per new client and ROAS. Read only. Spanish, "usted".
import { api, columnsToggle, el } from './dom.js';
import { CHANNEL_LABEL } from './campaign-log-format.js';
import { REPORT_PERIODS, SALES_TEXT as T, countUsd, roasText, usd, usdOrDash, weekLabel } from './sales-report-format.js';

export function renderSalesReport(body) {
  const box = el('div', {}, el('p', { class: 'muted' }, 'Cargando…'));
  body.replaceChildren(box);
  let weeks = 12;
  let allColumns = false;

  function draw(d) {
    const chips = el('div', { class: 'chips', role: 'group', 'aria-label': 'Periodo' }, ...REPORT_PERIODS.map(([n, label]) =>
      el('button', { type: 'button', class: 'chip', 'aria-pressed': String(n === d.period), onclick: () => { weeks = n; load(); } }, label)));
    // [heading, what it reads, how it shows]: '' always, 'c-wide' not on a phone, 'c-x' only with all the columns
    const cols = [
      ['Relojes', (t) => countUsd(t.watches), 'c-wide'], ['Joyería y gemas', (t) => countUsd(t.jewelry), 'c-wide'], ['Coleccionables', (t) => countUsd(t.collectibles), 'c-wide'],
      ['Lingotes comprados', (t) => countUsd(t.lingotes), 'c-x'], ['Total vendido', (t) => usdOrDash(t.totalUsd), ''],
      ...d.channels.map((c) => [`Anuncios: ${CHANNEL_LABEL[c] || c}`, (t) => usdOrDash(t.ad[c]), 'c-x']),
      ['Gasto en anuncios', (t) => usdOrDash(t.adUsd), ''], ['Costo por venta', (t) => (t.costPerSale == null ? '—' : usd(t.costPerSale)), 'c-x'],
      ['Clientes nuevos', (t) => t.newBuyers || '—', 'c-x'], ['Costo por cliente nuevo', (t) => (t.costPerNewBuyer == null ? '—' : usd(t.costPerNewBuyer)), 'c-x'],
      ['ROAS', (t) => roasText(t.roas), ''], ['Sin comprador', (t) => t.noBuyer || '—', 'c-x'],
    ];
    const row = (t, label, total) => el('tr', total ? { class: 'rep-total' } : {},
      el('th', { scope: 'row' }, label), ...cols.map(([, read, cls]) => el('td', { class: `num ${cls}` }, read(t))));
    const table = el('table', { class: 'rep-table' },
      el('caption', { class: 'muted small' }, T.caption),
      el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, 'Semana'), ...cols.map(([h, , cls]) => el('th', { scope: 'col', class: `num ${cls}` }, h)))),
      el('tbody', {}, row(d.totals, `Total de ${d.period} semanas`, true), ...d.weeks.map((t, i) => row(t, i === 0 ? `${weekLabel(t.weekStart)} (esta)` : weekLabel(t.weekStart), false))));
    const scroll = el('div', { class: 'rep-scroll', tabindex: '0', role: 'region', 'aria-label': 'Tabla de ventas (se desliza de lado)' }, table);
    const notes = [
      d.totals.estimated ? T.estimated(d.totals.estimated) : null,
      d.totals.noBuyer ? T.noBuyer : null,
      d.totals.hasAd ? null : T.noSpend,
    ].filter(Boolean);
    box.replaceChildren(el('section', { class: 'card' }, el('h2', {}, 'Ventas semana por semana'), chips,
      scroll, columnsToggle(scroll, allColumns, (on) => { allColumns = on; }),
      ...notes.map((n) => el('p', { class: 'notice warn' }, n)),
      el('p', { class: 'muted small' }, T.formulas),
      el('p', { class: 'muted small' }, T.lingotes)));
  }

  async function load() {
    try { draw(await api(`/admin/api/sales-report?weeks=${weeks}`)); } catch (e) { box.replaceChildren(el('p', { class: 'notice error' }, e.message)); }
  }
  load();
}
