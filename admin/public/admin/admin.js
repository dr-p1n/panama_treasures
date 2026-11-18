// Panama Treasures admin shell. Vanilla JS, no build. Everything shown is Spanish.
import { api, el } from './dom.js';
import { renderAppointments } from './appointments.js';
import { renderCampaigns } from './campaigns.js';
import { renderContent } from './content.js';
import { renderInventory } from './inventory.js';
import { renderVip } from './vip.js';
import { confirmLeave, setDirty } from './guard.js';

const TAB_LABEL = { inventory: 'Inventario', content: 'Contenido', campaigns: 'Campañas', photos: 'Catálogo', leads: 'Citas', vip: 'VIP' };
const BUILT = new Set(['inventory', 'content', 'campaigns', 'photos', 'leads', 'vip']); // every other tab says "en construcción" instead of pretending

const app = document.getElementById('app');
const PREVIEW = new Proxy({}, { get: (_, tab) => globalThis.__PT_PREVIEW_TABS__?.[tab] }); // read lazily; empty in production

function render(me) {
  const body = el('div', { class: 'tab-body' });
  const tabs = el('ul', { class: 'tabs' });
  let current = me.tabs[0];

  function show(tab) {
    if (tab !== current && !confirmLeave()) return;
    setDirty(false);
    current = tab;
    for (const b of tabs.querySelectorAll('button')) b.setAttribute('aria-current', b.dataset.tab === tab ? 'page' : 'false');
    if (tab === 'inventory') return renderInventory(body, me);
    if (tab === 'content') return renderContent(body);
    if (tab === 'campaigns') return renderCampaigns(body);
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

  for (const t of me.tabs) {
    tabs.append(el('li', {}, el('button', {
      class: 'tab', type: 'button', 'data-tab': t, 'aria-current': t === current ? 'page' : 'false', onclick: () => show(t),
    }, TAB_LABEL[t] || t, BUILT.has(t) ? null : el('span', { class: 'soon' }, PREVIEW[t] ? 'vista previa' : 'en construcción'))));
  }

  // append(null) would write the text "null", so absent parts are filtered out first.
  app.replaceChildren(...[
    el('header', { class: 'bar' },
      el('h1', {}, 'Panama Treasures · Panel'),
      el('div', { class: 'who' }, el('strong', {}, me.email), ` · ${me.roleLabel}`)),
    me.dev ? el('p', { class: 'notice' }, 'Modo local: sin Cloudflare Access.') : null,
    tabs,
    body,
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
