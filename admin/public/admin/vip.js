// VIP: the invite-only menu. Three parts: Clientes (the shop's own list, with purchase history), Invitaciones (one code per client, shown once,
// revocable) and the Menú privado (reserved pieces and offers only invited clients see). Nothing here is on the public site or in the catalog:
// it lives apart and opens only with an invite code. Client data is personal: it never leaves the admin.
import { api, el, toast, uploadFile } from './dom.js';
import { countBy, filterItems } from './filter-format.js';
import { filterBar } from './list-filter.js';

const BASE = '/admin/api/vip';
const STATE_LABEL = { active: 'Activa', revoked: 'Revocada', expired: 'Vencida' };
const INTEREST_LABEL = { watch: 'Relojes', jewelry: 'Joyas', gem: 'Gemas' };
const day = (d) => (d ? new Intl.DateTimeFormat('es', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(`${d}T00:00:00Z`)) : '—');
// The staff member sends the invitation from their own WhatsApp: this only opens a prefilled chat, nothing is sent from here.
export const whatsappHref = (phone, name, link) => `https://wa.me/${phone}?text=${encodeURIComponent(`Hola ${name}, le comparto su invitación privada de Panama Treasures: ${link}`)}`;
const EMAIL_RESULT = {
  sent: 'Se envió también por e-mail.',
  failed: 'No se pudo enviar el e-mail. Copie el enlace y envíelo por WhatsApp.',
  skipped: 'El envío de e-mails todavía no está configurado: envíe el enlace por WhatsApp.',
  not_allowed: 'Este cliente no tiene e-mail con consentimiento vigente: no se envió nada por e-mail.',
};
const stamp = (ms) => (ms == null ? '—' : new Intl.DateTimeFormat('es', { timeZone: 'America/Panama', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hourCycle: 'h23' }).format(new Date(ms)));

