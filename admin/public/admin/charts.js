// The Resumen charts, drawn by hand as SVG: no library, no `style=""` (the CSP allows none), colours from classes in admin.css.
// Stepped greys, and a pattern as well as lightness (solid / hatched / dark with an outline) so no meaning rests on shade alone.
// Every chart has its words (a sentence above) and a real table behind "Ver como tabla"; an empty chart says so instead of drawing nothing.
// The bars use percentages and no viewBox, so the hatch keeps its angle at every width. Texts are Spanish DRAFTS until approved.
import { el } from './dom.js';
import { brandRows, brandSummary, columnHeights, labelDays, monthName, salesFigures, salesSummary, segments, shortDay, unsoldSummary } from './charts-format.js';

const NS = 'http://www.w3.org/2000/svg';
let uid = 0;

/** createElementNS with attributes: the only way these charts are built. */
function svg(tag, attrs = {}, ...kids) {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null && v !== false) node.setAttribute(k, String(v));
  for (const kid of kids.flat()) if (kid) node.append(kid);
  return node;
}

/** The diagonal-lines fill used for "reservada" and for the running week. Returns { defs, ref } for `fill`. */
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

/** "Ver como tabla": the same numbers as a real table, for a screen reader and for anyone who wants the exact figure. */
function tableOf(head, rows, foot = []) {
  const th = (t) => el('th', { scope: 'col' }, t);
  const line = (r) => el('tr', {}, r.map((c, i) => (i === 0 ? el('th', { scope: 'row' }, c) : el('td', {}, c))));
  return el('details', { class: 'ch-table' },
    el('summary', {}, 'Ver como tabla'),
    el('table', {}, el('thead', {}, el('tr', {}, head.map(th))), el('tbody', {}, rows.map(line)), foot.length ? el('tfoot', {}, foot.map(line)) : null));
}

/** What has not been sold, as one bar split into Disponibles (solid) and Reservadas (hatched), with its numbers. `u` = { available, reserved, total }. */
function stockBlock(u) {
  const h = hatch();
  const a = u.total ? (u.available / u.total) * 100 : 0;
  const bar = svg('svg', { class: 'ch-bar', height: 16, 'aria-hidden': 'true' }, h.defs,
    a > 0 ? svg('rect', { class: 'ch-available', x: 0, width: pct(a), height: '100%' }) : null,
    u.reserved > 0 ? svg('rect', { class: 'ch-hatch', x: pct(a), width: pct(100 - a), height: '100%', fill: h.ref }) : null);
  return el('div', { class: 'ch-stock' },
    el('p', { class: 'ch-stock-t' }, el('b', {}, String(u.total)), ' sin vender hoy'),
    u.total ? bar : null,
    u.total ? legend([{ kind: 'available', label: `Disponibles ${u.available}` }, { kind: 'hatch', label: `Reservadas ${u.reserved}` }]) : el('p', { class: 'muted small' }, unsoldSummary(u)));
}

const figure = (title, about, ...kids) => el('section', { class: 'card sum-card ch ch-wide' }, el('h2', {}, title), el('p', { class: 'muted small' }, about), ...kids);
const SPAN = ['', 'ch-span-1', 'ch-span-2', 'ch-span-3', 'ch-span-4', 'ch-span-5', 'ch-span-6']; // a class per width: a style attribute is not allowed

