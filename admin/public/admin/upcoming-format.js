// Próximas citas, as data: the appointments (waiting or confirmed) that fall in the next N days, grouped by Panama day. No DOM, so node --test can import it.
// Used by the Escritorio (2 weeks) and by Citas (4 weeks). Texts are Spanish DRAFTS until approved.
import { panamaDay, WEEKDAYS_LONG } from './calendar-format.js';

const HOUR = 3_600_000;
const PANAMA = -5 * HOUR;
const MONTHS_SHORT = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

export const WINDOW_DAYS = { escritorio: 14, citas: 28 };

/** "16:30" in Panama time. */
export function timeLabel(ms) {
  const d = new Date(ms + PANAMA);
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}

/** "Hoy · lunes 14 dic", "Mañana · martes 15 dic" or "Miércoles 16 dic". `key` is a panamaDay. */
export function dayHeading(key, now) {
  const d = new Date(key * 86_400_000);
  const base = `${WEEKDAYS_LONG[(d.getUTCDay() + 6) % 7]} ${d.getUTCDate()} ${MONTHS_SHORT[d.getUTCMonth()]}`;
  const diff = key - panamaDay(now);
  return diff === 0 ? `Hoy · ${base}` : diff === 1 ? `Mañana · ${base}` : base[0].toUpperCase() + base.slice(1);
}

/**
 * Appointments that are waiting or confirmed, that have not started yet and whose Panama day is within `days` days from today (today counts as day 1).
 * Returns [{ key, heading, items }], days in order, each day's items in time order. Days with nothing are left out.
 */
export function upcomingByDay(items, { now, days }) {
  const last = panamaDay(now) + days - 1;
  const keep = (items || [])
    .filter((a) => (a.status === 'requested' || a.status === 'confirmed') && a.slotStart >= now && panamaDay(a.slotStart) <= last)
    .sort((x, y) => x.slotStart - y.slotStart);
  const out = [];
  for (const a of keep) {
    const key = panamaDay(a.slotStart);
    if (!out.length || out[out.length - 1].key !== key) out.push({ key, heading: dayHeading(key, now), items: [] });
    out[out.length - 1].items.push(a);
  }
  return out;
}

export const UPCOMING_TEXT = {
  escritorioTitle: 'Próximas citas · 2 semanas',
  escritorioEmpty: 'No hay citas en las próximas 2 semanas.',
  citasEmpty: 'No hay citas por confirmar ni confirmadas en las próximas 4 semanas.',
  viewNext: 'Próximas 4 semanas',
  viewAll: 'Todas',
};
