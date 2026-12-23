// Escritorio: the landing screen, ranked: "Revisar ASAP" across the top, then the three boxes that matter most (ventas, citas, inventario).
// The rest (calendario, ventas del mes, campañas, the table by brand) waits behind "Ver más". Each box has a "Ver todo →" into its screen. Only real data.
// Texts are Spanish DRAFTS until approved.
import { api, el } from './dom.js';
import { createCalendar } from './calendar.js';
import { createUpcoming } from './upcoming.js';
import { createSalesDesk } from './sales-desk.js';
import { createPublishBar } from './publish-bar.js';
import { whenPanama } from './campaigns-format.js';
import { catalogWindow } from './catalog-window.js';
import { box, brandChart, salesChart } from './charts.js';
import { brandRows } from './charts-format.js';
import { SUMMARY_TEXT as T, attentionRows, campaignHeading } from './summary-format.js';


export async function renderSummary(body, me, go) {
  body.replaceChildren(el('p', { class: 'muted' }, 'Cargando…'));
  let s;
  try { s = await api('/admin/api/summary'); } catch (err) { return body.replaceChildren(el('p', { class: 'notice error' }, err.message)); }

  const can = (tab) => me.tabs.includes(tab);
  const goBtn = (label, tab, primary) => (can(tab) ? el('button', { class: primary ? 'btn primary' : 'btn', type: 'button', onclick: () => go(tab) }, label) : null);
  const more = (tab, label = 'Ver todo →') => (can(tab) ? el('button', { class: 'bd-link', type: 'button', onclick: () => go(tab) }, label) : null);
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

  // ── what needs attention: the whole first row ──
  const calendar = createCalendar({ campaigns: s.campaigns ? s.campaigns.list || [] : null, appointments: s.appointments?.calendar || null, now: s.now,
    loadAppointments: can('leads') ? async () => (await api('/admin/api/leads/appointments')).appointments : null });
  const attention = box(T.title, waiting ? el('span', { class: 'badge count' }, String(waiting)) : null,
    att.children.length ? att : el('p', { class: 'muted' }, T.allClear));
  attention.classList.add('bd-wide');

  // ── one box per subject ──
  const upcoming = createUpcoming(s.appointments?.next ?? null, { now: s.now });
  const citas = upcoming ? box('Citas · 2 semanas', more('leads'), upcoming) : null;

  const camp = s.campaigns;
  const latest = camp?.latest;
  const campaigns = camp ? box('Campañas', more('campaigns'),
    latest
      ? el('div', {}, el('p', { class: 'muted small' }, campaignHeading(latest.phase)), el('p', {}, el('strong', {}, latest.title)),
        el('p', { class: 'muted small' }, `${whenPanama(latest.startsAt)} → ${whenPanama(latest.endsAt)}`))
      : el('p', { class: 'muted' }, T.campaignNone),
    latest ? null : goBtn('Crear campaña', 'campaigns', false)) : null;

  const watchRows = brandRows(s.charts?.brands || []);
  const jewelRow = hasJewelry ? [{ brand: 'Joyas y gemas', available: jw.available, reserved: jw.reserved, sold: jw.sold, unsold: jw.available + jw.reserved, total: jw.available + jw.reserved + jw.sold }] : [];
  const newNote = inv.newPieces.length ? `Piezas nuevas en 14 días: ${inv.newPieces.length}${inv.newPieces.some((p) => !p.hasPhoto) ? ` (${inv.newPieces.filter((p) => !p.hasPhoto).length} sin foto)` : ''}.` : null;
  const unsold = watchRows.reduce((t, r) => t + r.unsold, 0);
  const sold = watchRows.reduce((t, r) => t + r.sold, 0);
  const inventory = box('Inventario', more('inventory'),
    el('p', { class: 'muted small' }, watchRows.length ? `Relojes: ${unsold} sin vender · ${sold} vendidos` : 'Todavía no hay relojes para mostrar.'),
    watchRows.length || jewelRow.length ? el('ul', { class: 'bd-rows' }, [...watchRows.slice(0, 3), ...jewelRow].map((r) =>
      el('li', {}, el('span', {}, r.brand), el('span', { class: 'muted' }, `${r.unsold} sin vender`)))) : null,
    newNote ? el('p', { class: 'muted small' }, newNote) : null);

  // Money: the owner's table (the API sends it to nobody else); for everyone else, the month's graph.
  const money = s.sales ? createSalesDesk(s.sales, { openReport: can('sales-report') ? () => go('sales-report') : null }) : null;
  const month = s.charts ? salesChart(s.charts.sold) : null; // the graph: only when the API sent it

  // Behind "Ver más": nothing is lost, it just no longer competes with the priorities.
  const rest = [
    calendar ? box('Calendario', null, calendar) : null,
    money ? month : null,
    campaigns,
    watchRows.length || jewelRow.length ? brandChart(s.charts?.brands || [], { title: 'Inventario por marca', extraRows: jewelRow }) : null,
  ].filter(Boolean);
  if (rest.length && watchRows.length + jewelRow.length) rest.at(-1).classList.add('bd-wide');

  body.replaceChildren(el('div', { class: 'bd' },
    attention,
    money || month,
    citas,
    inventory,
    s.privateCatalog && can('private-menu') ? catalogWindow(s.privateCatalog, () => go('private-menu')) : null,
    rest.length ? el('details', { class: 'bd-fold' }, el('summary', {}, 'Ver más ↓'), el('div', { class: 'bd' }, rest)) : null));
}
