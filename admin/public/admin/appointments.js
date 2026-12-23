// Citas: the appointments people request on the public site (to see a piece, or to bring one to sell). The visitor only asks;
// the shop confirms by WhatsApp and has the last word. A horario holds at most 2 confirmed appointments, enforced by the server.
import { api, el, toast } from './dom.js';
import { openAddAppointment } from './appointment-add.js';
import { isStaffConsent, staffConsentLabel } from './appointment-slots.js';
import { countBy, filterItems } from './filter-format.js';
import { filterBar } from './list-filter.js';
import { UPCOMING_TEXT as UP, WINDOW_DAYS, upcomingByDay } from './upcoming-format.js';

const BASE = '/admin/api/leads/appointments';
const STATUS_LABEL = { requested: 'Por confirmar', confirmed: 'Confirmada', declined: 'Rechazada', cancelled: 'Cancelada', done: 'Realizada' };
const KIND_LABEL = { view: 'Ver una pieza', sell: 'Vender una pieza' };

/** "miércoles 18 de noviembre, 11:00" in Panama time, always Spanish (the admin is Spanish). */
const when = (ms, lang = 'es') => new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'es', {
  timeZone: 'America/Panama', weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', hourCycle: 'h23',
}).format(new Date(ms));
const stamp = (ms) => new Intl.DateTimeFormat('es', { timeZone: 'America/Panama', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hourCycle: 'h23' }).format(new Date(ms));

/** The message the shop sends to confirm, in the language the person used. They edit nothing here; WhatsApp opens with it filled in. */
export function confirmMessage(a) {
  const first = String(a.name).trim().split(/\s+/)[0];
  return a.lang === 'en'
    ? `Hello ${first}, this is Panama Treasures. We confirm your appointment in our VIP room on ${when(a.slotStart, 'en')} (Panama time). We look forward to seeing you.`
    : `Hola ${first}, le escribe Panama Treasures. Le confirmamos su cita en nuestro cuarto VIP el ${when(a.slotStart, 'es')} (hora de Panamá). Le esperamos.`;
}
export const waLink = (a, text) => `https://wa.me/${String(a.whatsapp).replace(/\D/g, '')}${text ? `?text=${encodeURIComponent(text)}` : ''}`;

