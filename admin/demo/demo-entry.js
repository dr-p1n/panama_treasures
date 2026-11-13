// Demo entry: install the in-browser API, mount the real admin, and add a small bar to switch role / reset.
import { installDemo, getRole, setRole, resetDemo } from './fake-backend.js';
import { boot } from '../public/admin/admin.js';
import { el } from '../public/admin/dom.js';
import { renderCatalog } from './catalog-tab.js';

globalThis.__PT_PREVIEW_TABS__ = { photos: renderCatalog };

installDemo(window.__PT_DEMO_DATA__);

const ROLES = [['owner', 'Propietario'], ['editor', 'Editor'], ['sales', 'Ventas']];
const NOTE = {
  owner: 'Ve todo: inventario, contenido, catálogo y Consultas y VIP group.',
  editor: 'Inventario, contenido y catálogo. No ve Consultas y VIP group.',
  sales: 'Inventario (estado, precio, caja, papeles) y Consultas y VIP group. No edita textos ni fichas técnicas.',
};

const note = el('p', { class: 'demo-note small' });
const group = el('div', { class: 'demo-roles', role: 'group', 'aria-label': 'Ver como' },
  ROLES.map(([v, l]) => el('button', { type: 'button', class: 'chip', 'data-role': v, onclick: () => pick(v) }, l)));

function pick(r) {
  setRole(r);
  for (const b of group.children) b.setAttribute('aria-pressed', String(b.dataset.role === r));
  note.textContent = NOTE[r];
  boot();
}

const bar = el('aside', { class: 'demo-bar', 'aria-label': 'Vista previa' },
  el('p', { class: 'demo-title' }, 'Vista previa interactiva'),
  el('p', { class: 'small muted' }, 'Datos de muestra del catálogo. Los cambios viven solo en esta pestaña: nada se guarda ni se publica en el sitio. Catálogo (fotos) es una vista previa parcial; Consultas y VIP group todavía no está construido.'),
  el('div', { class: 'demo-row' },
    el('span', { class: 'small muted' }, 'Ver como:'),
    group,
    el('button', { type: 'button', class: 'link', onclick: () => { resetDemo(); boot(); } }, 'Restablecer datos')),
  note);

document.body.prepend(bar);
pick(getRole());
