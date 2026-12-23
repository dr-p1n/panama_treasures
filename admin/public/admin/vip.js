// VIP (Clientes): the shop's own list with purchase history, the Invitaciones (one code per client, shown once, revocable) and the catalog
// announcement. The Menú privado (the pieces and offers invited clients see) is a screen of Inventario: see private-menu.js.
// Nothing here is on the public site or in the catalog. Client data is personal: it never leaves the admin.
import { api, el, fold, toast } from './dom.js';
import { catalogWindow } from './catalog-window.js';
import { countBy, filterItems } from './filter-format.js';
import { filterBar } from './list-filter.js';
import { EMAIL_RESULT, once } from './invite-result.js';
import { clientFieldErrors, CONSENT_LABEL } from './todo-format.js';

const BASE = '/admin/api/vip';
const STATE_LABEL = { active: 'Activa', revoked: 'Revocada', expired: 'Vencida' };
const INTEREST_LABEL = { watch: 'Relojes', jewelry: 'Joyas', gem: 'Gemas', collectible: 'Coleccionables' };
const day = (d) => (d ? new Intl.DateTimeFormat('es', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(`${d}T00:00:00Z`)) : '—');
// The staff member sends the invitation from their own WhatsApp: this only opens a prefilled chat, nothing is sent from here.
export const whatsappHref = (phone, name, link, group = '') => `https://wa.me/${phone}?text=${encodeURIComponent(`Hola ${name}, te comparto tu invitación privada de Panama Treasures: ${link}${group ? `\n\nÚnete también al grupo de Hunters: ${group}` : ''}`)}`;
export const signupHref = (phone, name, link) => `https://wa.me/${phone}?text=${encodeURIComponent(`Hola ${name}, Panama Treasures te invita a ser un Hunter. Este enlace es personal: ${link}`)}`;
const stamp = (ms) => (ms == null ? '—' : new Intl.DateTimeFormat('es', { timeZone: 'America/Panama', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hourCycle: 'h23' }).format(new Date(ms)));