/** Watches by brand, every brand, each bar split into Disponible / Reservada / Vendida. `data` is charts.brands from /admin/api/summary. */
export function brandChart(data) {
  const rows = brandRows(data);
  const head = ['Inventario por marca', 'Relojes de cada marca y en qué estado están.'];
  if (!rows.length) return figure(...head, el('p', { class: 'muted' }, brandSummary(rows)));
  const max = Math.max(...rows.map((r) => r.total));
  const h = hatch();
  const list = el('ul', { class: 'ch-list' }, rows.map((r) => {
    const s = segments(r, max);
    const seg = (key, cls, fill) => (s[key][1] > 0 ? svg('rect', { class: cls, x: pct(s[key][0]), width: pct(s[key][1]), height: '100%', fill }) : null);
    return el('li', { class: 'ch-row' },
      el('span', { class: 'ch-label' }, r.brand),
      el('span', { class: 'ch-n' }, el('b', {}, String(r.unsold)), ' sin vender', el('span', { class: 'ch-of' }, ` de ${r.total}`)),
      svg('svg', { class: 'ch-bar', height: 16, 'aria-hidden': 'true' }, h.defs.cloneNode(true), seg('available', 'ch-available'), seg('reserved', 'ch-hatch', h.ref), seg('sold', 'ch-sold')));
  }));
  return figure(...head, list,
    legend([{ kind: 'available', label: 'Disponibles' }, { kind: 'hatch', label: 'Reservadas' }, { kind: 'sold', label: 'Vendidas' }]),
    el('p', { class: 'muted small' }, brandSummary(rows)),
    tableOf(['Marca', 'Sin vender', 'Disponibles', 'Reservadas', 'Vendidas', 'Total'], rows.map((r) => [r.brand, r.unsold, r.available, r.reserved, r.sold, r.total])));
}

/** The small "Ventas" window: today, this month and what is not sold, then one column per day of the month. `sold` is charts.sold from
 *  /admin/api/summary ({ monthStart, today, days }); `unsold` is { available, reserved, total } (see unsoldTotals). */
export function salesChart(sold, unsold = null) {
  const f = salesFigures(sold);
  const month = monthName(sold.monthStart);
  const stat = (n, label) => el('div', { class: 'stat' }, el('strong', {}, String(n)), el('span', { class: 'muted' }, label));
  const stats = el('div', { class: 'stats' }, stat(f.today, 'Hoy'), stat(f.month, `En ${month}`), unsold ? stat(unsold.total, 'Sin vender hoy') : null);
  const head = ['Ventas', 'Piezas marcadas como vendidas, día por día.'];
  const stock = unsold ? stockBlock(unsold) : null; // what has not been sold, next to what was
  if (!f.month) return figure(...head, stats, el('p', { class: 'muted' }, salesSummary(sold)), stock);

  const heights = columnHeights(sold.days);
  const n = sold.days.length;
  const slot = 100 / n;
  const gap = slot * 0.12;
  const h = hatch();
  const cols = svg('svg', { class: 'ch-cols', height: 120, 'aria-hidden': 'true' }, h.defs,
    svg('line', { class: 'ch-base', x1: 0, x2: '100%', y1: 119.5, y2: 119.5 }),
    ...sold.days.map((_, i) => {
      if (i > sold.today) return svg('rect', { class: 'ch-future', x: pct(i * slot + gap), width: pct(slot - 2 * gap), y: 116, height: 3 }); // a day still to come: a small tick
      return heights[i] > 0 ? svg('rect', { class: i === sold.today ? 'ch-hatch' : 'ch-available', fill: i === sold.today ? h.ref : null, x: pct(i * slot + gap), width: pct(slot - 2 * gap), y: pct(100 - heights[i]), height: pct(heights[i]) }) : null;
    }));
  const shown = labelDays(n, sold.today);
  const days = el('div', { class: 'ch-days' }, sold.days.map((_, i) => el('span', { class: i === sold.today ? 'ch-now' : '' }, shown.has(i + 1) ? String(i + 1) : '')));
  const plot = el('div', { class: 'ch-plot', 'aria-hidden': 'true' }, cols, days, el('p', { class: 'ch-month-name' }, month));
  const rows = sold.days.slice(0, sold.today + 1).map((count, i) => [`${i + 1} ${shortDay(sold.monthStart).split(' ')[1]}${i === sold.today ? ' (hoy)' : ''}`, count]);
  return figure(...head, stats, plot,
    legend([{ kind: 'available', label: 'Días anteriores' }, { kind: 'hatch', label: 'Hoy' }]),
    el('p', { class: 'muted small' }, salesSummary(sold)),
    stock,
    tableOf(['Día', 'Piezas vendidas'], rows, [[`Total de ${month}`, f.month], ...(unsold ? [['Sin vender hoy', unsold.total]] : [])]));
}
