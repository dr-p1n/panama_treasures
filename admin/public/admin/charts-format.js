// The numbers behind the Escritorio charts: sales counted per day of the current month (Panama time), brands grouped for a bar chart, what has
// not been sold, and the plain-words sentence that goes with each chart. Pure (no DOM), shared by the browser (charts.js) and the Worker
// (src/lib/charts.js). Texts are Spanish DRAFTS.

const HOUR = 3600_000;
const DAY = 24 * HOUR;
const PANAMA = -5 * HOUR; // UTC-5, no daylight saving

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const panamaFormat = (ms, opts) => new Intl.DateTimeFormat('es', { timeZone: 'America/Panama', ...opts }).format(new Date(ms));

/** "diciembre" for a time in Panama. */
export const monthName = (ms) => panamaFormat(ms, { month: 'long' });

/** "1 dic" for a time in Panama. */
export const shortDay = (ms) => panamaFormat(ms, { day: 'numeric', month: 'short' }).replace('.', '');

/** Sales of the current month, one number per day: { monthStart, today, days }. `monthStart` is 00:00 of day 1 in Panama (unix ms), `today` the
 *  0-based index of today, `days` one count per day of the whole month (days still to come are 0). Times before the month, in the future or not
 *  numbers are ignored. */
export function dailyCounts(times, now) {
  const local = new Date(now + PANAMA); // a "Panama wall clock" read through the UTC getters
  const [year, month] = [local.getUTCFullYear(), local.getUTCMonth()];
  const monthStart = Date.UTC(year, month, 1) - PANAMA;
  const length = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const today = local.getUTCDate() - 1;
  const days = Array(length).fill(0);
  for (const t of times) {
    if (!Number.isFinite(t) || t < monthStart) continue;
    const i = Math.floor((t - monthStart) / DAY);
    if (i <= today) days[i] += 1;
  }
  return { monthStart, today, days };
}

/** What the card says in numbers: { today, month, best: { day, n } | null, monthStart }. `day` is the 1-based day with the most sales (the first, on a tie). */
export function salesFigures(sold) {
  const month = sold.days.reduce((t, n) => t + n, 0);
  let best = null;
  sold.days.forEach((n, i) => { if (n > 0 && (!best || n > best.n)) best = { day: i + 1, n }; });
  return { today: sold.days[sold.today] ?? 0, month, best, monthStart: sold.monthStart };
}

/** The day numbers written under the columns: 1, 5, 10, 15, 20, 25 and the last day, plus today (written in bold). A regular number next to
 *  today is left out so the two never touch. Returns a Set of 1-based days. */
export function labelDays(length, today) {
  const keep = new Set([1, 5, 10, 15, 20, 25, length].filter((d) => d <= length && Math.abs(d - (today + 1)) > 1));
  keep.add(today + 1);
  return keep;
}

/** The height of each column as a percentage of `top` (the tallest by default; the top of the axis when one is drawn); a day with no sale is 0 (never a fake sliver). */
export function columnHeights(counts, top = Math.max(0, ...counts)) {
  return counts.map((n) => (top ? (n / top) * 100 : 0));
}

/** The numbers written on the vertical axis of the sales graph: whole pieces only, at most five lines, the top one at or above the tallest column.
 *  { top, ticks } with ticks from 0 up to top, evenly spaced (0, 1, 2 for a small month; 0, 5, 10, 15, 20 for a bigger one). */
export function axisTicks(max) {
  const need = Math.max(1, Math.ceil(Number.isFinite(max) ? max : 0));
  if (need <= 4) return { top: need, ticks: Array.from({ length: need + 1 }, (_, i) => i) };
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000].find((v) => need / v <= 4) ?? Math.ceil(need / 4);
  const top = Math.ceil(need / step) * step;
  return { top, ticks: Array.from({ length: top / step + 1 }, (_, i) => i * step) };
}

/** The days that had sales, for the table next to the graph: [{ day (1-based), n }]. Days still to come and days with none are left out. */
export function salesDays(sold) {
  return sold.days.map((n, i) => ({ day: i + 1, n })).filter((d) => d.n > 0 && d.day <= sold.today + 1);
}

