// Escritorio: the landing screen, a board of boxes (like a project-management dashboard): one box with what needs attention and the calendar, then the sales graph, then the inventory as one table (a row per brand). Only real data; each box has its own button
// when there is somewhere to go.
// Texts are Spanish DRAFTS until approved.
import { api, el } from './dom.js';
import { createCalendar } from './calendar.js';
import { createUpcoming } from './upcoming.js';
import { createPublishBar } from './publish-bar.js';
import { box, brandChart, salesChart } from './charts.js';
import { SUMMARY_TEXT as T, attentionRows } from './summary-format.js';
import { createSalesDesk } from './sales-desk.js';


export async function renderSummary(body, me, go) {
  body.replaceChildren(el('p', { class: 'muted' }, 'Cargando…'));
  let s;
  try { s = await api('/admin/api/summary'); } catch (err) { return body.replaceChildren(el('p', { class: 'notice error' }, err.message)); }

  const can = (tab) => me.tabs.includes(tab);
  const goBtn = (label, tab, primary) => (can(tab) ? el('button', { class: primary ? 'btn primary' : 'btn', type: 'button', onclick: () => go(tab) }, label) : null);
  const inv = s.inventory;
  const jw = s.jewelry;
  const hasJewelry = jw && (jw.available + jw.reserved + jw.sold) > 0;

  // ── what needs attention ──
  const att = el('div', { class: 'att' });
  for (const r of attentionRows(s, me)) {
    att.append(el('div', { class: 'att-row' },
      el('p', { class: 't' }, el('b', {}, String(r.count)), r.text),
      r.button ? goBtn(r.button.label, r.button.tab, r.button.primary) : null));
  }
  if (inv.unpublished) {
    // The same bar Inventario uses, so "Revisar y publicar" opens the same confirmation dialog from here.
    const bar = createPublishBar();
    api('/admin/api/publish').then((st) => bar.set(st)).catch(() => bar.markChanged());
    att.append(bar.node);
  }
  const waiting = attentionRows(s, me).reduce((t, r) => t + r.count, 0);

  // ── one box: what needs attention on one side, the calendar (campaign windows and appointments) on the other ──
  const camp = s.campaigns;
  const calendar = createCalendar({ campaigns: camp ? camp.list || [] : null, appointments: s.appointments?.calendar || null, now: s.now,
    loadAppointments: can('leads') ? async () => (await api('/admin/api/leads/appointments')).appointments : null });
  const attention = box(T.title, [waiting ? el('span', { class: 'badge count' }, String(waiting)) : null, camp ? goBtn(camp.latest ? 'Ver campañas' : 'Crear campaña', 'campaigns', false) : null],
    el('div', { class: `ag${calendar ? ' has-cal' : ''}` },
      el('div', { class: 'ag-att' }, att.children.length ? att : el('p', { class: 'muted' }, T.allClear), createUpcoming(s.appointments?.next ?? null, { now: s.now, openCitas: can('leads') ? () => go('leads') : null })),
      calendar));

  // ── the inventory: ONE table, a row per watch brand (each with its bar) and one for jewelry and gems, the totals at the bottom ──
  const newNote = inv.newPieces.length ? el('p', { class: 'muted small' }, `Piezas nuevas en 14 días: ${inv.newPieces.length}${inv.newPieces.some((p) => !p.hasPhoto) ? ` (${inv.newPieces.filter((p) => !p.hasPhoto).length} sin foto)` : ''}.`) : null;
  const jewelRow = hasJewelry ? [{ brand: 'Joyas y gemas', available: jw.available, reserved: jw.reserved, sold: jw.sold, unsold: jw.available + jw.reserved, total: jw.available + jw.reserved + jw.sold }] : [];
  const inventory = brandChart(s.charts?.brands || [], { title: 'Inventario', right: goBtn('Abrir inventario', 'inventory', false), extraRows: jewelRow, note: newNote });

  // Attention and calendar and the sales of the month sit side by side on a wide screen (stacked below 1280 px); the inventory (one table) is full width under them.
  body.replaceChildren(el('div', { class: 'bd' },
    el('div', { class: s.charts ? 'bd-6' : 'bd-12' }, attention),
    s.charts ? el('div', { class: 'bd-6' }, salesChart(s.charts.sold)) : null, // the graph: only when the API sent it
    s.sales ? el('div', { class: 'bd-12' }, createSalesDesk(s.sales, { openReport: can('sales-report') ? () => go('sales-report') : null })) : null, // owner only: the API sends it to nobody else
    el('div', { class: 'bd-12' }, inventory)));
}
