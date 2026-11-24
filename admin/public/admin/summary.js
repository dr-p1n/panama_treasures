// Resumen: the landing screen. Four blocks, only real data. A block with no source says "Sin conectar" and why.
import { api, el } from './dom.js';
import { formatMoney, formatWhen } from './format.js';

const PHASE = { draft: 'Borrador', ready: 'Lista', upcoming: 'Programada', live: 'En vivo', ended: 'Terminada', archived: 'Archivada' };

const block = (title, ...children) => el('section', { class: 'card sum-card' }, el('h2', {}, title), ...children);
const stat = (n, label) => el('div', { class: 'stat' }, el('strong', {}, String(n)), el('span', { class: 'muted' }, label));
const off = (text) => el('p', { class: 'muted' }, text);

export async function renderSummary(body, me, go) {
  body.replaceChildren(el('p', { class: 'muted' }, 'Cargando…'));
  let s;
  try { s = await api('/admin/api/summary'); } catch (err) { return body.replaceChildren(el('p', { class: 'notice error' }, err.message)); }

  const can = (tab) => me.tabs.includes(tab);
  const goBtn = (label, tab, primary) => (can(tab) ? el('button', { class: primary ? 'btn primary' : 'btn', type: 'button', onclick: () => go(tab) }, label) : null);
  const inv = s.inventory;

  const visits = block('Visitas de la semana',
    el('p', { class: 'badge' }, 'Sin conectar'),
    off('Todavía no hay una fuente de visitas conectada al panel, así que no se muestra ninguna cifra. Cuando se conecte, aquí irá el total de la semana y la comparación con la anterior.'));

  const inventory = block('Inventario nuevo',
    el('div', { class: 'stats' }, stat(inv.available, 'Disponibles'), stat(inv.reserved, 'Reservadas'), stat(inv.sold, 'Vendidas')),
    inv.unpublished ? el('p', { class: 'banner warn' }, 'Hay cambios sin publicar en el sitio.') : null,
    el('h4', {}, 'Piezas nuevas (últimos 14 días)'),
    inv.newPieces.length
      ? el('ul', { class: 'sum-list' }, ...inv.newPieces.map((p) => el('li', {},
        el('span', {}, `${p.id.toUpperCase()} · ${p.title}`),
        el('span', { class: 'muted small' }, `${formatMoney(p.priceUsd)} · ${formatWhen(p.createdAt)}`),
        p.hasPhoto ? null : el('span', { class: 'badge off' }, 'sin foto'))))
      : off('No se dio de alta ninguna pieza en los últimos 14 días.'),
    el('div', { class: 'row' }, goBtn('Revisar inventario', 'inventory', true)));

  const jw = s.jewelry;
  const jewelryBlock = jw && (jw.available + jw.reserved + jw.sold + jw.newPieces.length) ? block('Joyas y gemas',
    el('div', { class: 'stats' }, stat(jw.available, 'Disponibles'), stat(jw.reserved, 'Reservadas'), stat(jw.sold, 'Vendidas')),
    el('h4', {}, 'Piezas nuevas (últimos 14 días)'),
    jw.newPieces.length
      ? el('ul', { class: 'sum-list' }, ...jw.newPieces.map((p) => el('li', {},
        el('span', {}, `${p.id.toUpperCase()} · ${p.title}`),
        el('span', { class: 'muted small' }, `${formatMoney(p.priceUsd)} · ${formatWhen(p.createdAt)}`),
        p.hasPhoto ? null : el('span', { class: 'badge off' }, 'sin foto'))))
      : off('No se dio de alta ninguna joya ni gema en los últimos 14 días.'),
    el('div', { class: 'row' }, goBtn('Revisar joyas y gemas', 'jewelry', true))) : null;

  const dr = s.drafts;
  const drafts = dr && dr.pending ? block('Piezas por aprobar',
    el('div', { class: 'stats' }, stat(dr.pending, dr.pending === 1 ? 'Esperando aprobación' : 'Esperando aprobación')),
    off(me.role === 'owner' ? 'Estas piezas todavía no están en el catálogo ni en el sitio: solo usted puede aprobarlas.' : 'Estas piezas esperan que un propietario las apruebe.'),
    el('div', { class: 'row' }, goBtn(me.role === 'owner' ? 'Revisar y aprobar' : 'Ver la lista', 'drafts', true))) : null;

  const jd = s.jewelryDrafts;
  const jewelryDrafts = jd && jd.pending ? block('Joyas por aprobar',
    el('div', { class: 'stats' }, stat(jd.pending, 'Esperando aprobación')),
    off(me.role === 'owner' ? 'Estas joyas y gemas todavía no están en el catálogo: solo usted puede aprobarlas.' : 'Estas joyas y gemas esperan que un propietario las apruebe.'),
    el('div', { class: 'row' }, goBtn(me.role === 'owner' ? 'Revisar y aprobar' : 'Ver la lista', 'jewelry-drafts', true))) : null;

  const gemDrafts = jd && jd.gems ? block('Gemas por aprobar',
    el('div', { class: 'stats' }, stat(jd.gems, 'Esperando aprobación')),
    off(me.role === 'owner' ? 'Estas gemas todavía no están en el catálogo: solo usted puede aprobarlas.' : 'Estas gemas esperan que un propietario las apruebe.'),
    el('div', { class: 'row' }, goBtn(me.role === 'owner' ? 'Revisar y aprobar' : 'Ver la lista', 'gem-drafts', true))) : null;

  const pu = s.purchases;
  const purchases = pu ? block('Compras por revisar',
    el('div', { class: 'stats' }, stat(pu.requested, 'Por responder'), stat(pu.upcoming, 'Citas próximas'), stat(pu.unquoted, 'Sin cotizar')),
    pu.next.length
      ? el('ul', { class: 'sum-list' }, ...pu.next.map((p) => el('li', {},
        el('span', {}, p.piece || 'Pieza sin describir'),
        el('span', { class: 'muted small' }, formatWhen(p.slotStart)),
        el('span', { class: p.status === 'requested' ? 'badge warn' : 'badge' }, p.status === 'requested' ? 'por responder' : (p.quoted ? 'cotizada' : 'sin cotizar')))))
      : off('No hay solicitudes de venta abiertas.'),
    el('div', { class: 'row' }, goBtn('Revisar compras', 'leads', true))) : null;

  const camp = s.campaigns;
  const campaigns = camp ? block('Próxima campaña',
    camp.latest
      ? el('p', {}, el('strong', {}, camp.latest.title), ' ', el('span', { class: 'badge' }, PHASE[camp.latest.phase] || camp.latest.phase))
      : off('Todavía no hay campañas.'),
    el('div', { class: 'row' }, goBtn('Crear próxima campaña', 'campaigns', true))) : null;

  const prospects = block('Prospectos de Quilate y Buril',
    el('p', { class: 'badge' }, 'Sin conectar'),
    off('Quilate y Buril hoy son demos: no guardan prospectos todavía, así que no hay nada que revisar aquí. Cuando estén en vivo, sus solicitudes llegarán a este bloque.'));

  body.replaceChildren(el('div', { class: 'sum-grid' }, ...[drafts, jewelryDrafts, gemDrafts, inventory, jewelryBlock, purchases, campaigns, visits, prospects].filter(Boolean)));
}
