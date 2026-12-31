// Escritorio → "Ventas" (owner): the merchandise sold and the ROAS, for the last 4 weeks and for everything so far. `s` = summary.sales.
import { el } from './dom.js';
import { box } from './charts.js';
import { roasText, usd, usdOrDash } from './sales-report-format.js';

export function createSalesDesk(s, { openReport } = {}) {
  const row = (label, value) => el('tr', {}, el('th', { scope: 'row' }, label), el('td', {}, value(s.last4)), el('td', {}, value(s.all)));
  return box('Ventas', openReport ? el('button', { type: 'button', class: 'bd-link', onclick: openReport }, 'Ver reporte →') : null,
    el('table', { class: 'ch-t sd-t' },
      el('thead', {}, el('tr', {}, el('td', {}), el('th', { scope: 'col' }, '4 semanas'), el('th', { scope: 'col' }, 'Todo'))),
      el('tbody', {},
        row('Mercancía vendida', (k) => usd(k.merchUsd)),
        row('Piezas', (k) => String(k.pieces)),
        row('Total con lingotes', (k) => usd(k.totalUsd)),
        row('Gasto en anuncios', (k) => usdOrDash(k.adUsd)),
        row('ROAS', (k) => roasText(k.roas)))),
    el('p', { class: 'muted small' }, 'ROAS = total vendido ÷ gasto en anuncios. «—» = sin gasto anotado.'));
}