export function renderAppointments(body) {
  const summary = el('p', { class: 'muted small' }, 'Cargando…');
  const sections = el('div', { class: 'collections' });
  let view = 'next'; // 'next' = the next 4 weeks (the way in), 'all' = every appointment, as before
  let last = null; // the last answer of the API: the chips and the search redraw from it without asking again
  const asOptions = (labels) => Object.entries(labels).map(([value, label]) => ({ value, label }));
  const bar = filterBar({
    label: 'Buscar citas', placeholder: 'Buscar: nombre, WhatsApp o pieza',
    groups: [{ id: 'status', label: 'Estado', options: asOptions(STATUS_LABEL) }, { id: 'kind', label: 'Tipo', options: asOptions(KIND_LABEL) }],
    onChange: () => { if (last) sections.replaceChildren(...draw(last)); },
    fold: true,
  });
  bar.node.hidden = true;
  const viewBtn = (id, label) => el('button', { type: 'button', class: 'chip', 'aria-pressed': 'false', onclick: () => { view = id; paintView(); if (last) sections.replaceChildren(...draw(last)); } }, label);
  const nextBtn = viewBtn('next', UP.viewNext);
  const allBtn = viewBtn('all', UP.viewAll);
  const views = el('div', { class: 'chips', role: 'group', 'aria-label': 'Vista' }, nextBtn, allBtn);
  views.hidden = true;
  function paintView() { nextBtn.setAttribute('aria-pressed', String(view === 'next')); allBtn.setAttribute('aria-pressed', String(view === 'all')); }
  paintView();
  const explain = () => el('p', { class: 'muted small' }, 'Los clientes solicitan una cita desde el sitio; usted la confirma por WhatsApp y tiene la última palabra. También puede anotar aquí las que acuerde en el local, por teléfono o por WhatsApp. Cada horario admite 2 citas confirmadas como máximo.');
  // Shut until the list is in: the dialog needs it to show which hours are already taken.
  const add = el('button', { type: 'button', class: 'btn primary', disabled: true, onclick: () => openAddAppointment({
    appointments: last.appointments,
    onAdded: (a) => {
      // One further ahead than the 4-week view would not be on screen: show them all.
      if (!upcomingByDay([a], { now: Date.now(), days: WINDOW_DAYS.citas }).length) { view = 'all'; paintView(); }
      load();
    },
  }) }, '+ Anotar cita');
  body.replaceChildren(el('section', { class: 'card' },
    el('div', { class: 'only-wide' }, explain()),
    el('details', { class: 'only-phone' }, el('summary', { class: 'muted small' }, 'Cómo funcionan las citas'), explain()),
    el('div', { class: 'row' }, add), summary, views, bar.node),
  sections);

  async function load() {
    try {
      const out = await api(BASE);
      const n = out.counts;
      summary.textContent = n.total ? `${n.requested} por confirmar · ${n.confirmed} confirmada(s) · ${n.total} en total.` : 'Todavía no hay citas.';
      last = out;
      add.disabled = false;
      sections.replaceChildren(...draw(out));
    } catch (err) {
      sections.replaceChildren(el('p', { class: 'notice error' }, err.message));
    }
  }

  async function patch(a, change, doneMsg) {
    try {
      await api(`${BASE}/${a.id}`, { method: 'PATCH', body: change });
      toast(doneMsg);
      await load();
    } catch (err) {
      toast(err.message, { tone: 'error' });
      if (err.status === 409) await load();
    }
  }

  async function remove(a) {
    if (!globalThis.confirm(`¿Eliminar la cita de ${a.name}? Se borra para siempre y no se puede deshacer. Úselo cuando la persona pida cancelar sus datos.`)) return;
    try {
      await api(`${BASE}/${a.id}`, { method: 'DELETE' });
      toast('Cita eliminada.');
      await load();
    } catch (err) { toast(err.message, { tone: 'error' }); }
  }

  function quoteForm(a) {
    const usd = el('input', { type: 'number', min: '1', step: '1', inputmode: 'numeric', value: a.quote?.usd ?? '', 'aria-label': 'Precio ofrecido en USD' });
    const until = el('input', { type: 'datetime-local', 'aria-label': 'Válida hasta' });
    if (a.quote?.validUntil) until.value = new Date(a.quote.validUntil - 5 * 3600_000).toISOString().slice(0, 16);
    const note = el('input', { type: 'text', maxlength: '500', value: a.quote?.note ?? '', placeholder: 'Nota (por ejemplo, sujeto a revisión de la pieza)', 'aria-label': 'Nota de la cotización' });
    const save = el('button', { type: 'button', class: 'btn', onclick: () => patch(a, { quote: { usd: usd.value, validUntil: until.value, note: note.value } }, 'Cotización guardada.') }, 'Guardar cotización');
    return el('div', { class: 'para' },
      el('p', { class: 'small' }, el('strong', {}, 'Cotización'), a.quote?.by ? ` · registrada por ${a.quote.by} el ${stamp(a.quote.at)}` : ' · todavía sin registrar'),
      el('p', { class: 'muted small' }, 'Lo que ofreció la tienda por la pieza. Solo queda registrado aquí: el cliente no la ve en el sitio.'),
      el('div', { class: 'row' }, el('label', {}, 'USD ', usd), el('label', {}, 'Válida hasta (hora de Panamá) ', until)), note, save);
  }

  function card(a, taken) {
    const digits = String(a.whatsapp).replace(/\D/g, '');
    const open = a.status === 'requested';
    const buttons = [];
    if (a.status === 'requested') {
      buttons.push(el('button', { type: 'button', class: 'btn primary', onclick: () => patch(a, { status: 'confirmed' }, 'Cita confirmada. Avise a la persona por WhatsApp.') }, 'Confirmar'));
      buttons.push(el('button', { type: 'button', class: 'btn', onclick: () => patch(a, { status: 'declined' }, 'Cita rechazada.') }, 'Rechazar'));
    }
    if (a.status === 'confirmed') {
      buttons.push(el('button', { type: 'button', class: 'btn primary', onclick: () => patch(a, { status: 'done' }, 'Marcada como realizada.') }, 'Marcar realizada'));
      buttons.push(el('button', { type: 'button', class: 'btn', onclick: () => patch(a, { status: 'cancelled' }, 'Cita cancelada.') }, 'Cancelar'));
    }
    if (a.status === 'declined' || a.status === 'cancelled') buttons.push(el('button', { type: 'button', class: 'btn', onclick: () => patch(a, { status: 'requested' }, 'Cita reabierta.') }, 'Reabrir'));
    buttons.push(el('button', { type: 'button', class: 'btn danger', onclick: () => remove(a) }, 'Eliminar'));
    const byTeam = isStaffConsent(a.consentVersion); // written down here: the piece is free text, not a page of the site
    const place = a.kind === 'view' && !byTeam
      ? (a.piece ? el('p', { class: 'small' }, 'Pieza: ', el('a', { href: `https://panamatreasures.com/product/${encodeURIComponent(a.piece)}`, target: '_blank', rel: 'noopener noreferrer' }, a.piece)) : el('p', { class: 'muted small' }, 'Sin pieza indicada.'))
      : a.kind === 'view' ? el('p', { class: a.piece ? 'small' : 'muted small' }, a.piece ? `Pieza: ${a.piece}` : 'Sin pieza indicada.')
        : el('p', { class: 'small' }, `Trae: ${a.piece || 'no indicó la pieza'}`);
    return el('div', { class: 'para' },
      el('div', { class: 'reg-head' }, el('strong', {}, when(a.slotStart)), el('span', { class: `badge ${open ? 'warn' : ''}` }, STATUS_LABEL[a.status])),
      a.invite ? el('p', { class: 'small' }, el('span', { class: 'badge' }, 'Invitación Hunter'), ` ${a.invite.label}`) : null,
      el('p', { class: 'small' }, `${KIND_LABEL[a.kind]} · ${a.name}`),
      open ? el('p', { class: 'muted small' }, `Ese horario tiene ${taken} de 2 citas confirmadas.`) : null,
      el('p', {}, el('a', { href: waLink(a), target: '_blank', rel: 'noopener noreferrer' }, `WhatsApp ${a.whatsapp}`),
        ' · ', el('a', { href: waLink(a, confirmMessage(a)), target: '_blank', rel: 'noopener noreferrer' }, 'Abrir con el mensaje de confirmación')),
      place,
      a.email ? el('p', { class: 'small' }, a.email) : null,
      a.message ? el('p', { class: 'small' }, a.message) : null,
      el('p', { class: 'muted small' }, `${byTeam ? 'Anotada por el equipo' : 'Solicitada'} ${stamp(a.createdAt)} · ${a.lang === 'en' ? 'inglés' : 'español'}${a.handledBy ? ` · atendida por ${a.handledBy}` : ''} · ${byTeam ? `aceptó ${staffConsentLabel(a.consentVersion).toLowerCase()}` : `texto de consentimiento ${a.consentVersion}`}`),
      a.kind === 'sell' ? quoteForm(a) : null,
      el('div', { class: 'row' }, ...buttons));
  }

  function draw(out) {
    const now = out.now;
    const everyone = out.appointments;
    const taken = new Map(); // the places a horario has taken count every confirmed appointment, not only the ones that match the search
    for (const a of everyone) if (a.status === 'confirmed') taken.set(a.slotStart, (taken.get(a.slotStart) ?? 0) + 1);
    const { query, picks } = bar.state;
    const all = filterItems(everyone, {
      query,
      text: (a) => [a.name, a.whatsapp, a.email, a.piece, a.message, a.invite?.label, KIND_LABEL[a.kind], a.handledBy],
      checks: [(a) => !picks.status || a.status === picks.status, (a) => !picks.kind || a.kind === picks.kind],
    });
    const filtered = query.trim() !== '' || Object.values(picks).some(Boolean);
    bar.node.hidden = !everyone.length;
    views.hidden = !everyone.length;
    bar.update({ countsByGroup: { status: countBy(everyone, (a) => a.status), kind: countBy(everyone, (a) => a.kind) }, shown: all.length, total: everyone.length });
    // Invited clients first, then by date: the page tells them their request arrives marked.
    const byWhen = (x, y) => Number(!!y.invite) - Number(!!x.invite) || x.slotStart - y.slotStart;
    const pending = all.filter((a) => a.status === 'requested' && a.slotStart > now).sort(byWhen);
    const upcoming = all.filter((a) => a.status === 'confirmed' && a.slotStart > now).sort(byWhen);
    const rest = all.filter((a) => !pending.includes(a) && !upcoming.includes(a)).sort((x, y) => y.slotStart - x.slotStart);
    // While a search or a chip is on, a block with nothing in it is left out: "No hay solicitudes pendientes" would read as if there were none at all.
    const block = (title, list, empty) => (filtered && !list.length ? null : el('section', { class: 'card' }, el('h3', {}, `${title} (${list.length})`),
      ...(list.length ? list.map((a) => card(a, taken.get(a.slotStart) ?? 0)) : [el('p', { class: 'muted small' }, empty)])));
    if (view === 'next') {
      // The next 4 weeks, day by day: waiting and confirmed together. The filters and the search still apply.
      const days = upcomingByDay(all, { now, days: WINDOW_DAYS.citas });
      const count = days.reduce((n, d) => n + d.items.length, 0);
      return [el('section', { class: 'card' }, el('h3', {}, `${UP.viewNext} (${count})`),
        ...(days.length
          ? days.flatMap((d) => [el('h4', { class: 'up-day-h' }, d.heading), ...d.items.map((a) => card(a, taken.get(a.slotStart) ?? 0))])
          : [el('p', { class: 'muted small' }, filtered ? 'Ninguna cita de las próximas 4 semanas coincide con lo que buscó.' : UP.citasEmpty)]))];
    }
    return [
      block('Por confirmar', pending, 'No hay solicitudes pendientes.'),
      block('Confirmadas, próximas', upcoming, 'No hay citas confirmadas próximas.'),
      filtered && !rest.length ? null : el('details', { class: 'card', open: filtered }, el('summary', {}, `Pasadas y cerradas (${rest.length})`),
        ...(rest.length ? rest.map((a) => card(a, taken.get(a.slotStart) ?? 0)) : [el('p', { class: 'muted small' }, 'Nada todavía.')])),
    ].filter(Boolean);
  }

  load();
}
