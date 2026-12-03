// The Escritorio graphs and tables, drawn by hand as SVG and HTML: no library, no `style=""` (the CSP allows none), colours from classes in admin.css.
// Stepped greys, and a pattern as well as lightness (solid / hatched / dark with an outline) so no meaning rests on shade alone.
// Every graph has its sentence in words and its numbers in a real table next to it; an empty graph says so instead of drawing nothing.
// The bars use percentages and no viewBox, so the hatch keeps its angle at every width. Texts are Spanish DRAFTS until approved.
import { el } from './dom.js';
import { axisTicks, brandRows, brandSummary, columnHeights, labelDays, monthName, salesDays, salesFigures, salesSummary, segments, shortDay } from './charts-format.js';

const NS = 'http://www.w3.org/2000/svg';
let uid = 0;

/** createElementNS with attributes: the only way these charts are built. */
function svg(tag, attrs = {}, ...kids) {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null && v !== false) node.setAttribute(k, String(v));
  for (const kid of kids.flat()) if (kid) node.append(kid);
  return node;
}

/** The diagonal-lines fill used for "reservada" and for today. Returns { defs, ref } for `fill`. */
function hatch() {
  const id = `ch-hatch-${++uid}`;
  const defs = svg('defs', {}, svg('pattern', { id, width: 6, height: 6, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' },
    svg('rect', { class: 'ch-hatch-bg', width: 6, height: 6 }), svg('line', { class: 'ch-hatch-line', x1: 0, y1: 0, x2: 0, y2: 6 })));
  return { defs, ref: `url(#${id})` };
}

const pct = (n) => `${Math.round(n * 100) / 100}%`;

function legend(items) {
  return el('ul', { class: 'ch-legend' }, items.map(({ kind, label }) => {
    const h = kind === 'hatch' ? hatch() : null;
    const swatch = svg('svg', { class: 'ch-swatch', width: 14, height: 14, 'aria-hidden': 'true' }, h?.defs, svg('rect', { class: `ch-${kind}`, width: 14, height: 14, fill: h?.ref }));
    return el('li', {}, swatch, label);
  }));
}

/** One box of the board: a header (title on the left, what the box offers on the right: a count, a month, a button) and a body. */
export function box(title, right, ...body) {
  return el('section', { class: 'bd-box' },
    el('header', { class: 'bd-head' }, el('h2', {}, title), right ? el('div', { class: 'bd-right' }, right) : null),
    el('div', { class: 'bd-body' }, ...body));
}

const cell = (c, i) => (i === 0 ? el('th', { scope: 'row' }, c) : el('td', {}, String(c)));

/** The sales of the month as a graph with its two axes, and the days that had sales as a table beside it. `sold` is charts.sold from /admin/api/summary. */
export function salesChart(sold) {
  const f = salesFigures(sold);
  const month = monthName(sold.monthStart);
  const days = sold.days;
  const n = days.length;
  const { top, ticks } = axisTicks(Math.max(0, ...days));
  const heights = columnHeights(days, top);
  const slot = 100 / n;
  const gap = slot * 0.14;
  const h = hatch();
  const at = (v) => pct((1 - v / top) * 100); // where a value sits on the vertical axis (0 is the bottom)

  const grid = ticks.map((v) => svg('line', { class: v === 0 ? 'ch-base' : 'ch-grid', x1: 0, x2: '100%', y1: at(v), y2: at(v) }));
  const cols = days.map((count, i) => {
    if (i > sold.today) return svg('rect', { class: 'ch-future', x: pct(i * slot + gap), width: pct(slot - 2 * gap), y: '99%', height: '1%' }); // a day still to come: a small tick
    return count > 0 ? svg('rect', { class: i === sold.today ? 'ch-hatch' : 'ch-available', fill: i === sold.today ? h.ref : null, x: pct(i * slot + gap), width: pct(slot - 2 * gap), y: pct(100 - heights[i]), height: pct(heights[i]) }) : null;
  });
  const yAxis = svg('svg', { class: 'ch-yaxis', width: 30, height: 170, 'aria-hidden': 'true' },
    ticks.map((v) => svg('text', { class: 'ch-ytext', x: 26, y: at(v), 'text-anchor': 'end', 'dominant-baseline': 'central' }, document.createTextNode(String(v)))));
  const plot = svg('svg', { class: 'ch-cols', height: 170, 'aria-hidden': 'true' }, h.defs, ...grid, ...cols);
  const shown = labelDays(n, sold.today);
  const daysRow = el('div', { class: 'ch-days' }, days.map((_, i) => el('span', { class: i === sold.today ? 'ch-now' : '' }, shown.has(i + 1) ? String(i + 1) : '')));
  const graph = el('div', { class: 'ch-graph', 'aria-hidden': 'true' },
    el('p', { class: 'ch-ytitle' }, 'Piezas vendidas por día'), yAxis, plot, el('span', {}), daysRow, el('span', {}), el('p', { class: 'ch-month-name' }, month));

  // The side of the box, like the attention box: one row per day that had sales (a big count and a line), the month total last. The rows are a real list.
  const sales = salesDays(sold).slice(-7); // the last days that had sales: the graph has the rest
  const month3 = shortDay(sold.monthStart).split(' ')[1];
  const row = (n, text) => el('li', { class: 'att-row' }, el('p', { class: 't' }, el('b', {}, String(n)), text));
  const side = sales.length
    ? el('div', { class: 'ag-att' }, el('h3', { class: 'att-h' }, 'Últimos días con ventas'),
      el('ul', { class: 'att att-list' }, ...sales.map((d) => row(d.n, `${d.n === 1 ? 'pieza' : 'piezas'} · ${d.day} ${month3}${d.day === sold.today + 1 ? ' (hoy)' : ''}`)),
        row(f.month, `${f.month === 1 ? 'pieza' : 'piezas'} · total del mes`)))
    : el('p', { class: 'muted' }, 'Ninguna venta marcada este mes.');

  return box(`Ventas de ${month}`, el('span', { class: 'badge count' }, `${f.month} ${f.month === 1 ? 'pieza' : 'piezas'}`),
    el('div', { class: 'ag has-cal' },
      el('div', { class: 'ag-att' }, el('p', { class: 'muted small' }, salesSummary(sold)), graph, legend([{ kind: 'available', label: 'Días anteriores' }, { kind: 'hatch', label: 'Hoy' }])),
      side));
}

/** The Escritorio inventory as ONE table with a bar in each row: every watch brand, then the extra rows (jewelry and gems, when there are any), each bar split
 *  into Disponible / Reservada / Vendida, and the numbers in columns. `opts`: title, right (the box's button), extraRows ([{ brand, available, reserved, sold,
 *  unsold, total }]), note (a line under the sentence, e.g. the new pieces). */
export function brandChart(data, { title = 'Inventario', right = null, extraRows = [], note = null } = {}) {
  const watchRows = brandRows(data);
  if (!watchRows.length && !extraRows.length) return box(title, right, el('p', { class: 'muted' }, brandSummary(watchRows)));
  const rows = [...watchRows, ...extraRows];
  const max = Math.max(...rows.map((r) => r.total));
  const h = hatch();
  const sum = (k) => rows.reduce((t, r) => t + r[k], 0);
  const bar = (r) => {
    const s = segments(r, max);
    const seg = (key, cls, fill) => (s[key][1] > 0 ? svg('rect', { class: cls, x: pct(s[key][0]), width: pct(s[key][1]), height: '100%', fill }) : null);
    return svg('svg', { class: 'ch-bar', height: 14, 'aria-hidden': 'true' }, h.defs.cloneNode(true), seg('available', 'ch-available'), seg('reserved', 'ch-hatch', h.ref), seg('sold', 'ch-sold'));
  };
  const num = (v, cls = '') => el('td', { class: cls }, String(v));
  const table = el('table', { class: 'ch-t ch-bt' },
    el('thead', {}, el('tr', {},
      el('th', { scope: 'col' }, 'Marca'), el('th', { scope: 'col', class: 'ch-barcol ch-left' }, 'Estado'), el('th', { scope: 'col' }, 'Sin vender'),
      el('th', { scope: 'col', class: 'ch-md' }, 'Disponibles'), el('th', { scope: 'col', class: 'ch-md' }, 'Reservadas'), el('th', { scope: 'col', class: 'ch-md' }, 'Vendidas'), el('th', { scope: 'col' }, 'Total'))),
    el('tbody', {}, rows.map((r) => el('tr', {},
      el('th', { scope: 'row' }, r.brand), el('td', { class: 'ch-barcol' }, bar(r)), num(r.unsold, 'ch-strong'),
      num(r.available, 'ch-md'), num(r.reserved, 'ch-md'), num(r.sold, 'ch-md'), num(r.total)))),
    el('tfoot', {}, el('tr', {},
      el('th', { scope: 'row' }, 'Total'), el('td', { class: 'ch-barcol' }), num(sum('unsold'), 'ch-strong'),
      num(sum('available'), 'ch-md'), num(sum('reserved'), 'ch-md'), num(sum('sold'), 'ch-md'), num(sum('total')))));
  return box(title, right,
    el('p', { class: 'muted small' }, brandSummary(watchRows)),
    note,
    legend([{ kind: 'available', label: 'Disponibles' }, { kind: 'hatch', label: 'Reservadas' }, { kind: 'sold', label: 'Vendidas' }]),
    el('div', { class: 'ch-scroll' }, table));
}