export function renderVip(body, go) {
  const invitesBox = el('div', { class: 'collections' }, el('p', { class: 'muted small' }, 'Cargando…'));
  const clientsBox = el('div', { class: 'collections' });
  const newClientBox = el('div', { class: 'collections' }); // "Nuevo cliente" stays out of the search: it is not a client yet
  let clients = [];
  const hasInvite = (c) => (c.invites.some((i) => i.state === 'active') ? 'active' : 'none');
  const bar = filterBar({
    label: 'Buscar Hunters', placeholder: 'Buscar: nombre, nota o compra',
    groups: [
      { id: 'interest', label: 'Interés', options: Object.entries(INTEREST_LABEL).map(([value, label]) => ({ value, label })) },
      { id: 'invite', label: 'Invitación', options: [{ value: 'active', label: 'Con invitación activa' }, { value: 'none', label: 'Sin invitación activa' }] },
    ],
    onChange: drawClients,
  });
  bar.node.hidden = true;
  // A new code is shown once, where it was created: in the client's card (`notices`, kept in memory so a redraw does not lose it) or here.
  const fresh = el('div');
  const notices = new Map(); // client id -> { inviteId, node }
  const busy = new Set(); // invitations being created
  let consentText = ''; // the fixed e-mail consent wording, read from the server so the screen and the record never drift
  const label = el('input', { type: 'text', maxlength: '100', placeholder: 'Para quién es (nota interna, p. ej. Sr. Pérez)', 'aria-label': 'Nombre o nota de la invitación' });
  const days = el('input', { type: 'number', min: '1', max: '365', step: '1', inputmode: 'numeric', placeholder: 'Días de vigencia (vacío = no vence)', 'aria-label': 'Días de vigencia' });

  const newInvite = fold('new-invite', '+ Crear invitación', 'add',
    el('div', { class: 'row' }, label, days, el('button', { type: 'button', class: 'btn primary', onclick: (e) => createInvite(e.currentTarget) }, 'Crear invitación')));

  const linkName = el('input', { type: 'text', maxlength: '100', placeholder: 'Nombre del cliente', 'aria-label': 'Nombre del cliente' });
  const linkPhone = el('input', { type: 'tel', maxlength: '30', placeholder: 'Su WhatsApp', 'aria-label': 'WhatsApp del cliente' });
  const linkDays = el('input', { type: 'number', min: '1', max: '365', step: '1', inputmode: 'numeric', placeholder: 'Días (vacío = no vence)', 'aria-label': 'Días de vigencia del enlace' });
  const newLink = fold('join', '+ Enlace de Hunter para un cliente', 'add',
    el('div', { class: 'row' }, linkName, linkPhone, linkDays, el('button', { type: 'button', class: 'btn primary', onclick: createSignupLink }, 'Crear enlace')));
  const linkFresh = el('div'); // the one place a new sign-up link is shown
  const linksBox = el('div');
  const requestsBox = el('div', { class: 'collections' }, el('p', { class: 'muted small' }, 'Cargando…'));
  const approved = el('div'); // the invitation of the request just approved, next to the queue
  const requestsTitle = el('h3', {}, 'Solicitudes de inscripción');

  const catalogBox = el('div');

  let groupLink = ''; // the Hunters' WhatsApp group, sent along with each invitation
  const groupInput = el('input', { type: 'url', maxlength: '200', placeholder: 'https://chat.whatsapp.com/…', 'aria-label': 'Enlace del grupo de WhatsApp de Hunters' });
  const groupState = el('p', { class: 'muted small' });
  const groupBox = fold('group', 'Grupo de WhatsApp de Hunters', 'sect',
    groupState,
    el('div', { class: 'row' }, groupInput, el('button', { type: 'button', class: 'btn primary', onclick: saveGroupLink }, 'Guardar')));

  body.replaceChildren(
    el('section', { class: 'card' },
      el('p', { class: 'muted small' }, 'Los clientes invitados al espacio privado. Cada cliente recibe su propio enlace; usted puede revocarlo en cualquier momento. Las piezas que ven están en Inventario > Menú privado.')),
    catalogBox,
    el('section', { class: 'card' },
      requestsTitle,
      el('p', { class: 'muted small' }, 'Cada enlace es para una sola persona: solo acepta el WhatsApp que usted ponga y sirve una vez. Quien se inscribe queda aquí por aprobar.'),
      newLink, linkFresh, linksBox, approved, requestsBox, groupBox),
    el('section', { class: 'card' },
      el('h3', {}, 'Hunters'),
      el('p', { class: 'muted small' }, 'La lista de la tienda. Son datos personales: solo se ven aquí y se borran a solicitud del cliente. Las invitaciones se crean desde cada cliente.'),
      newClientBox, bar.node, clientsBox),
    el('section', { class: 'card' },
      el('h3', {}, 'Invitaciones'),
      el('p', { class: 'muted small' }, 'El enlace se muestra una sola vez, al crearlo: cópielo y envíelo por WhatsApp. No se puede volver a ver (solo se guarda una huella).'),
      newInvite, fresh, invitesBox),
    announceCard());

  async function load() {
    try {
      const out = await api(BASE);
      consentText = out.emailConsentText || '';
      groupLink = out.groupLink || '';
      groupInput.value = groupLink;
      groupState.textContent = groupLink
        ? 'Va incluido en el mensaje de WhatsApp de cada invitación.'
        : 'Pegue aquí el enlace de invitación del grupo y se incluirá en el mensaje de cada invitación. Quien tenga ese enlace puede entrar al grupo.';
      invitesBox.replaceChildren(...(out.invites.length ? out.invites.map(inviteRow) : [el('p', { class: 'muted small' }, 'Todavía no hay invitaciones.')]));
      clients = out.clients;
      drawClients();
      catalogBox.replaceChildren(catalogWindow(out.privateCatalog, () => go('private-menu')));
      linksBox.replaceChildren(...out.signupLinks.map(signupLinkRow));
      requestsTitle.textContent = `Solicitudes de inscripción${out.requests.length ? ` (${out.requests.length})` : ''}`;
      requestsBox.replaceChildren(...(out.requests.length ? out.requests.map(requestRow) : [el('p', { class: 'muted small' }, 'No hay solicitudes por aprobar.')]));
      newClientBox.replaceChildren(fold('new-client', '+ Nuevo cliente', 'add', clientForm(null)));
    } catch (err) {
      invitesBox.replaceChildren(el('p', { class: 'notice error' }, err.message));
      requestsBox.replaceChildren();
    }
  }

  /** Draws the clients that match the search and the chips; the chips' counts always come from the whole list. */
  function drawClients() {
    const { query, picks } = bar.state;
    const matches = new Set(filterItems(clients, {
      query,
      text: (c) => [c.name, c.whatsapp, c.notes, c.consentNote, ...c.interests.map((i) => INTEREST_LABEL[i]), ...c.purchases.map((p) => p.description)],
      checks: [(c) => !picks.interest || c.interests.includes(picks.interest), (c) => !picks.invite || hasInvite(c) === picks.invite],
    }));
    const rows = clients.filter((c) => matches.has(c) || notices.has(c.id)); // a filter never hides a link not yet copied
    clientsBox.replaceChildren(...(clients.length ? rows.map(clientCard) : [el('p', { class: 'muted small' }, 'Todavía no hay clientes en la lista.')]));
    bar.node.hidden = !clients.length;
    bar.update({ countsByGroup: { interest: countBy(clients, (c) => c.interests), invite: countBy(clients, hasInvite) }, shown: rows.length, total: clients.length });
  }

  function createInvite(button) {
    return once(busy, 'new', button, async () => {
      try {
        const out = await api(`${BASE}/invites`, { method: 'POST', body: { label: label.value, days: days.value } });
        label.value = ''; days.value = '';
        newInvite.open = false;
        showFresh(out, null);
        await load();
        fresh.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
      } catch (err) { toast(err.message, { tone: 'error' }); }
    });
  }

  async function saveGroupLink() {
    try {
      await api(`${BASE}/group-link`, { method: 'PUT', body: { url: groupInput.value } });
      toast('Enlace del grupo guardado.');
      await load();
    } catch (err) { toast(err.status === 400 ? 'Pegue el enlace completo del grupo: empieza por https://chat.whatsapp.com/' : err.message, { tone: 'error' }); }
  }

  async function createSignupLink() {
    try {
      const out = await api(`${BASE}/join-links`, { method: 'POST', body: { name: linkName.value, whatsapp: linkPhone.value, days: linkDays.value } });
      linkName.value = ''; linkPhone.value = ''; linkDays.value = '';
      newLink.open = false;
      const link = el('input', { type: 'text', readonly: true, value: out.link, 'aria-label': 'Enlace de Hunter' });
      const copy = el('button', { type: 'button', class: 'btn', onclick: async () => { try { await navigator.clipboard.writeText(out.link); toast('Enlace copiado.'); } catch { link.select(); toast('Seleccione y copie el enlace.'); } } }, 'Copiar enlace');
      linkFresh.replaceChildren(el('div', { class: 'notice' },
        el('p', {}, el('strong', {}, `Enlace para ${out.name}. Envíelo ahora: no se volverá a mostrar.`)),
        el('p', { class: 'small' }, `Solo sirve con el WhatsApp ${out.whatsapp}${out.expiresAt ? ` · vence ${stamp(out.expiresAt)}` : ''}`),
        link, el('div', { class: 'row' }, copy,
          el('a', { class: 'btn primary', href: signupHref(out.whatsapp, out.name, out.link), target: '_blank', rel: 'noopener' }, 'Enviar por WhatsApp'))));
      await load();
    } catch (err) { toast(err.message, { tone: 'error' }); }
  }

  function signupLinkRow(l) {
    const state = { active: 'sin usar', expired: 'vencido', blocked: 'bloqueado: varios números equivocados' }[l.state];
    const revoke = async () => {
      if (!globalThis.confirm(`¿Anular el enlace de ${l.name}? Deja de funcionar de inmediato.`)) return;
      try { await api(`${BASE}/join-links/${l.id}/revoke`, { method: 'POST', body: {} }); await load(); } catch (err) { toast(err.message, { tone: 'error' }); }
    };
    return el('div', { class: 'row' },
      el('p', { class: 'muted small' }, `${l.name} · ${l.whatsapp} · ${state} · creado ${stamp(l.createdAt)}`),
      el('button', { type: 'button', class: 'btn', onclick: revoke }, 'Anular'));
  }

  function requestRow(r) {
    const days = el('input', { type: 'number', min: '1', max: '365', step: '1', inputmode: 'numeric', placeholder: 'Días (vacío = no vence)', 'aria-label': 'Días de vigencia' });
    const dup = r.duplicates.map((d) => d.name).join(', ');
    const act = async (approve) => {
      const question = approve ? null : `¿Rechazar la solicitud de ${r.name}? Sus datos se borran. No se puede deshacer.`;
      if (question && !globalThis.confirm(question)) return;
      buttons.forEach((b) => { b.disabled = true; });
      try {
        const out = await api(`${BASE}/requests/${r.id}/${approve ? 'approve' : 'reject'}`, { method: 'POST', body: approve ? { days: days.value } : {} });
        if (approve) showFresh(out, out.client, approved); else toast('Solicitud rechazada.');
      } catch (err) { toast(err.message, { tone: 'error' }); }
      await load();
    };
    const buttons = [
      el('button', { type: 'button', class: 'btn primary', onclick: () => act(true) }, 'Aprobar e invitar'),
      el('button', { type: 'button', class: 'btn danger', onclick: () => act(false) }, 'Rechazar'),
    ];
    return el('div', { class: 'para' },
      el('div', { class: 'reg-head' }, el('strong', {}, r.name), dup ? el('span', { class: 'badge' }, 'Ya está en su lista') : null),
      el('p', { class: 'muted small' }, `WhatsApp +${r.whatsapp}${r.email ? ` · ${r.email}` : ''}`),
      el('p', { class: 'muted small' }, `Interés: ${r.interests.map((i) => INTEREST_LABEL[i]).join(', ') || '—'}`),
      el('p', { class: 'muted small' }, `Se inscribió ${stamp(r.createdAt)} · aceptó el texto ${r.consentVersion} · e-mail: ${r.emailConsent ? 'sí' : 'no'}`),
      dup ? el('p', { class: 'small' }, `Mismo WhatsApp que ${dup}: al aprobar se usa esa ficha, sin crear otra.`) : null,
      el('div', { class: 'row' }, days, ...buttons));
  }

  // The one place a code is shown. With a client, a WhatsApp button opens a prefilled chat from the staff member's own phone.
  function freshNotice(out, client) {
    const link = el('input', { type: 'text', readonly: true, value: out.link, 'aria-label': 'Enlace de la invitación' });
    const copy = el('button', { type: 'button', class: 'btn', onclick: async () => { try { await navigator.clipboard.writeText(out.link); toast('Enlace copiado.'); } catch { link.select(); toast('Seleccione y copie el enlace.'); } } }, 'Copiar enlace');
    return el('div', { class: 'notice', role: 'status' },
      el('p', {}, el('strong', {}, 'Invitación creada. Cópiela ahora: no se volverá a mostrar.')),
      el('p', { class: 'small' }, `Código ${out.code}${out.expiresAt ? ` · vence ${stamp(out.expiresAt)}` : ' · no vence'}`),
      EMAIL_RESULT[out.email] ? el('p', { class: 'small' }, el('strong', {}, EMAIL_RESULT[out.email])) : null,
      link, el('div', { class: 'row' }, copy,
        client?.whatsapp ? el('a', { class: 'btn primary', href: whatsappHref(client.whatsapp, client.name, out.link, groupLink), target: '_blank', rel: 'noopener' }, 'Enviar por WhatsApp') : null));
  }

  function showFresh(out, client, box = fresh) {
    box.replaceChildren(freshNotice(out, client));
    box.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
  }

  async function revoke(inv) {
    if (!globalThis.confirm(`¿Revocar la invitación de ${inv.label}? Su enlace deja de funcionar de inmediato.`)) return;
    try { await api(`${BASE}/invites/${inv.id}/revoke`, { method: 'POST', body: {} }); toast('Invitación revocada.'); for (const [id, n] of notices) if (n.inviteId === inv.id) notices.delete(id); await load(); } catch (err) { toast(err.message, { tone: 'error' }); }
  }

  function inviteRow(inv) {
    return el('div', { class: 'para' },
      el('div', { class: 'reg-head' }, el('strong', {}, inv.label), el('span', { class: `badge ${inv.state === 'active' ? '' : 'warn'}` }, STATE_LABEL[inv.state])),
      el('p', { class: 'muted small' }, `Creada ${stamp(inv.createdAt)} por ${inv.createdBy} · ${inv.expiresAt ? `vence ${stamp(inv.expiresAt)}` : 'no vence'} · abierta ${inv.uses} vez/veces${inv.lastSeenAt ? `, la última ${stamp(inv.lastSeenAt)}` : ''}`),
      inv.state === 'active' ? el('div', { class: 'row' }, el('button', { type: 'button', class: 'btn danger', onclick: () => revoke(inv) }, 'Revocar')) : null);
  }

  async function inviteClient(c, button, daysInput, sendEmail) {
    let created = false;
    await once(busy, c.id, button, async () => {
      try {
        const out = await api(`${BASE}/invites`, { method: 'POST', body: { clientId: c.id, days: daysInput.value, sendEmail: Boolean(sendEmail) } });
        notices.set(c.id, { inviteId: out.id, node: freshNotice(out, c) });
        created = true;
      } catch (err) { toast(err.message, { tone: 'error' }); }
    });
    drawClients(); // a card drawn while this ran has its button disabled
    if (!created) return;
    await load(); // if it fails, the notice is already on screen
    notices.get(c.id)?.node.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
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
    const notice = notices.get(c.id)?.node;
    return el('details', { class: 'para', open: Boolean(notice) },
      el('summary', {}, el('strong', {}, c.name), ' ', ...c.interests.map((i) => el('span', { class: 'badge' }, INTEREST_LABEL[i])), open ? el('span', { class: 'badge' }, `${open} invitación activa`) : null),
      el('p', { class: 'muted small' }, `WhatsApp ${c.whatsapp || '—'} · consentimiento: ${c.consentNote || '—'} (${day(c.consentOn)}) · añadido por ${c.createdBy}`),
      el('p', { class: 'muted small' }, emailLine),
      c.notes ? el('p', { class: 'small' }, c.notes) : null,
      el('h4', {}, 'Historial de compras'),
      c.purchases.length ? el('ul', { class: 'small' }, ...c.purchases.map((p) => el('li', {}, `${day(p.boughtOn)} · ${p.description}`, ' ', el('button', { type: 'button', class: 'btn danger', onclick: () => dropPurchase(p) }, 'Quitar')))) : el('p', { class: 'muted small' }, 'Sin compras registradas.'),
      el('div', { class: 'row' }, what, when, el('button', { type: 'button', class: 'btn', onclick: addPurchase }, 'Añadir compra')),
      el('h4', {}, 'Invitación'),
      c.invites.length ? el('p', { class: 'muted small' }, c.invites.map((i) => `${STATE_LABEL[i.state]} · abierta ${i.uses} vez/veces${i.lastSeenAt ? `, la última ${stamp(i.lastSeenAt)}` : ''}`).join(' | ')) : null,
      el('div', { class: 'row' }, days, el('label', { class: 'check' }, emailBox, ' Enviar también por e-mail'), el('button', { type: 'button', class: 'btn primary', disabled: busy.has(c.id), onclick: (e) => inviteClient(c, e.currentTarget, days, emailBox.checked) }, 'Crear invitación')),
      notice,
      clientForm(c));
  }

  function clientForm(c) {
    const f = (name, v = '', ph = '') => el('input', { type: 'text', name, value: v ?? '', maxlength: '300', placeholder: ph });
    const name = f('name', c?.name); const phone = f('whatsapp', c?.whatsapp ? `+${c.whatsapp}` : '', '+507 6000-0000');
    const email = el('input', { type: 'text', inputmode: 'email', autocomplete: 'off', autocapitalize: 'none', maxlength: '254', value: c?.email ?? '', placeholder: 'nombre@correo.com' });
    const emailConsent = el('input', { type: 'checkbox', checked: Boolean(c?.emailConsentOn) && c?.emailOptOutAt == null });
    const emailNote = c?.emailOptOutAt ? `El cliente se dio de baja el ${stamp(c.emailOptOutAt)}. Marque la casilla solo si él acepta de nuevo recibir e-mails.` : c?.emailConsentOn ? `Consentimiento registrado el ${day(c.emailConsentOn)} (texto ${c.emailConsentVersion}).` : 'Marque la casilla solo si el cliente ya lo aceptó. Sin ella no se le envía nada por e-mail.';
    const notes = el('textarea', { name: 'notes', rows: '3', maxlength: '2000' }, c?.notes ?? '');
    const consent = el('input', { type: 'checkbox', required: true }); // new clients only: an edit never changes the recorded consent
    const boxes = Object.entries(INTEREST_LABEL).map(([k, label]) => [k, el('input', { type: 'checkbox', checked: c ? c.interests.includes(k) : k === 'watch' }), label]);
    const payload = () => ({ name: name.value, whatsapp: phone.value, email: email.value, emailConsent: emailConsent.checked, interests: boxes.filter(([, b]) => b.checked).map(([k]) => k), notes: notes.value, ...(c ? {} : { consent: consent.checked }) });
    const save = async () => {
      if (!c && !consent.checked) { toast(clientFieldErrors({ consent: 'required' }).consent, { tone: 'error' }); consent.focus(); return; }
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
      el('label', {}, 'Notas internas ', notes), c ? null : el('label', { class: 'check' }, consent, ` ${CONSENT_LABEL}`),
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
    return el('details', { class: 'card' },
      el('summary', {}, 'Aviso de catálogo por e-mail'),
      el('p', { class: 'muted small' }, 'Se envía solo a los clientes con e-mail y consentimiento de e-mail vigente; quien se dio de baja no recibe nada. Cada e-mail trae su enlace para darse de baja. Revise la lista antes de enviar.'),
      el('label', {}, 'Asunto ', subject), el('label', {}, 'Mensaje (español) ', bodyEs), el('label', {}, 'Mensaje (inglés, opcional) ', bodyEn), el('label', {}, 'Enlace (debe ser de panamatreasures.com) ', link),
      el('div', { class: 'row' }, el('button', { type: 'button', class: 'btn primary', onclick: preview }, 'Ver destinatarios'), fresh),
      result);
  }

  load();
}