/** One sentence for the card: today, the month, the best day. */
export function salesSummary(sold) {
  const f = salesFigures(sold);
  const month = monthName(f.monthStart);
  if (!f.month) return `Todavía no se ha marcado ninguna pieza como vendida en ${month}.`;
  const hoy = f.today ? `Hoy: ${plural(f.today, 'pieza vendida', 'piezas vendidas')}.` : 'Hoy todavía no se ha vendido nada.';
  return `${hoy} En ${month}: ${plural(f.month, 'pieza', 'piezas')}. El mejor día: el ${f.best.day}, con ${f.best.n}.`;
}

const STATUS_KEY = { Available: 'available', Reserved: 'reserved', Sold: 'sold' };

/** From D1 rows [{ brand, status, n }] to one row per brand, the biggest first (ties by name): [{ brand, available, reserved, sold, total, unsold }].
 *  Every brand is kept: the chart is only useful if no brand is missing from it. `unsold` = disponibles + reservadas. */
export function brandRows(rows) {
  const by = new Map();
  for (const r of rows || []) {
    const key = STATUS_KEY[r.status];
    const n = Number(r.n);
    if (!key || !Number.isFinite(n) || n <= 0) continue;
    const name = String(r.brand || '').trim() || 'Sin marca';
    if (!by.has(name)) by.set(name, { brand: name, available: 0, reserved: 0, sold: 0, total: 0 });
    const row = by.get(name);
    row[key] += n;
    row.total += n;
  }
  for (const row of by.values()) row.unsold = row.available + row.reserved;
  return [...by.values()].sort((a, b) => b.total - a.total || a.brand.localeCompare(b.brand, 'es'));
}

/** A segment's start and width as a percentage of the longest bar: three segments of one row, left to right. Widths add up to total / max * 100. */
export function segments(row, max) {
  if (!max) return { available: [0, 0], reserved: [0, 0], sold: [0, 0] };
  const w = (n) => (n / max) * 100;
  const a = w(row.available);
  const r = w(row.reserved);
  return { available: [0, a], reserved: [a, r], sold: [a + r, w(row.sold)] };
}

/** One sentence that says what the brand chart says (for a screen reader, and above the table): what is not sold first. */
export function brandSummary(rows) {
  if (!rows.length) return 'Todavía no hay relojes para mostrar.';
  const sum = (k) => rows.reduce((t, r) => t + r[k], 0);
  const [total, unsold, reserved, sold] = [sum('total'), sum('unsold'), sum('reserved'), sum('sold')];
  const held = reserved ? ` (${plural(sum('available'), 'disponible', 'disponibles')} y ${plural(reserved, 'reservado', 'reservados')})` : '';
  return `${plural(total, 'reloj', 'relojes')} en ${plural(rows.length, 'marca', 'marcas')}: ${unsold} sin vender${held} y ${plural(sold, 'vendido', 'vendidos')}. La marca con más: ${rows[0].brand}, con ${rows[0].total}.`;
}

/** What has not been sold, watches and jewelry together: { available, reserved, total }. Missing or wrong numbers count as 0. */
export function unsoldTotals(...blocks) {
  const n = (v) => (Number.isFinite(v) && v > 0 ? v : 0);
  const available = blocks.reduce((t, b) => t + n(b?.available), 0);
  const reserved = blocks.reduce((t, b) => t + n(b?.reserved), 0);
  return { available, reserved, total: available + reserved };
}

/** "Sin vender hoy: 96 piezas (91 disponibles y 5 reservadas)." */
export function unsoldSummary(u) {
  if (!u.total) return 'Hoy no queda ninguna pieza sin vender.';
  return `Sin vender hoy: ${plural(u.total, 'pieza', 'piezas')}${u.reserved ? ` (${plural(u.available, 'disponible', 'disponibles')} y ${plural(u.reserved, 'reservada', 'reservadas')})` : ''}.`;
}
