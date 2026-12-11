// Escritorio: "Próximas citas · 2 semanas", under the attention rows. Read-only: each row says when, who and what; the button opens Citas, where they are handled.
import { el } from './dom.js';
import { UPCOMING_TEXT as T, WINDOW_DAYS, timeLabel, upcomingByDay } from './upcoming-format.js';

const KIND = { view: 'Ver una pieza', sell: 'Vender una pieza' };
const STATUS = { requested: 'Por confirmar', confirmed: 'Confirmada' };

/** `next` = s.appointments.next, or null when the role cannot see appointments. Returns the node, or null. */
export function createUpcoming(next, { now, openCitas }) {
  if (!next) return null;
  const days = upcomingByDay(next, { now, days: WINDOW_DAYS.escritorio });
  const body = days.length
    ? days.map((d) => el('div', { class: 'up-day' },
      el('h4', { class: 'up-h' }, d.heading),
      el('ul', { class: 'up-list' }, ...d.items.map((a) => el('li', { class: 'up-row' },
        el('span', { class: 'up-time' }, timeLabel(a.slotStart)),
        el('span', { class: 'up-what' }, el('b', {}, a.name), ` · ${KIND[a.kind] || a.kind}${a.piece ? ` · ${a.piece}` : ''}`),
        el('span', { class: `badge ${a.status === 'requested' ? 'warn' : ''}` }, STATUS[a.status]))))))
    : [el('p', { class: 'muted small' }, T.escritorioEmpty)];
  return el('section', { class: 'up', 'aria-label': T.escritorioTitle },
    el('h3', { class: 'att-h' }, T.escritorioTitle), ...body, openCitas ? el('p', {}, el('button', { class: 'btn', type: 'button', onclick: openCitas }, 'Abrir citas')) : null);
}
