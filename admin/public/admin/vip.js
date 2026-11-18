// VIP: the invite-only menu. Two parts: Invitaciones (one code per client, shown once, revocable) and the Menú privado (pieces and offers
// only invited clients see). Nothing here is on the public site or in the catalog: it lives apart and opens only with an invite code.
import { api, el, toast, uploadFile } from './dom.js';

const BASE = '/admin/api/vip';
const STATE_LABEL = { active: 'Activa', revoked: 'Revocada', expired: 'Vencida' };
const stamp = (ms) => (ms == null ? '—' : new Intl.DateTimeFormat('es', { timeZone: 'America/Panama', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hourCycle: 'h23' }).format(new Date(ms)));

export function renderVip(body) {
  const invitesBox = el('div', { class: 'collections' }, el('p', { class: 'muted small' }, 'Cargando…'));
  const entriesBox = el('div', { class: 'collections' });
  const fresh = el('div'); // the one place a new code is shown
  const label = el('input', { type: 'text', maxlength: '100', placeholder: 'Para quién es (nota interna, p. ej. Sr. Pérez)', 'aria-label': 'Nombre o nota de la invitación' });
  const days = el('input', { type: 'number', min: '1', max: '365', step: '1', inputmode: 'numeric', placeholder: 'Días de vigencia (vacío = no vence)', 'aria-label': 'Días de vigencia' });

  body.replaceChildren(
    el('section', { class: 'card' },
      el('h2', {}, 'VIP'),
      el('p', { class: 'muted small' }, 'Un espacio privado para clientes invitados: piezas y ofertas que no están en el sitio público. Cada cliente recibe su propio enlace; usted puede revocarlo en cualquier momento.')),
    el('section', { class: 'card' },
      el('h3', {}, 'Invitaciones'),
      el('p', { class: 'muted small' }, 'El enlace se muestra una sola vez, al crearlo: cópielo y envíelo por WhatsApp. No se puede volver a ver (solo se guarda una huella).'),
      el('div', { class: 'row' }, label, days, el('button', { type: 'button', class: 'btn primary', onclick: createInvite }, 'Crear invitación')),
      fresh, invitesBox),
    el('section', { class: 'card' },
      el('h3', {}, 'Menú privado'),
      el('p', { class: 'muted small' }, 'Lo que ven los invitados. Las entradas ocultas no aparecen. Las fotos subidas aquí tienen un enlace difícil de adivinar, pero quien tenga el enlace puede abrirlas: no suba nada confidencial.'),
      entriesBox));

  async function load() {
    try {
      const out = await api(BASE);
      invitesBox.replaceChildren(...(out.invites.length ? out.invites.map(inviteRow) : [el('p', { class: 'muted small' }, 'Todavía no hay invitaciones.')]));
      entriesBox.replaceChildren(...out.entries.map(entryForm), entryForm(null));
    } catch (err) {
      invitesBox.replaceChildren(el('p', { class: 'notice error' }, err.message));
    }
  }

  async function createInvite() {
    try {
      const out = await api(`${BASE}/invites`, { method: 'POST', body: { label: label.value, days: days.value } });
      label.value = ''; days.value = '';
      const link = el('input', { type: 'text', readonly: true, value: out.link, 'aria-label': 'Enlace de la invitación' });
      const copy = el('button', { type: 'button', class: 'btn', onclick: async () => { try { await navigator.clipboard.writeText(out.link); toast('Enlace copiado.'); } catch { link.select(); toast('Seleccione y copie el enlace.'); } } }, 'Copiar enlace');
      fresh.replaceChildren(el('div', { class: 'notice' },
        el('p', {}, el('strong', {}, 'Invitación creada. Cópiela ahora: no se volverá a mostrar.')),
        el('p', { class: 'small' }, `Código ${out.code}${out.expiresAt ? ` · vence ${stamp(out.expiresAt)}` : ' · no vence'}`),
        link, el('div', { class: 'row' }, copy)));
      await load();
    } catch (err) { toast(err.message, { tone: 'error' }); }
  }

  async function revoke(inv) {
    if (!globalThis.confirm(`¿Revocar la invitación de ${inv.label}? Su enlace deja de funcionar de inmediato.`)) return;
    try { await api(`${BASE}/invites/${inv.id}/revoke`, { method: 'POST', body: {} }); toast('Invitación revocada.'); await load(); } catch (err) { toast(err.message, { tone: 'error' }); }
  }

  function inviteRow(inv) {
    return el('div', { class: 'para' },
      el('div', { class: 'reg-head' }, el('strong', {}, inv.label), el('span', { class: `badge ${inv.state === 'active' ? '' : 'warn'}` }, STATE_LABEL[inv.state])),
      el('p', { class: 'muted small' }, `Creada ${stamp(inv.createdAt)} por ${inv.createdBy} · ${inv.expiresAt ? `vence ${stamp(inv.expiresAt)}` : 'no vence'} · abierta ${inv.uses} vez/veces${inv.lastSeenAt ? `, la última ${stamp(inv.lastSeenAt)}` : ''}`),
      inv.state === 'active' ? el('div', { class: 'row' }, el('button', { type: 'button', class: 'btn danger', onclick: () => revoke(inv) }, 'Revocar')) : null);
  }

  function entryForm(e) {
    const f = (name, v = '') => el('input', { type: 'text', name, value: v ?? '', maxlength: '300' });
    const area = (name, v = '') => el('textarea', { name, rows: '3', maxlength: '1500' }, v ?? '');
    const kind = el('select', { name: 'kind' }, el('option', { value: 'piece' }, 'Pieza'), el('option', { value: 'offer' }, 'Oferta'));
    kind.value = e?.kind ?? 'piece';
    const titleEs = f('titleEs', e?.titleEs); const titleEn = f('titleEn', e?.titleEn);
    const bodyEs = area('bodyEs', e?.bodyEs); const bodyEn = area('bodyEn', e?.bodyEn);
    const price = el('input', { type: 'number', min: '1', step: '1', inputmode: 'numeric', value: e?.priceUsd ?? '', placeholder: 'USD (vacío = “Consultar”)' });
    const image = f('image', e?.image);
    const sort = el('input', { type: 'number', step: '1', value: e?.sort ?? 0, 'aria-label': 'Orden' });
    const active = el('input', { type: 'checkbox', checked: e ? e.active : true });
    const pick = el('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp,image/avif', onchange: async () => {
      const file = pick.files[0]; if (!file) return;
      try { const out = await uploadFile(`${BASE}/upload`, file); image.value = out.url; toast('Imagen subida. Guarde la entrada para usarla.'); } catch (err) { toast(err.message, { tone: 'error' }); }
    } });
    const payload = () => ({ kind: kind.value, titleEs: titleEs.value, titleEn: titleEn.value, bodyEs: bodyEs.value, bodyEn: bodyEn.value, priceUsd: price.value, image: image.value, active: active.checked, sort: Number(sort.value || 0) });
    async function save() {
      try {
        if (e) await api(`${BASE}/entries/${e.id}`, { method: 'PATCH', body: payload() }); else await api(`${BASE}/entries`, { method: 'POST', body: payload() });
        toast('Entrada guardada.'); await load();
      } catch (err) { toast(err.message, { tone: 'error' }); }
    }
    async function remove() {
      if (!globalThis.confirm('¿Eliminar esta entrada del menú privado? No se puede deshacer. (Para solo ocultarla, desmarque “Visible”.)')) return;
      try { await api(`${BASE}/entries/${e.id}`, { method: 'DELETE' }); toast('Entrada eliminada.'); await load(); } catch (err) { toast(err.message, { tone: 'error' }); }
    }
    return el('fieldset', { class: 'pair' }, el('legend', {}, e ? `${e.kind === 'offer' ? 'Oferta' : 'Pieza'}: ${e.titleEs || e.titleEn}` : 'Nueva entrada'),
      el('label', {}, 'Tipo ', kind), el('label', {}, 'Título (español) ', titleEs), el('label', {}, 'Título (inglés) ', titleEn),
      el('label', {}, 'Descripción (español) ', bodyEs), el('label', {}, 'Descripción (inglés) ', bodyEn),
      el('label', {}, 'Precio ', price), el('label', {}, 'Imagen (enlace) ', image), el('label', {}, 'o subir una imagen ', pick),
      el('label', {}, 'Orden (menor = primero) ', sort), el('label', { class: 'check' }, active, ' Visible para los invitados'),
      el('div', { class: 'row' }, el('button', { type: 'button', class: 'btn primary', onclick: save }, e ? 'Guardar' : 'Añadir al menú'), e ? el('button', { type: 'button', class: 'btn danger', onclick: remove }, 'Eliminar') : null));
  }

  load();
}