export function renderVip(body) {
  const invitesBox = el('div', { class: 'collections' }, el('p', { class: 'muted small' }, 'Cargando…'));
  const entriesBox = el('div', { class: 'collections' });
  const clientsBox = el('div', { class: 'collections' });
  const newClientBox = el('div', { class: 'collections' }); // "Nuevo cliente" stays out of the search: it is not a client yet
  let clients = [];
  const hasInvite = (c) => (c.invites.some((i) => i.state === 'active') ? 'active' : 'none');
  const bar = filterBar({
    label: 'Buscar clientes VIP', placeholder: 'Buscar: nombre, nota o compra',
    groups: [
      { id: 'interest', label: 'Interés', options: Object.entries(INTEREST_LABEL).map(([value, label]) => ({ value, label })) },
      { id: 'invite', label: 'Invitación', options: [{ value: 'active', label: 'Con invitación activa' }, { value: 'none', label: 'Sin invitación activa' }] },
    ],
    onChange: drawClients,
  });
  bar.node.hidden = true;
  const fresh = el('div'); // the one place a new code is shown
  let consentText = ''; // the fixed e-mail consent wording, read from the server so the screen and the record never drift
  const label = el('input', { type: 'text', maxlength: '100', placeholder: 'Para quién es (nota interna, p. ej. Sr. Pérez)', 'aria-label': 'Nombre o nota de la invitación' });
  const days = el('input', { type: 'number', min: '1', max: '365', step: '1', inputmode: 'numeric', placeholder: 'Días de vigencia (vacío = no vence)', 'aria-label': 'Días de vigencia' });

  body.replaceChildren(
    el('section', { class: 'card' },
      el('p', { class: 'muted small' }, 'Un espacio privado para clientes invitados: piezas y ofertas que no están en el sitio público. Cada cliente recibe su propio enlace; usted puede revocarlo en cualquier momento.')),
    el('section', { class: 'card' },
      el('h3', {}, 'Clientes VIP'),
      el('p', { class: 'muted small' }, 'La lista de la tienda. Son datos personales: solo se ven aquí y se borran a solicitud del cliente. Las invitaciones se crean desde cada cliente.'),
      bar.node, clientsBox, newClientBox),
    el('section', { class: 'card' },
      el('h3', {}, 'Invitaciones'),
      el('p', { class: 'muted small' }, 'El enlace se muestra una sola vez, al crearlo: cópielo y envíelo por WhatsApp. No se puede volver a ver (solo se guarda una huella).'),
      el('div', { class: 'row' }, label, days, el('button', { type: 'button', class: 'btn primary', onclick: createInvite }, 'Crear invitación')),
      fresh, invitesBox),
    announceCard(),
    el('section', { class: 'card' },
      el('h3', {}, 'Menú privado'),
      el('p', { class: 'muted small' }, 'Relojes nuevos reservados para los invitados antes de publicarlos. Al pasar el último día de la reserva la pieza sale sola del menú; no se publica en el sitio. Sin precios por ahora. Las entradas ocultas no aparecen. Las fotos subidas aquí tienen un enlace difícil de adivinar, pero quien tenga el enlace puede abrirlas: no suba nada confidencial.'),
      entriesBox));

  async function load() {
    try {
      const out = await api(BASE);
      consentText = out.emailConsentText || '';
      invitesBox.replaceChildren(...(out.invites.length ? out.invites.map(inviteRow) : [el('p', { class: 'muted small' }, 'Todavía no hay invitaciones.')]));
      clients = out.clients;
      drawClients();
      newClientBox.replaceChildren(clientForm(null));
      entriesBox.replaceChildren(...out.entries.map(entryForm), entryForm(null));
    } catch (err) {
      invitesBox.replaceChildren(el('p', { class: 'notice error' }, err.message));
    }
  }

  /** Draws the clients that match the search and the chips; the chips' counts always come from the whole list. */
  function drawClients() {
    const { query, picks } = bar.state;
    const rows = filterItems(clients, {
      query,
      text: (c) => [c.name, c.whatsapp, c.notes, c.consentNote, ...c.interests.map((i) => INTEREST_LABEL[i]), ...c.purchases.map((p) => p.description)],
      checks: [(c) => !picks.interest || c.interests.includes(picks.interest), (c) => !picks.invite || hasInvite(c) === picks.invite],
    });
    clientsBox.replaceChildren(...rows.map(clientCard));
    bar.node.hidden = !clients.length;
    bar.update({ countsByGroup: { interest: countBy(clients, (c) => c.interests), invite: countBy(clients, hasInvite) }, shown: rows.length, total: clients.length });
  }

  async function createInvite() {
    try {
      const out = await api(`${BASE}/invites`, { method: 'POST', body: { label: label.value, days: days.value } });
      label.value = ''; days.value = '';
      showFresh(out, null);
      await load();
    } catch (err) { toast(err.message, { tone: 'error' }); }
  }

  // The one place a code is shown. With a client, a WhatsApp button opens a prefilled chat from the staff member's own phone.
  function showFresh(out, client) {
    {
      const link = el('input', { type: 'text', readonly: true, value: out.link, 'aria-label': 'Enlace de la invitación' });
      const copy = el('button', { type: 'button', class: 'btn', onclick: async () => { try { await navigator.clipboard.writeText(out.link); toast('Enlace copiado.'); } catch { link.select(); toast('Seleccione y copie el enlace.'); } } }, 'Copiar enlace');
      fresh.replaceChildren(el('div', { class: 'notice' },
        el('p', {}, el('strong', {}, 'Invitación creada. Cópiela ahora: no se volverá a mostrar.')),
        el('p', { class: 'small' }, `Código ${out.code}${out.expiresAt ? ` · vence ${stamp(out.expiresAt)}` : ' · no vence'}`),
        out.email && out.email !== 'not_requested' ? el('p', { class: 'small' }, EMAIL_RESULT[out.email]) : null,
        link, el('div', { class: 'row' }, copy,
          client?.whatsapp ? el('a', { class: 'btn primary', href: whatsappHref(client.whatsapp, client.name, out.link), target: '_blank', rel: 'noopener' }, 'Enviar por WhatsApp') : null)));
      globalThis.scrollTo?.({ top: 0, behavior: 'smooth' });
    }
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

  async function inviteClient(c, daysInput, sendEmail) {
    try {
      const out = await api(`${BASE}/invites`, { method: 'POST', body: { clientId: c.id, days: daysInput.value, sendEmail: Boolean(sendEmail) } });
      showFresh(out, c);
      await load();
    } catch (err) { toast(err.message, { tone: 'error' }); }
  }

  function clientCard(c) {
    const days = el('input', { type: 'number', min: '1', max: '365', step: '1', inputmode: 'numeric', placeholder: 'Días (vacío = no vence)', 'aria-label': 'Días de vigencia' });
    const what = el('input', { type: 'text', maxlength: '200', placeholder: 'Qué compró (p. ej. Omega Speedmaster)', 'aria-label': 'Compra' });
    const when = el('input', { type: 'date', 'aria-label': 'Fecha de compra' });
    const addPurchase = async () => {
      try { await api(`${BASE}/clients/${c.id}/purchases`, { method: 'POST', body: { description: what.value, boughtOn: when.value } }); toast('Compra añadida.'); await load(); } catch (err) { toast(err.message, { tone: 'error' }); }
    };
    const dropPurchase = async (p) => {
      if (!globalThis.confirm(`¿Quitar “${p.description}” del historial?`)) return;
      try { await api(`${BASE}/clients/${c.id}/purchases/${p.id}`, { method: 'DELETE' }); await load(); } catch (err) { toast(err.message, { tone: 'error' }); }
    };
    const open = c.invites.filter((i) => i.state === 'active').length;
    const emailBox = el('input', { type: 'checkbox', disabled: !c.emailable, 'aria-label': 'Enviar también por e-mail' });
    const emailLine = c.emailOptOutAt ? `E-mail: se dio de baja el ${stamp(c.emailOptOutAt)}` : c.emailable ? `E-mail ${c.email}: consentimiento del ${day(c.emailConsentOn)}` : c.email ? 'E-mail: falta registrar su consentimiento' : 'E-mail: sin dirección';
    return el('details', { class: 'para' },
      el('summary', {}, el('strong', {}, c.name), ' ', ...c.interests.map((i) => el('span', { class: 'badge' }, INTEREST_LABEL[i])), open ? el('span', { class: 'badge' }, `${open} invitación activa`) : null),
      el('p', { class: 'muted small' }, `WhatsApp ${c.whatsapp || '—'} · consentimiento: ${c.consentNote || '—'} (${day(c.consentOn)}) · añadido por ${c.createdBy}`),
      el('p', { class: 'muted small' }, emailLine),
      c.notes ? el('p', { class: 'small' }, c.notes) : null,
      el('h4', {}, 'Historial de compras'),
      c.purchases.length ? el('ul', { class: 'small' }, ...c.purchases.map((p) => el('li', {}, `${day(p.boughtOn)} · ${p.description}`, ' ', el('button', { type: 'button', class: 'btn danger', onclick: () => dropPurchase(p) }, 'Quitar')))) : el('p', { class: 'muted small' }, 'Sin compras registradas.'),
      el('div', { class: 'row' }, what, when, el('button', { type: 'button', class: 'btn', onclick: addPurchase }, 'Añadir compra')),
      el('h4', {}, 'Invitación'),
      c.invites.length ? el('p', { class: 'muted small' }, c.invites.map((i) => `${STATE_LABEL[i.state]} · abierta ${i.uses} vez/veces${i.lastSeenAt ? `, la última ${stamp(i.lastSeenAt)}` : ''}`).join(' | ')) : null,
      el('div', { class: 'row' }, days, el('label', { class: 'check' }, emailBox, ' Enviar también por e-mail'), el('button', { type: 'button', class: 'btn primary', onclick: () => inviteClient(c, days, emailBox.checked) }, 'Crear invitación')),
      clientForm(c));
  }

  function clientForm(c) {
    const f = (name, v = '', ph = '') => el('input', { type: 'text', name, value: v ?? '', maxlength: '300', placeholder: ph });
    const name = f('name', c?.name); const phone = f('whatsapp', c?.whatsapp ? `+${c.whatsapp}` : '', '+507 6000-0000');
    const email = el('input', { type: 'text', inputmode: 'email', autocomplete: 'off', autocapitalize: 'none', maxlength: '254', value: c?.email ?? '', placeholder: 'nombre@correo.com' });
    const emailConsent = el('input', { type: 'checkbox', checked: Boolean(c?.emailConsentOn) && c?.emailOptOutAt == null });
    const emailNote = c?.emailOptOutAt ? `El cliente se dio de baja el ${stamp(c.emailOptOutAt)}. Marque la casilla solo si él acepta de nuevo recibir e-mails.` : c?.emailConsentOn ? `Consentimiento registrado el ${day(c.emailConsentOn)} (texto ${c.emailConsentVersion}).` : 'Marque la casilla solo si el cliente ya lo aceptó. Sin ella no se le envía nada por e-mail.';
    const notes = el('textarea', { name: 'notes', rows: '3', maxlength: '2000' }, c?.notes ?? '');
    const consentNote = f('consentNote', c?.consentNote, 'Cómo y cuándo aceptó que lo contactemos');
    const consentOn = el('input', { type: 'date', value: c?.consentOn ?? '' });
    const boxes = Object.entries(INTEREST_LABEL).map(([k, label]) => [k, el('input', { type: 'checkbox', checked: c ? c.interests.includes(k) : k === 'watch' }), label]);
    const payload = () => ({ name: name.value, whatsapp: phone.value, email: email.value, emailConsent: emailConsent.checked, interests: boxes.filter(([, b]) => b.checked).map(([k]) => k), notes: notes.value, consentNote: consentNote.value, consentOn: consentOn.value });
    const save = async () => {
      try {
        if (c) await api(`${BASE}/clients/${c.id}`, { method: 'PATCH', body: payload() }); else await api(`${BASE}/clients`, { method: 'POST', body: payload() });
        toast('Cliente guardado.'); await load();
      } catch (err) { toast(err.message, { tone: 'error' }); }
    };
    const remove = async () => {
      if (!globalThis.confirm(`¿Borrar a ${c.name} y su historial de compras? Su invitación se revoca. No se puede deshacer.`)) return;
      try { await api(`${BASE}/clients/${c.id}`, { method: 'DELETE' }); toast('Cliente borrado.'); await load(); } catch (err) { toast(err.message, { tone: 'error' }); }
    };
    return el('fieldset', { class: 'pair' }, el('legend', {}, c ? 'Editar datos' : 'Nuevo cliente'),
      el('label', {}, 'Nombre ', name), el('label', {}, 'WhatsApp ', phone),
      el('label', {}, 'E-mail (opcional) ', email),
      el('label', { class: 'check' }, emailConsent, ` Consentimiento de e-mail: ${consentText}`),
      el('p', { class: 'muted small' }, emailNote),
      el('div', { class: 'row' }, ...boxes.map(([, b, label]) => el('label', { class: 'check' }, b, ` ${label}`))),
      el('label', {}, 'Notas internas ', notes), el('label', {}, 'Consentimiento ', consentNote), el('label', {}, 'Fecha del consentimiento ', consentOn),
      el('div', { class: 'row' }, el('button', { type: 'button', class: 'btn primary', onclick: save }, c ? 'Guardar' : 'Añadir cliente'), c ? el('button', { type: 'button', class: 'btn danger', onclick: remove }, 'Borrar cliente') : null));
  }

  // A catalog announcement: written here, sent on purpose. The screen lists who would get it (names, masked addresses) before the send button
  // exists; the same announcement is sent in chunks without ever repeating a person (the server remembers who got this batch).
  function announceCard() {
    const newBatch = () => crypto.randomUUID();
    let batch = newBatch();
    const subject = el('input', { type: 'text', maxlength: '150', placeholder: 'Asunto, p. ej. Nuevas piezas en el catálogo', 'aria-label': 'Asunto' });
    const bodyEs = el('textarea', { rows: '4', maxlength: '3000', placeholder: 'Mensaje en español (separe los párrafos con una línea en blanco)', 'aria-label': 'Mensaje en español' });
    const bodyEn = el('textarea', { rows: '4', maxlength: '3000', placeholder: 'Message in English (optional)', 'aria-label': 'Mensaje en inglés' });
    const link = el('input', { type: 'text', maxlength: '300', value: 'https://panamatreasures.com/catalog', 'aria-label': 'Enlace del aviso' });
    const result = el('div', { 'aria-live': 'polite' });
    const fields = [subject, bodyEs, bodyEn, link];
    const payload = (confirm) => ({ batch, subject: subject.value, bodyEs: bodyEs.value, bodyEn: bodyEn.value, linkUrl: link.value, confirm });
    const lock = (on) => fields.forEach((f) => { f.disabled = on; });

    async function preview() {
      try {
        const out = await api(`${BASE}/announcements`, { method: 'POST', body: payload(false) });
        const b = out.blocked;
        const send = out.total
          ? el('button', { type: 'button', class: 'btn primary', disabled: !out.configured, onclick: () => send_(out) }, `Enviar a ${Math.min(out.total, out.perSend)} de ${out.total}`)
          : null;
        result.replaceChildren(...[
          el('p', {}, el('strong', {}, `${out.total} persona(s) recibirían este aviso.`), ` No recibirán: ${b.noEmail} sin e-mail, ${b.noConsent} sin consentimiento de e-mail, ${b.optedOut} que se dieron de baja.`),
          out.recipients.length ? el('ul', { class: 'small' }, ...out.recipients.map((r) => el('li', {}, `${r.name} · ${r.to}`))) : null,
          out.configured ? null : el('p', { class: 'notice error' }, 'El envío de e-mails todavía no está configurado: solo puede revisar la lista.'),
          out.total > out.perSend ? el('p', { class: 'muted small' }, `Se envían ${out.perSend} por vez; después pulse de nuevo para el resto. Nadie recibe el aviso dos veces.`) : null,
          send,
        ].filter(Boolean));
      } catch (err) { result.replaceChildren(el('p', { class: 'notice error' }, err.data?.fields ? fieldErrors(err.data.fields) : err.message)); }
    }

    async function send_(out) {
      if (!globalThis.confirm(`¿Enviar este aviso a ${Math.min(out.total, out.perSend)} persona(s) ahora? Los e-mails salen de inmediato y no se pueden recoger.`)) return;
      try {
        lock(true);
        const r = await api(`${BASE}/announcements`, { method: 'POST', body: payload(true) });
        toast(`Enviados: ${r.sent}${r.failed ? ` · fallaron: ${r.failed}` : ''}.`, { tone: r.failed ? 'warn' : 'ok' });
        if (r.remaining > 0) await preview(); else result.replaceChildren(el('p', { class: 'notice' }, `Listo: el aviso llegó a todos los destinatarios.${r.failed ? ` ${r.failed} no se pudo enviar.` : ''}`));
      } catch (err) { toast(err.message, { tone: 'error' }); }
    }

    const fresh = el('button', { type: 'button', class: 'btn', onclick: () => { batch = newBatch(); lock(false); result.replaceChildren(); } }, 'Nuevo aviso');
    return el('section', { class: 'card' },
      el('h3', {}, 'Aviso de catálogo por e-mail'),
      el('p', { class: 'muted small' }, 'Se envía solo a los clientes con e-mail y consentimiento de e-mail vigente; quien se dio de baja no recibe nada. Cada e-mail trae su enlace para darse de baja. Revise la lista antes de enviar.'),
      el('label', {}, 'Asunto ', subject), el('label', {}, 'Mensaje (español) ', bodyEs), el('label', {}, 'Mensaje (inglés, opcional) ', bodyEn), el('label', {}, 'Enlace (debe ser de panamatreasures.com) ', link),
      el('div', { class: 'row' }, el('button', { type: 'button', class: 'btn primary', onclick: preview }, 'Ver destinatarios'), fresh),
      result);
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
    const itemKind = el('select', { name: 'itemKind' }, el('option', { value: 'watch' }, 'Reloj'), el('option', { value: 'jewelry' }, 'Joya'), el('option', { value: 'gem' }, 'Gema'));
    itemKind.value = e?.itemKind ?? 'watch';
    const brand = f('brand', e?.brand); const model = f('model', e?.model); const reference = f('reference', e?.reference);
    const movement = el('select', { name: 'movement' }, el('option', { value: '' }, '—'), el('option', { value: 'Automatic' }, 'Automático'), el('option', { value: 'Quartz' }, 'Cuarzo'), el('option', { value: 'Mechanic' }, 'Mecánico'));
    movement.value = e?.movement ?? '';
    const size = el('input', { type: 'number', min: '0', max: '200', step: '0.5', inputmode: 'decimal', value: e?.caseSizeMm || '', placeholder: 'mm' });
    const hasBox = el('input', { type: 'checkbox', checked: e?.hasBox ?? false }); const hasPapers = el('input', { type: 'checkbox', checked: e?.hasPapers ?? false });
    const until = el('input', { type: 'date', value: e?.reservedUntilDay ?? '' });
    const active = el('input', { type: 'checkbox', checked: e ? e.active : true });
    const pick = el('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp,image/avif', onchange: async () => {
      const file = pick.files[0]; if (!file) return;
      try { const out = await uploadFile(`${BASE}/upload`, file); image.value = out.url; toast('Imagen subida. Guarde la entrada para usarla.'); } catch (err) { toast(err.message, { tone: 'error' }); }
    } });
    const payload = () => ({ kind: kind.value, titleEs: titleEs.value, titleEn: titleEn.value, bodyEs: bodyEs.value, bodyEn: bodyEn.value, priceUsd: price.value, image: image.value, active: active.checked, sort: Number(sort.value || 0),
      itemKind: itemKind.value, brand: brand.value, model: model.value, reference: reference.value, movement: movement.value, caseSizeMm: size.value, hasBox: hasBox.checked, hasPapers: hasPapers.checked, reservedUntil: until.value });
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
      el('label', {}, 'Tipo ', kind), el('label', {}, 'Categoría ', itemKind),
      el('label', {}, 'Marca ', brand), el('label', {}, 'Modelo ', model), el('label', {}, 'Referencia ', reference),
      el('label', {}, 'Movimiento ', movement), el('label', {}, 'Tamaño de caja (mm) ', size),
      el('label', { class: 'check' }, hasBox, ' Con caja'), el('label', { class: 'check' }, hasPapers, ' Con papeles'),
      el('label', {}, 'Reservada hasta (último día; vacío = sin fecha) ', until),
      el('p', { class: 'muted small' }, 'Si indica marca y modelo no hace falta título: el menú muestra “Marca Modelo”.'),
      el('label', {}, 'Título (español) ', titleEs), el('label', {}, 'Título (inglés) ', titleEn),
      el('label', {}, 'Descripción (español) ', bodyEs), el('label', {}, 'Descripción (inglés) ', bodyEn),
      el('label', {}, 'Precio ', price), el('label', {}, 'Imagen (enlace) ', image), el('label', {}, 'o subir una imagen ', pick),
      el('label', {}, 'Orden (menor = primero) ', sort), el('label', { class: 'check' }, active, ' Visible para los invitados'),
      el('div', { class: 'row' }, el('button', { type: 'button', class: 'btn primary', onclick: save }, e ? 'Guardar' : 'Añadir al menú'), e ? el('button', { type: 'button', class: 'btn danger', onclick: remove }, 'Eliminar') : null));
  }

  load();
}
