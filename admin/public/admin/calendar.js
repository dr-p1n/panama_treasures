// The Escritorio calendar: one month at a time (this one, with arrows to the month before and after), the campaign windows as a bar under the
// days and the appointments as dots (filled = confirmed, ring = waiting for an answer: the difference is a shape, not a hue). Read-only.
// Built with createElement only (CSP). The data comes from /admin/api/summary; what a role may not open is never drawn.
import { el } from './dom.js';
import { whenPanama } from './campaigns-format.js';
import { CALENDAR_TEXT as T, WEEKDAYS, WEEKDAYS_LONG, cellText, monthGrid, monthLabel, panamaMonth, shiftMonth } from './calendar-format.js';

const PHASE = { draft: 'Borrador', ready: 'Lista', upcoming: 'Programada', live: 'En vivo', ended: 'Terminada' };
const MAX_DOTS = 3;

function marks(cell) {
  const dots = [];
  for (let i = 0; i < cell.appts.confirmed; i++) dots.push('confirmed');
  for (let i = 0; i < cell.appts.requested; i++) dots.push('requested');
  const shown = dots.slice(0, MAX_DOTS).map((k) => el('i', { class: `cal-dot ${k}` }));
  if (dots.length > MAX_DOTS) shown.push(el('span', { class: 'cal-more' }, `+${dots.length - MAX_DOTS}`));
  return shown;
}

/** `data` = { campaigns: [...] | null, appointments: [...] | null, now }. Returns the node, or null when there is nothing a role may see. */
export function createCalendar({ campaigns, appointments, now = Date.now() }) {
  if (!campaigns && !appointments) return null;
  const todayMonth = panamaMonth(now);
  let shown = todayMonth;

  const label = el('h3', { class: 'cal-month', 'aria-live': 'polite' });
  const prev = el('button', { class: 'btn cal-nav', type: 'button', 'aria-label': T.prev }, '‹');
  const next = el('button', { class: 'btn cal-nav', type: 'button', 'aria-label': T.next }, '›');
  const gridHost = el('div', { class: 'cal-host' });
  const listHost = el('div', { class: 'cal-list' });

  function draw() {
    const ym = shown;
    label.textContent = monthLabel(ym);
    prev.disabled = shown.year * 12 + shown.month <= todayMonth.year * 12 + todayMonth.month - 1;
    next.disabled = shown.year * 12 + shown.month >= todayMonth.year * 12 + todayMonth.month + 1;
    const weeks = monthGrid(ym, { campaigns: campaigns || [], appointments: appointments || [], now });
    const head = el('tr', {}, ...WEEKDAYS.map((d, i) => el('th', { scope: 'col', abbr: WEEKDAYS_LONG[i] }, d)));
    const body = weeks.map((row) => el('tr', {}, ...row.map((cell) => {
      if (!cell.inMonth) return el('td', { class: 'cal-c off', 'aria-hidden': 'true' });
      const text = cellText(cell, ym);
      return el('td', { class: `cal-c${cell.today ? ' today' : ''}`, title: text || null, 'aria-label': text, ...(cell.today ? { 'aria-current': 'date' } : {}) },
        el('span', { class: 'cal-n' }, String(cell.day)),
        cell.campaigns.length ? el('span', { class: `cal-bar ${cell.campaigns[0].edge}` }) : null,
        el('span', { class: 'cal-marks' }, ...marks(cell)));
    })));
    gridHost.replaceChildren(el('table', { class: 'cal' }, el('caption', { class: 'sr-only' }, `${T.title}: ${monthLabel(ym)}`), el('thead', {}, head), el('tbody', {}, ...body)));

    // The campaigns whose window touches this month, one line each.
    const first = Date.UTC(ym.year, ym.month, 1) + 5 * 3_600_000; // 00:00 Panama of day 1, as unix ms
    const last = Date.UTC(ym.year, ym.month + 1, 1) + 5 * 3_600_000;
    const touching = (campaigns || []).filter((c) => c.startsAt < last && c.endsAt > first);
    listHost.replaceChildren(...touching.map((c) => el('p', { class: 'cal-camp' },
      el('strong', {}, c.title), ' ', el('span', { class: 'badge' }, PHASE[c.phase] || c.phase),
      el('span', { class: 'muted small' }, `${whenPanama(c.startsAt)} → ${whenPanama(c.endsAt)}`))));
    if (campaigns && !touching.length && !(campaigns || []).length) listHost.append(el('p', { class: 'muted small' }, T.noCampaign));
  }
  prev.addEventListener('click', () => { shown = shiftMonth(shown, -1); draw(); });
  next.addEventListener('click', () => { shown = shiftMonth(shown, 1); draw(); });
  draw();

  const legend = el('ul', { class: 'cal-legend' },
    campaigns ? el('li', {}, el('span', { class: 'cal-bar mid key' }), T.legendCampaign) : null,
    appointments ? el('li', {}, el('i', { class: 'cal-dot confirmed' }), T.legendConfirmed) : null,
    appointments ? el('li', {}, el('i', { class: 'cal-dot requested' }), T.legendRequested) : null);

  return el('section', { class: 'ag-cal', 'aria-label': T.title },
    el('div', { class: 'cal-head' }, prev, label, next), gridHost, legend, listHost);
}
