// Resumen: the landing screen. First what needs attention (a count and one button each), then Inventario and the campaign. Only real data.
import { api, el } from './dom.js';
import { formatMoney } from './format.js';
import { whenPanama } from './campaigns-format.js';
import { createPublishBar } from './publish-bar.js';
import { brandChart, salesChart } from './charts.js';
import { unsoldTotals } from './charts-format.js';
import { SUMMARY_TEXT as T, attentionRows, campaignHeading } from './summary-format.js';

const PHASE = { draft: 'Borrador', ready: 'Lista', upcoming: 'Programada', live: 'En vivo', ended: 'Terminada', archived: 'Archivada' };

const block = (title, ...children) => el('section', { class: 'card sum-card' }, el('h2', {}, title), ...children);
const stat = (n, label) => el('div', { class: 'stat' }, el('strong', {}, String(n)), el('span', { class: 'muted' }, label));

export async function renderSummary(body, me, go) {
  body.replaceChildren(el('p', { class: 'muted' }, 'Cargando…'));
  let s;
  try { s = await api('/admin/api/summary'); } catch (err) { return body.replaceChildren(el('p', { class: 'notice error' }, err.message)); }

  const can = (tab) => me.tabs.includes(tab);
  const goBtn = (label, tab, primary) => (can(tab) ? el('button', { class: primary ? 'btn primary' : 'btn', type: 'button', onclick: () => go(tab) }, label) : null);
  const inv = s.inventory;

  // ── what needs attention ──
  const att = el('div', { class: 'att' });
  for (const r of attentionRows(s, me)) {
    att.append(el('div', { class: 'att-row' },
      el('p', { class: 't' }, el('b', {}, String(r.count)), r.text),
      r.button ? goBtn(r.button.label, r.button.tab, r.button.primary) : null));
  }
  let publishRow = null;
  if (inv.unpublished) {
    // The same bar Inventario uses, so "Revisar y publicar" opens the same confirmation dialog from here.
    const bar = createPublishBar();
    publishRow = bar.node;
    api('/admin/api/publish').then((st) => bar.set(st)).catch(() => bar.markChanged());
    att.append(publishRow);
  }
  const nothing = !att.children.length;

  // ── Inventario ──
  const jw = s.jewelry;
  const inventory = block('Inventario',
    el('div', { class: 'stats' }, stat(inv.available, 'Disponibles'), stat(inv.reserved, 'Reservadas'), stat(inv.sold, 'Vendidas')),
    jw && (jw.available + jw.reserved + jw.sold) ? el('p', { class: 'muted small' }, `Joyas y gemas: ${jw.available} disponibles, ${jw.reserved} reservadas, ${jw.sold} vendidas.`) : null,
    inv.newPieces.length ? el('p', { class: 'muted small' }, `Piezas nuevas en 14 días: ${inv.newPieces.length}${inv.newPieces.some((p) => !p.hasPhoto) ? ` (${inv.newPieces.filter((p) => !p.hasPhoto).length} sin foto)` : ''}.`) : null,
    el('div', { class: 'row' }, goBtn('Abrir inventario', 'inventory', false)));

  // ── the campaign ──
  const camp = s.campaigns;
  const latest = camp?.latest;
  const campaigns = camp ? block(latest ? campaignHeading(latest.phase) : 'Campañas',
    latest
      ? el('p', {}, el('strong', {}, latest.title), ' ', el('span', { class: 'badge' }, PHASE[latest.phase] || latest.phase))
      : el('p', { class: 'muted' }, T.campaignNone),
    latest && latest.endsAt && (latest.phase === 'live' || latest.phase === 'upcoming') ? el('p', { class: 'muted small' }, `${latest.phase === 'live' ? 'Termina' : 'Empieza'}: ${whenPanama(latest.phase === 'live' ? latest.endsAt : latest.startsAt)}`) : null,
    el('div', { class: 'row' }, goBtn(latest ? 'Ver campaña' : 'Crear campaña', 'campaigns', false))) : null;

  body.replaceChildren(...[
    el('h2', { class: 'att-h' }, T.title),
    nothing ? el('p', { class: 'muted' }, T.allClear) : att,
    el('div', { class: 'sum-grid' }, ...[inventory, campaigns].filter(Boolean)),
    s.charts ? el('div', { class: 'sum-grid' }, salesChart(s.charts.sold, unsoldTotals(inv, s.jewelry)), brandChart(s.charts.brands)) : null, // the charts: only when the API sent them
  ].filter(Boolean));
}
