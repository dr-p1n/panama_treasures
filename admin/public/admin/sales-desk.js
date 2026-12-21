// Escritorio → "Ventas" (owner): the merchandise sold and the ROAS, for the last 4 weeks and for everything so far. `s` = summary.sales.
import { el } from './dom.js';
import { box } from './charts.js';
import { roasText, usd, usdOrDash } from './sales-report-format.js';

export function createSalesDesk(s, { openReport } = {}) {
  const col = (title, k) => el('div', { class: 'sd-col' },
    el('h3', {}, title),
    el('dl', { class: 'sd-list' },
      el('dt', {}, 'Mercancía vendida'), el('dd', {}, `${usd(k.merchUsd)} · ${k.pieces} ${k.pieces === 1 ? 'pieza' : 'piezas'}`),
      el('dt', {}, 'Total vendido (con lingotes)'), el('dd', {}, usd(k.totalUsd)),
      el('dt', {}, 'Gasto en anuncios'), el('dd', {}, usdOrDash(k.adUsd)),
      el('dt', {}, 'ROAS'), el('dd', {}, roasText(k.roas))));
  return box('Ventas', openReport ? el('button', { type: 'button', class: 'btn', onclick: openReport }, 'Abrir reporte de ventas') : null,
    el('div', { class: 'sd' }, col('Últimas 4 semanas', s.last4), col('Todo el tiempo', s.all)),
    el('p', { class: 'muted small' }, 'ROAS = total vendido ÷ gasto en anuncios. «—» = todavía no se anotó gasto en las campañas. Los montos son el precio de cada venta; si aún no está confirmado cuenta con su precio de lista.'));
}
