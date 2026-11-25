// Panama Treasures admin shell. Vanilla JS, no build. Everything shown is Spanish.
import { api, el } from './dom.js';
import { renderAppointments } from './appointments.js';
import { renderCampaigns } from './campaigns.js';
import { renderContent } from './content.js';
import { renderDrafts } from './drafts.js';
import { renderInventory } from './inventory.js';
import { renderJewelry } from './jewelry.js';
import { renderJewelryDrafts } from './jewelry-drafts.js';
import { renderPipeline } from './pipeline.js';
import { renderVip } from './vip.js';
import { renderSummary } from './summary.js';
import { confirmLeave, setDirty } from './guard.js';

const TAB_LABEL = { summary: 'Resumen', inventory: 'Inventario', jewelry: 'Joyas y gemas', drafts: 'Por aprobar', 'jewelry-drafts': 'Joyas por aprobar', 'gem-drafts': 'Gemas por aprobar', content: 'Contenido', campaigns: 'Campañas', pipeline: 'Próximamente', photos: 'Fotos', leads: 'Citas', vip: 'VIP' };
// The workstation groups screens by the job they do. A tab the role does not have is simply not drawn;
// a group left empty disappears; a tab no group names lands in "Otros" so nothing is ever hidden by mistake.
const GROUPS = [
  { label: 'General', tabs: ['summary'] },
  { label: 'Operación', tabs: ['inventory', 'jewelry', 'drafts', 'jewelry-drafts', 'gem-drafts', 'photos'] },
  { label: 'Clientes', tabs: ['leads', 'vip'] },
  { label: 'Marketing', tabs: ['campaigns', 'pipeline'] },
  { label: 'Sitio web', tabs: ['content'] },
];
const groupOf = (tab) => (GROUPS.find((g) => g.tabs.includes(tab)) || { label: 'Otros' }).label;
const BUILT = new Set(['summary', 'inventory', 'jewelry', 'drafts', 'jewelry-drafts', 'gem-drafts', 'content', 'campaigns', 'pipeline', 'photos', 'leads', 'vip']); // every other tab says "en construcción" instead of pretending

const app = document.getElementById('app');
const PREVIEW = new Proxy({}, { get: (_, tab) => globalThis.__PT_PREVIEW_TABS__?.[tab] }); // read lazily; empty in production

function render(me) {
  const body = el('div', { class: 'tab-body' });
  const crumb = el('h2', { class: 'crumb' });
  const nav = el('nav', { class: 'nav', 'aria-label': 'Secciones del panel' });
  const fromHash = decodeURIComponent(location.hash.replace(/^#\/?/, ''));
  let current = me.tabs.includes(fromHash) ? fromHash : me.tabs[0];

  function show(tab) {
    if (tab !== current && !confirmLeave()) return;
    setDirty(false);
    current = tab;
    for (const b of nav.querySelectorAll('button')) b.setAttribute('aria-current', b.dataset.tab === tab ? 'page' : 'false');
    crumb.textContent = `${groupOf(tab)} / ${TAB_LABEL[tab] || tab}`;
    try { history.replaceState(null, '', `#/${tab}`); } catch { /* the preview iframe may forbid it */ }
    body.scrollTop = 0;
    if (tab === 'summary') return renderSummary(body, me, show);
    if (tab === 'inventory') return renderInventory(body, me);
    if (tab === 'jewelry') return renderJewelry(body, me);
    if (tab === 'drafts') return renderDrafts(body, me);
    if (tab === 'jewelry-drafts') return renderJewelryDrafts(body, me, 'jewelry');
    if (tab === 'gem-drafts') return renderJewelryDrafts(body, me, 'gem');
    if (tab === 'content') return renderContent(body);
    if (tab === 'campaigns') return renderCampaigns(body);
    if (tab === 'pipeline') return renderPipeline(body, me, show);
    if (tab === 'leads') return renderAppointments(body);
    if (tab === 'vip') return renderVip(body);
    if (tab === 'photos') return body.replaceChildren(el('section', { class: 'card' },
      el('h2', {}, 'Fotos del catálogo'),
      el('p', { class: 'muted' }, 'Las fotos de cada reloj se ven y se cambian en Inventario: abra la pieza con Editar, sección Foto. Para un reloj nuevo, use Nueva pieza.')));
    if (PREVIEW[tab]) return PREVIEW[tab](body, me); // only the static demo registers any (see admin/demo)
    body.replaceChildren(el('section', { class: 'card' },
      el('h2', {}, 'En construcción'),
      el('p', { class: 'muted' }, `${TAB_LABEL[tab] || tab} todavía no se puede usar desde aquí.`)));
  }

  const labels = [...GROUPS.map((g) => g.label), 'Otros'];
  for (const label of labels) {
    const inGroup = me.tabs.filter((t) => groupOf(t) === label);
    if (!inGroup.length) continue;
    const list = el('ul', { class: 'tabs' });
    for (const t of inGroup) {
      list.append(el('li', {}, el('button', {
        class: 'tab', type: 'button', 'data-tab': t, 'aria-current': t === current ? 'page' : 'false', onclick: () => show(t),
      }, TAB_LABEL[t] || t, BUILT.has(t) ? null : el('span', { class: 'soon' }, PREVIEW[t] ? 'vista previa' : 'en construcción'))));
    }
    nav.append(el('div', { class: 'nav-group' }, el('p', { class: 'nav-label' }, label), list));
  }

  // append(null) would write the text "null", so absent parts are filtered out first.
  app.className = 'app ws';
  app.replaceChildren(...[
    el('aside', { class: 'side' },
      el('div', { class: 'brand' }, el('h1', {}, 'Panama Treasures'), el('p', { class: 'brand-sub' }, 'Panel del equipo')),
      nav,
      el('div', { class: 'who' }, el('strong', {}, me.email), el('span', { class: 'role' }, me.roleLabel))),
    el('main', { class: 'main' },
      el('header', { class: 'topbar' }, crumb, me.dev ? el('span', { class: 'badge' }, 'Modo local') : null),
      body),
  ].filter(Boolean));
  if (current) show(current);
}

async function boot() {
  try {
    render(await api('/admin/api/me'));
  } catch (err) {
    app.replaceChildren(el('p', { class: 'notice error' }, err.message));
  }
}

// `boot` is exported only so the static demo (admin/demo) can redraw after switching role; the Worker never imports it.
export { boot };
if (!globalThis.__PT_DEMO__) boot();
