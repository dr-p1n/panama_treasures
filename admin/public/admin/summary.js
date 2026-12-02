// Escritorio: the landing screen, a board of boxes (like a project-management dashboard): four figures on top, then what needs attention and the
// campaign, then the sales graph and the inventory table, then every brand. Only real data; each box has its own button when there is somewhere to go.
// Texts are Spanish DRAFTS until approved.
import { api, el } from './dom.js';
import { whenPanama } from './campaigns-format.js';
import { createPublishBar } from './publish-bar.js';
import { box, brandChart, salesChart } from './charts.js';
import { monthName, salesFigures, unsoldTotals } from './charts-format.js';
import { SUMMARY_TEXT as T, attentionRows, campaignHeading } from './summary-format.js';

const PHASE = { draft: 'Borrador', ready: 'Lista', upcoming: 'Programada', live: 'En vivo', ended: 'Terminada', archived: 'Archivada' };

/** One figure of the top row: a label, the number, and a line under it. */
const tile = (label, n, foot) => el('section', { class: 'bd-box bd-kpi' }, el('p', { class: 'bd-kpi-l' }, label), el('p', { class: 'bd-kpi-n' }, String(n)), foot ? el('p', { class: 'muted small' }, foot) : null);
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

export async function renderSummary(body, me, go) {
  body.replaceChildren(el('p', { class: 'muted' }, 'Cargando…'));
  let s;
  try { s = await api('/admin/api/summary'); } catch (err) { return body.replaceChildren(el('p', { class: 'notice error' }, err.message)); }

  const can = (tab) => me.tabs.includes(tab);
  const goBtn = (label, tab, primary) => (can(tab) ? el('button', { class: primary ? 'btn primary' : 'btn', type: 'button', onclick: () => go(tab) }, label) : null);
  const inv = s.inventory;
  const jw = s.jewelry;
  const hasJewelry = jw && (jw.available + jw.reserved + jw.sold) > 0;

  // ── the four figures ──
  const unsold = unsoldTotals(inv, jw);
  const soldAll = inv.sold + (jw?.sold || 0);
  const tiles = [
    tile('Sin vender hoy', unsold.total, `${plural(unsold.available, 'disponible', 'disponibles')} · ${plural(unsold.reserved, 'reservada', 'reservadas')}`),
    tile('Vendidas', soldAll, hasJewelry ? `Relojes ${inv.sold} · Joyas y gemas ${jw.sold}` : 'Relojes'),
  ];
  if (s.charts) {
    const f = salesFigures(s.charts.sold);
    tiles.push(
      tile(`Ventas en ${monthName(s.charts.sold.monthStart)}`, f.month, f.best ? `El mejor día: el ${f.best.day}, con ${f.best.n}` : 'Ninguna todavía'),
      tile('Ventas hoy', f.today, f.today ? 'Piezas marcadas hoy' : 'Hoy todavía no se ha vendido nada'));
  }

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
  const attention = box(T.title, waiting ? el('span', { class: 'badge count' }, String(waiting)) : null, att.children.length ? att : el('p', { class: 'muted' }, T.allClear));

  // ── the campaign ──
  const camp = s.campaigns;
  const latest = camp?.latest;
  const campaign = camp ? box(latest ? campaignHeading(latest.phase) : 'Campañas', goBtn(latest ? 'Ver campaña' : 'Crear campaña', 'campaigns', false),
    latest ? el('p', {}, el('strong', {}, latest.title), ' ', el('span', { class: 'badge' }, PHASE[latest.phase] || latest.phase)) : el('p', { class: 'muted' }, T.campaignNone),
    latest && latest.endsAt && (latest.phase === 'live' || latest.phase === 'upcoming')
      ? el('p', { class: 'muted small' }, `${latest.phase === 'live' ? 'Termina' : 'Empieza'}: ${whenPanama(latest.phase === 'live' ? latest.endsAt : latest.startsAt)}`) : null) : null;

  // ── the inventory, as a small table: a row per state, a column per catalog ──
  const row = (label, key, strong) => el('tr', {}, el('th', { scope: 'row' }, label), el('td', {}, String(inv[key])), hasJewelry ? el('td', {}, String(jw[key])) : null,
    hasJewelry ? el('td', { class: strong ? 'ch-strong' : '' }, String(inv[key] + jw[key])) : null);
  const inventory = box('Inventario', goBtn('Abrir inventario', 'inventory', false),
    el('table', { class: 'ch-t' },
      el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, ''), el('th', { scope: 'col' }, 'Relojes'), hasJewelry ? el('th', { scope: 'col' }, 'Joyas y gemas') : null, hasJewelry ? el('th', { scope: 'col' }, 'Total') : null)),
      el('tbody', {}, row('Disponibles', 'available'), row('Reservadas', 'reserved'), row('Vendidas', 'sold'))),
    inv.newPieces.length ? el('p', { class: 'muted small' }, `Piezas nuevas en 14 días: ${inv.newPieces.length}${inv.newPieces.some((p) => !p.hasPhoto) ? ` (${inv.newPieces.filter((p) => !p.hasPhoto).length} sin foto)` : ''}.`) : null);

  // Two columns on a wide screen (a stack of boxes in each, so no box is stretched over empty space); the figures sit on top of both.
  body.replaceChildren(el('div', { class: 'bd' },
    ...tiles,
    el('div', { class: 'bd-8 bd-col' }, attention, s.charts ? salesChart(s.charts.sold) : null), // the graphs: only when the API sent them
    el('div', { class: 'bd-4 bd-col' }, campaign, inventory),
    s.charts ? el('div', { class: 'bd-12' }, brandChart(s.charts.brands)) : null));
}
