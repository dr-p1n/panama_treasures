// Escritorio: the landing screen, laid out like the Verite dashboard: "Revisar ASAP" across the top, then one box per subject, all the same size
// (citas, calendario, ventas del mes, ventas, inventario, campañas). Each box shows the few things that matter and a "Ver todo →" into its screen.
// The full table by brand stays, folded underneath. Only real data.
// Texts are Spanish DRAFTS until approved.
import { api, el } from './dom.js';
import { createCalendar } from './calendar.js';
import { createUpcoming } from './upcoming.js';
import { createSalesDesk } from './sales-desk.js';
import { createPublishBar } from './publish-bar.js';
import { whenPanama } from './campaigns-format.js';
import { box, brandChart, salesChart } from './charts.js';
import { brandRows, brandSummary } from './charts-format.js';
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
  const inventory = box('Inventario', more('inventory'),
    el('p', { class: 'muted small' }, brandSummary(watchRows)),
    watchRows.length || jewelRow.length ? el('ul', { class: 'bd-rows' }, [...watchRows.slice(0, 4), ...jewelRow].map((r) =>
      el('li', {}, el('span', {}, r.brand), el('span', { class: 'muted' }, `${r.unsold} sin vender`)))) : null,
    newNote ? el('p', { class: 'muted small' }, newNote) : null);

  // The full table by brand: nothing is lost, it just no longer pushes everything else down.
  const fold = watchRows.length || jewelRow.length
    ? el('details', { class: 'bd-fold' }, el('summary', {}, 'Todas las marcas ↓'),
      brandChart(s.charts?.brands || [], { title: 'Inventario por marca', extraRows: jewelRow }))
    : null;

  body.replaceChildren(el('div', { class: 'bd' },
    attention,
    citas,
    calendar ? box('Calendario', null, calendar) : null,
    s.charts ? salesChart(s.charts.sold) : null, // the graph: only when the API sent it
    s.sales ? createSalesDesk(s.sales, { openReport: can('sales-report') ? () => go('sales-report') : null }) : null, // owner only: the API sends it to nobody else
    inventory,
    campaigns,
    fold));
}
