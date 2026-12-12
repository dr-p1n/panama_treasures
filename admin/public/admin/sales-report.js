// Inventario → Ventas (owner): what was sold week by week at the amount really charged, the ad spend the owner types by hand (one column per
// platform) and the three ratios: cost per sale, cost per new client and ROAS. Spanish, "usted".
import { api, el, toast } from './dom.js';
import { REPORT_PERIODS, SALES_TEXT as T, adSpendBody, countUsd, roasText, usd, usdOrDash, weekLabel } from './sales-report-format.js';

export function renderSalesReport(body) {
  const box = el('div', {}, el('p', { class: 'muted' }, 'Cargando…'));
  body.replaceChildren(box);
  let weeks = 12;
  let extra = []; // platforms the owner added on this screen and has not typed an amount for yet

  const num = (v, cls) => el('td', { class: cls || 'num' }, v);

  function draw(d) {
    const platforms = [...new Set([...d.platforms, ...extra])].sort((a, b) => a.localeCompare(b, 'es'));
    const chips = el('div', { class: 'chips', role: 'group', 'aria-label': 'Periodo' }, ...REPORT_PERIODS.map(([n, label]) =>
      el('button', { type: 'button', class: 'chip', 'aria-pressed': String(n === d.period), onclick: () => { weeks = n; load(); } }, label)));

    const adCell = (t, p) => {
      const input = el('input', { type: 'number', min: '0', inputmode: 'numeric', class: 'rep-input', value: t.ad[p] != null ? String(t.ad[p]) : '', placeholder: '—', 'aria-label': `Gasto en ${p}, semana ${weekLabel(t.weekStart)} (USD)` });
      input.addEventListener('change', async () => {
        try {
          await api('/admin/api/sales-report/ad-spend', { method: 'PUT', body: adSpendBody(t.weekStart, p, input.value) });
          toast('Gasto guardado.');
          load();
        } catch (e) { toast(e.data?.fields?.amountUsd ? T.adError : e.message, { tone: 'error' }); }
      });
      return el('td', { class: 'num' }, input);
    };
    const row = (t, label, total) => el('tr', total ? { class: 'rep-total' } : {},
      el('th', { scope: 'row' }, label),
      num(countUsd(t.watches)), num(countUsd(t.jewelry)), num(countUsd(t.lingotes)), num(usdOrDash(t.totalUsd)),
      ...platforms.map((p) => (total ? num(usdOrDash(t.ad[p])) : adCell(t, p))),
      num(usdOrDash(t.adUsd)), num(t.costPerSale == null ? '—' : usd(t.costPerSale)), num(t.newBuyers || '—'), num(t.costPerNewBuyer == null ? '—' : usd(t.costPerNewBuyer)), num(roasText(t.roas)), num(t.noBuyer || '—'));
    const head = ['Semana', 'Relojes', 'Joyería y gemas', 'Lingotes comprados', 'Total vendido', ...platforms.map((p) => `Anuncios: ${p}`), 'Gasto en anuncios', 'Costo por venta', 'Clientes nuevos', 'Costo por cliente nuevo', 'ROAS', 'Sin comprador'];
    const table = el('table', { class: 'rep-table' },
      el('caption', { class: 'muted small' }, 'Una fila por semana, de lunes a domingo (hora de Panamá). La más reciente arriba. Las casillas de anuncios se editan: escriba el gasto de esa semana.'),
      el('thead', {}, el('tr', {}, ...head.map((h, i) => el('th', { scope: 'col', class: i ? 'num' : '' }, h)))),
      el('tbody', {}, row(d.totals, `Total de ${d.period} semanas`, true), ...d.weeks.map((t, i) => row(t, i === 0 ? `${weekLabel(t.weekStart)} (esta)` : weekLabel(t.weekStart), false))));

    const platformInput = el('input', { type: 'text', maxlength: '40', autocomplete: 'off', placeholder: 'Ej.: Meta, Google, TikTok', 'aria-label': 'Nombre de la plataforma nueva' });
    const addBtn = el('button', { type: 'button', class: 'btn', onclick: () => {
      const name = platformInput.value.replace(/\s+/g, ' ').trim();
      if (name.length < 2) { toast(T.platformError, { tone: 'error' }); platformInput.focus(); return; }
      if (!platforms.some((p) => p.toLowerCase() === name.toLowerCase())) extra = [...extra, name];
      draw(d);
    } }, 'Agregar plataforma');

    const notes = [
      d.totals.estimated ? `${d.totals.estimated} ${d.totals.estimated === 1 ? 'pieza vendida no tiene' : 'piezas vendidas no tienen'} monto cobrado anotado: aquí cuentan con su precio de lista. Anótelo en Inventario con «Registrar o cambiar la venta».` : null,
      d.totals.noBuyer ? '«Sin comprador»: ventas sin comprador anotado. No cuentan como clientes nuevos.' : null,
    ].filter(Boolean);
    box.replaceChildren(el('section', { class: 'card' }, el('h2', {}, 'Ventas semana por semana'), chips,
      el('div', { class: 'rep-scroll', tabindex: '0', role: 'region', 'aria-label': 'Tabla de ventas (se desliza de lado)' }, table),
      el('div', { class: 'row' }, el('label', { class: 'field' }, el('span', {}, 'Plataforma de anuncios nueva'), platformInput), addBtn),
      ...notes.map((n) => el('p', { class: 'notice warn' }, n)),
      el('p', { class: 'muted small' }, 'Total vendido = relojes + joyería y gemas (al monto cobrado) + lingotes comprados. Costo por venta = gasto en anuncios ÷ piezas vendidas. Costo por cliente nuevo = gasto ÷ compradores cuya primera compra cae esa semana. ROAS = total vendido ÷ gasto en anuncios. «—» = todavía no hay dato.'),
      el('p', { class: 'muted small' }, 'Lingotes comprados salen en «—» hasta que entren los pagos.')));
  }

  async function load() {
    try {
      const d = await api(`/admin/api/sales-report?weeks=${weeks}`);
      if (!d.ready) { box.replaceChildren(el('p', { class: 'notice warn' }, T.notReady)); return; }
      draw(d);
    } catch (e) { box.replaceChildren(el('p', { class: 'notice error' }, e.message)); }
  }
  load();
}
