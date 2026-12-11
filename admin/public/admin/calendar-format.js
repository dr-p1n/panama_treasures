// The Escritorio calendar, as data: a month of Panama days (weeks start on Monday) with the campaign windows and the appointments that fall on each
// day. No DOM, so node --test can import it. Appointments arrive as { slotStart, kind, status } (never a name or a number); campaigns as
// { id, title, startsAt, endsAt, phase }. Texts are Spanish DRAFTS until approved.

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const PANAMA = -5 * HOUR; // UTC-5, no daylight saving

/** The Panama calendar day of a time, as a number that sorts and subtracts like a day count: whole days since 1970-01-01 in Panama. */
export const panamaDay = (ms) => Math.floor((ms + PANAMA) / DAY);

/** { year, month } (month 0-11) of a time in Panama. */
export function panamaMonth(ms) {
  const d = new Date(ms + PANAMA);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() };
}

/** The month before or after: shift({ year: 2026, month: 11 }, 1) is { year: 2027, month: 0 }. */
export function shiftMonth({ year, month }, by) {
  const i = year * 12 + month + by;
  return { year: Math.floor(i / 12), month: ((i % 12) + 12) % 12 };
}

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export const monthLabel = ({ year, month }) => `${MONTHS[month]} ${year}`;
export const WEEKDAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
export const WEEKDAYS_LONG = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];

/**
 * The weeks of a month, each 7 cells. A cell: { day (1-31), inMonth, today, key (panamaDay), campaigns: [{ id, title, phase, edge }], appts: { confirmed, requested } }.
 * `edge` is where the cell sits in the window of that campaign: 'start', 'end', 'both' (one-day window) or 'mid'.
 * The days outside the month are drawn blank (inMonth false) so a campaign is never read twice.
 */
export function monthGrid(ym, { campaigns = [], appointments = [], now = Date.now() } = {}) {
  const first = Date.UTC(ym.year, ym.month, 1);
  const firstKey = Math.floor(first / DAY); // the same day count as panamaDay, because Date.UTC reads as a Panama wall clock
  const lead = (new Date(first).getUTCDay() + 6) % 7; // Monday = 0
  const daysIn = new Date(Date.UTC(ym.year, ym.month + 1, 0)).getUTCDate();
  const weeks = Math.ceil((lead + daysIn) / 7);
  const today = panamaDay(now);

  const wins = campaigns
    .filter((c) => Number.isFinite(c.startsAt) && Number.isFinite(c.endsAt) && c.endsAt > c.startsAt)
    .map((c) => ({ c, from: panamaDay(c.startsAt), to: panamaDay(c.endsAt - 1) })); // the end is exclusive: 23:59 of the last day, not 00:00 after it
  const byDay = new Map();
  for (const a of appointments) {
    if (a.status !== 'confirmed' && a.status !== 'requested') continue;
    const k = panamaDay(a.slotStart);
    const slot = byDay.get(k) || { confirmed: 0, requested: 0 };
    slot[a.status] += 1;
    byDay.set(k, slot);
  }

  const out = [];
  for (let w = 0; w < weeks; w++) {
    const row = [];
    for (let d = 0; d < 7; d++) {
      const n = w * 7 + d - lead + 1;
      const inMonth = n >= 1 && n <= daysIn;
      const key = firstKey + n - 1;
      const cell = { day: inMonth ? n : null, inMonth, key, today: inMonth && key === today, campaigns: [], appts: { confirmed: 0, requested: 0 } };
      if (inMonth) {
        for (const { c, from, to } of wins) {
          if (key < from || key > to) continue;
          cell.campaigns.push({ id: c.id, title: c.title, phase: c.phase, edge: from === to ? 'both' : key === from ? 'start' : key === to ? 'end' : 'mid' });
        }
        Object.assign(cell.appts, byDay.get(key) || {});
      }
      row.push(cell);
    }
    out.push(row);
  }
  return out;
}

/**
 * What happens on one Panama day (`key` is a panamaDay): the campaigns whose window covers it ({ id, title, phase, edge }) and the appointments, waiting or
 * confirmed, in time order. `appointments` here are the full rows of Citas ({ slotStart, status, name, kind, piece... }) or the bare slots: it does not care.
 */
export function dayDetail(key, { campaigns = [], appointments = [] } = {}) {
  const camps = [];
  for (const c of campaigns) {
    if (!Number.isFinite(c.startsAt) || !Number.isFinite(c.endsAt) || c.endsAt <= c.startsAt) continue;
    const from = panamaDay(c.startsAt);
    const to = panamaDay(c.endsAt - 1);
    if (key < from || key > to) continue;
    camps.push({ id: c.id, title: c.title, phase: c.phase, edge: from === to ? 'both' : key === from ? 'start' : key === to ? 'end' : 'mid' });
  }
  const appts = appointments
    .filter((a) => (a.status === 'confirmed' || a.status === 'requested') && panamaDay(a.slotStart) === key)
    .sort((x, y) => x.slotStart - y.slotStart);
  return { campaigns: camps, appts };
}

export const EDGE_TEXT = { start: 'empieza hoy', end: 'termina hoy', both: 'empieza y termina hoy', mid: 'en curso' };

/** The text a screen reader (and the title of a cell) gets: "5 de diciembre: Black Friday Week termina; 2 citas confirmadas, 1 por confirmar". "" when nothing happens. */
export function cellText(cell, ym) {
  if (!cell.inMonth) return '';
  const parts = [];
  for (const c of cell.campaigns) {
    const verb = c.edge === 'start' ? 'empieza' : c.edge === 'end' ? 'termina' : c.edge === 'both' ? 'empieza y termina' : 'en curso';
    parts.push(`${c.title} ${verb}`);
  }
  const { confirmed, requested } = cell.appts;
  const plural = (n, one, many) => (n === 1 ? one : many);
  if (confirmed) parts.push(`${confirmed} ${plural(confirmed, 'cita confirmada', 'citas confirmadas')}`);
  if (requested) parts.push(`${requested} ${plural(requested, 'cita por confirmar', 'citas por confirmar')}`);
  return `${cell.day} de ${MONTHS[ym.month]}${parts.length ? `: ${parts.join('; ')}` : ''}`;
}

export const CALENDAR_TEXT = {
  title: 'Calendario',
  prev: 'Mes anterior',
  next: 'Mes siguiente',
  legendCampaign: 'Campaña',
  legendConfirmed: 'Cita confirmada',
  legendRequested: 'Cita por confirmar',
  noCampaign: 'Todavía no hay campañas con fechas.',
  hint: 'Toque un día para ver qué pasa ese día.',
  nothing: 'No hay nada este día.',
  loading: 'Cargando las citas…',
};
