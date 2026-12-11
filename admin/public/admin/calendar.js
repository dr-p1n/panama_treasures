// The Escritorio calendar: one month at a time (this one, with arrows to the month before and after), the campaign windows as a bar under the
// days and the appointments as dots (filled = confirmed, ring = waiting for an answer: the difference is a shape, not a hue). Read-only.
// Built with createElement only (CSP). The data comes from /admin/api/summary; what a role may not open is never drawn.
import { el } from './dom.js';
import { whenPanama } from './campaigns-format.js';
import { CALENDAR_TEXT as T, EDGE_TEXT, WEEKDAYS, WEEKDAYS_LONG, cellText, dayDetail, monthGrid, monthLabel, panamaMonth, shiftMonth } from './calendar-format.js';
import { dayHeading, timeLabel } from './upcoming-format.js';

const PHASE = { draft: 'Borrador', ready: 'Lista', upcoming: 'Programada', live: 'En vivo', ended: 'Terminada' };
const MAX_DOTS = 3;
const KIND = { view: 'Ver una pieza', sell: 'Vender una pieza' };
const APPT_STATUS = { requested: 'Por confirmar', confirmed: 'Confirmada' };

function marks(cell) {
  const dots = [];
  for (let i = 0; i < cell.appts.confirmed; i++) dots.push('confirmed');
  for (let i = 0; i < cell.appts.requested; i++) dots.push('requested');
  const shown = dots.slice(0, MAX_DOTS).map((k) => el('i', { class: `cal-dot ${k}` }));
  if (dots.length > MAX_DOTS) shown.push(el('span', { class: 'cal-more' }, `+${dots.length - MAX_DOTS}`));
  return shown;
}

/**
 * `data` = { campaigns: [...] | null, appointments: [...] | null, now, loadAppointments }. Returns the node, or null when there is nothing a role may see.
 * Tapping a day opens its detail under the month: the campaigns of that day and, when `loadAppointments` is given (only for the roles that open Citas), the appointments
 * with hour, name and piece. Those rows are asked for once, the first time a day is tapped: the summary itself carries no names for the far days.
 */
export function createCalendar({ campaigns, appointments, now = Date.now(), loadAppointments = null }) {
  if (!campaigns && !appointments) return null;
  const todayMonth = panamaMonth(now);
  let shown = todayMonth;

  const label = el('h3', { class: 'cal-month', 'aria-live': 'polite' });
  const prev = el('button', { class: 'btn cal-nav', type: 'button', 'aria-label': T.prev }, '‹');
  const next = el('button', { class: 'btn cal-nav', type: 'button', 'aria-label': T.next }, '›');
  const gridHost = el('div', { class: 'cal-host' });
  const listHost = el('div', { class: 'cal-list' });
  const detailHost = el('div', { class: 'cal-detail', 'aria-live': 'polite' });
  let selected = null; // the panamaDay of the tapped day
  let rows = null; // the full appointments, once loaded
  let rowsError = null;
  let loading = false;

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
      return el('td', { class: `cal-c${cell.today ? ' today' : ''}${cell.key === selected ? ' sel' : ''}`, ...(cell.today ? { 'aria-current': 'date' } : {}) },
        el('button', { type: 'button', class: 'cal-day', title: text || null, 'aria-label': text, 'aria-pressed': cell.key === selected ? 'true' : 'false', onclick: () => pick(cell.key) },
          el('span', { class: 'cal-n' }, String(cell.day)),
          el('span', { class: 'cal-marks' }, ...marks(cell))),
        cell.campaigns.length ? el('span', { class: `cal-bar ${cell.campaigns[0].edge}` }) : null);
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
  function drawDetail() {
    if (selected == null) return detailHost.replaceChildren(el('p', { class: 'muted small' }, T.hint));
    const d = dayDetail(selected, { campaigns: campaigns || [], appointments: rows || appointments || [] });
    const parts = [el('h4', { class: 'cal-dh' }, dayHeading(selected, now))];
    for (const c of d.campaigns) parts.push(el('p', { class: 'cal-camp' }, el('strong', {}, c.title), ' ', el('span', { class: 'badge' }, PHASE[c.phase] || c.phase), el('span', { class: 'muted small' }, EDGE_TEXT[c.edge])));
    if (rows) {
      parts.push(...d.appts.map((a) => el('p', { class: 'cal-ap' }, el('span', { class: 'cal-ap-t' }, timeLabel(a.slotStart)),
        el('span', {}, el('b', {}, a.name), ` · ${KIND[a.kind] || a.kind}${a.piece ? ` · ${a.piece}` : ''}`), el('span', { class: `badge ${a.status === 'requested' ? 'warn' : ''}` }, APPT_STATUS[a.status]))));
    } else if (d.appts.length || appointments) {
      if (loading) parts.push(el('p', { class: 'muted small' }, T.loading));
      else if (rowsError) parts.push(el('p', { class: 'notice error' }, rowsError));
      else if (d.appts.length) parts.push(el('p', { class: 'small' }, `${d.appts.length} ${d.appts.length === 1 ? 'cita' : 'citas'}`));
    }
    if (!d.campaigns.length && !d.appts.length) parts.push(el('p', { class: 'muted small' }, T.nothing));
    detailHost.replaceChildren(...parts);
  }

  async function pick(key) {
    selected = selected === key ? null : key;
    draw();
    drawDetail();
    if (selected != null && loadAppointments && !rows && !loading) {
      loading = true; rowsError = null; drawDetail();
      try { rows = await loadAppointments(); } catch (err) { rowsError = err.message; }
      loading = false;
      drawDetail();
    }
  }
  prev.addEventListener('click', () => { shown = shiftMonth(shown, -1); selected = null; draw(); drawDetail(); });
  next.addEventListener('click', () => { shown = shiftMonth(shown, 1); selected = null; draw(); drawDetail(); });
  draw();
  drawDetail();

  const legend = el('ul', { class: 'cal-legend' },
    campaigns ? el('li', {}, el('span', { class: 'cal-bar mid key' }), T.legendCampaign) : null,
    appointments ? el('li', {}, el('i', { class: 'cal-dot confirmed' }), T.legendConfirmed) : null,
    appointments ? el('li', {}, el('i', { class: 'cal-dot requested' }), T.legendRequested) : null);

  return el('section', { class: 'ag-cal', 'aria-label': T.title },
    el('div', { class: 'cal-head' }, prev, label, next), gridHost, legend, detailHost, listHost);
}
