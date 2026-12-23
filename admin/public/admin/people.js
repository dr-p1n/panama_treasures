// Clientes > Perfiles: everybody in one list (Mi Bóveda accounts, VIP clients, buyers) and a read-only profile. The server sends each role only
// its own blocks. Records that share a WhatsApp or e-mail are shown as a PROPOSED match; nothing is merged. Personal data: stays on screen.
// All texts are Spanish DRAFTS.
import { api, el } from './dom.js';
import { countBy, filterItems } from './filter-format.js';
import { filterBar } from './list-filter.js';
import { CARD_STATE_LABEL, DISCOUNT_STATE_LABEL, usd } from './loyalty-format.js';

const BASE = '/admin/api/people';
const SHOWN = 100;
export const SOURCE_LABEL = { cuenta: 'Mi Bóveda', vip: 'Hunter', comprador: 'Comprador' };
const INTEREST = { watch: 'Relojes', jewelry: 'Joyas', gem: 'Gemas', collectible: 'Coleccionables' };
const APPT = { requested: 'Por confirmar', confirmed: 'Confirmada', declined: 'Rechazada', cancelled: 'Cancelada', done: 'Realizada' };
const CONSULTA = { new: 'Nueva', contacted: 'Contactada', closed: 'Cerrada' };
const INVITE = { active: 'Activa', revoked: 'Revocada', expired: 'Vencida' };
const PURCHASE = { pending: 'Por aprobar', approved: 'Aprobada', rejected: 'Rechazada', withdrawn: 'Retirada' };
const PAY = { pending: 'Pendiente', confirmed: 'Confirmado', failed: 'Fallido', expired: 'Vencido' };

const fmt = (ms) => (ms == null ? '—' : new Intl.DateTimeFormat('es', { timeZone: 'America/Panama', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(ms)));
const day = (d) => (d ? new Intl.DateTimeFormat('es', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(`${d}T00:00:00Z`)) : '—');
export const viaText = (via) => (!via ? '' : via === 'vinculado' ? 'Vinculado' : `Coincidencia propuesta por ${via.replace('whatsapp', 'WhatsApp')}`);
const contact = (p) => [p.whatsapp ? `WhatsApp ${p.whatsapp}` : '', p.email].filter(Boolean).join(' · ') || 'Sin contacto';
const title = (p) => p.name || p.email || `+${p.whatsapp}`;
const muted = (text) => el('p', { class: 'muted small' }, text);
const lines = (items, empty) => (items.length ? el('ul', { class: 'small' }, ...items.map((t) => el('li', {}, t))) : muted(empty));
const badge = (via) => (via ? el('span', { class: 'badge' }, viaText(via)) : null);

export function renderPeople(body) {
  let people = [];
  const listBox = el('div', { class: 'lo-hits' });
  const listCard = el('section', { class: 'card' });
  const detail = el('div');
  let bar = null; // built once the server says which lists this role receives

  function draw() {
    const { query, picks } = bar.state;
    const rows = filterItems(people, { query, text: (p) => [p.name, p.whatsapp, p.email], checks: [(p) => !picks.source || p.source === picks.source] });
    listBox.replaceChildren(...rows.slice(0, SHOWN).map((p) => el('button', { type: 'button', class: 'lo-hit', onclick: () => open(p) },
      el('span', {}, el('strong', {}, title(p)), ' ', el('span', { class: 'badge' }, SOURCE_LABEL[p.source]), p.matches ? el('span', { class: 'badge' }, 'Posible coincidencia') : null),
      el('span', { class: 'muted small' }, contact(p)))),
    ...(rows.length > SHOWN ? [muted(`Se muestran ${SHOWN} de ${rows.length}. Escriba en el buscador para acotar.`)] : []),
    ...(rows.length ? [] : [muted('Nadie coincide con la búsqueda.')]));
    bar.update({ countsByGroup: { source: countBy(people, (p) => p.source) }, shown: rows.length, total: people.length });
  }

  function back() {
    detail.replaceChildren();
    listCard.hidden = false;
  }

  async function open(p) {
    listCard.hidden = true;
    const goBack = el('button', { type: 'button', class: 'btn', onclick: back }, '← Volver a la lista');
    detail.replaceChildren(goBack, muted('Cargando…'));
    try {
      detail.replaceChildren(goBack, ...profile(await api(`${BASE}/${p.source}/${p.id}`)));
    } catch (err) {
      detail.replaceChildren(goBack, el('p', { class: 'notice error' }, err.message));
    }
    goBack.scrollIntoView?.({ block: 'start' });
  }

  const section = (heading, ...children) => el('section', { class: 'card' }, el('h3', {}, heading), ...children);

  function profile(d) {
    const { person, records, blocks } = d;
    const others = records.slice(1);
    return [
      section(title(person),
        el('p', {}, el('span', { class: 'badge' }, SOURCE_LABEL[person.source])),
        muted(contact(person)),
        others.length ? el('h4', {}, 'Registros relacionados') : null,
        others.length ? el('div', { class: 'collections' }, ...others.map((r) => el('div', { class: 'para' },
          el('div', { class: 'row' }, el('strong', {}, title(r)), el('span', { class: 'badge' }, SOURCE_LABEL[r.source]), badge(r.via)),
          muted(contact(r))))) : null,
        others.some((r) => r.via !== 'vinculado') ? muted('Una coincidencia es solo una propuesta: un número o un correo pueden ser de un familiar. No se une ni se guarda ningún vínculo.') : null),
      ...(blocks.loyalty ? d.accounts.map(account) : []),
      ...(blocks.vip ? d.vip.map(vip) : []),
      ...(blocks.buyers ? d.buyers.map(buyer) : []),
      blocks.loyalty && !d.accounts.length ? section('Mi Bóveda', muted('No se encontró una cuenta con estos datos.')) : null,
      blocks.vip && !d.vip.length ? section('Hunters', muted('No se encontró un Hunter con estos datos.')) : null,
      blocks.buyers && !d.buyers.length ? section('Piezas compradas', muted('No se encontró un comprador con estos datos.')) : null,
      blocks.appointments ? section('Citas', lines(d.appointments.map((a) => `${fmt(a.slotStart)} · ${a.kind === 'sell' ? 'Vender una pieza' : 'Ver una pieza'}${a.piece ? ` (${a.piece})` : ''} · ${APPT[a.status]} · a nombre de ${a.name} · ${viaText(a.via)}`), 'Sin citas con estos datos.')) : null,
      blocks.consultas ? section('Consultas', lines(d.consultas.map((c) => `${fmt(c.at)} · ${[c.product, c.material].filter(Boolean).join(' · ')} · ${CONSULTA[c.status]} · a nombre de ${c.name} · ${viaText(c.via)}`), 'Sin consultas con estos datos.')) : null,
    ].filter(Boolean);
  }

  function account(a) {
    return section('Mi Bóveda',
      badge(a.via),
      el('p', {}, el('strong', {}, `${a.balance} puntos`), el('span', { class: 'muted small' }, ` · ${a.earned} ganados en total`)),
      el('h4', {}, 'Lingotes'),
      lines(a.cards.map((c) => `${c.code} · ${usd(c.amountCents)} · saldo ${usd(c.balanceCents)} · ${CARD_STATE_LABEL[c.state]}`), 'Sin lingotes.'),
      el('h4', {}, 'Descuentos en tienda'),
      lines(a.discounts.map((x) => `${x.code} · ${x.title} · ${usd(x.amountCents)} · ${DISCOUNT_STATE_LABEL[x.state]}`), 'Sin descuentos.'),
      el('h4', {}, 'Compras en tienda (puntos)'),
      lines(a.purchases.map((x) => `${fmt(x.at)} · ${usd(x.amountCents)}${x.note ? ` · ${x.note}` : ''} · ${PURCHASE[x.status]}`), 'Sin compras anotadas.'),
      a.wishlists ? el('h4', {}, 'Listas de deseos') : null,
      a.wishlists ? lines(a.wishlists.map((w) => `${w.title} · ${usd(w.receivedCents)}${w.goalCents ? ` de ${usd(w.goalCents)}` : ''} · ${w.status === 'open' ? 'Abierta' : 'Cerrada'}`), 'Sin listas.') : null,
      a.contributions ? el('h4', {}, 'Aportes que hizo') : null,
      a.contributions ? lines(a.contributions.map((c) => `${fmt(c.at)} · ${usd(c.amountCents)} a «${c.list}» · ${PAY[c.status]}`), 'Sin aportes.') : null);
  }

  function vip(v) {
    return section('Hunters',
      badge(v.via),
      muted(`Interés: ${v.interests.map((i) => INTEREST[i]).join(', ') || '—'}`),
      muted(`Consentimiento: ${v.consentNote || '—'} (${day(v.consentOn)}) · e-mail: ${v.emailOptOutAt ? 'se dio de baja' : v.emailConsentOn ? `sí, ${day(v.emailConsentOn)}` : 'no'}`),
      v.notes ? el('p', { class: 'small' }, v.notes) : null,
      el('h4', {}, 'Historial de compras'),
      lines(v.purchases.map((p) => `${day(p.boughtOn)} · ${p.description}`), 'Sin compras registradas.'),
      el('h4', {}, 'Invitaciones'),
      lines(v.invites.map((i) => `${fmt(i.createdAt)} · ${INVITE[i.state]} · abierta ${i.uses} vez/veces`), 'Sin invitaciones.'));
  }

  const buyer = (b) => section('Piezas compradas', badge(b.via), lines(b.pieces.map((p) => `${fmt(p.soldAt)} · ${p.title} (${p.itemId.toUpperCase()})`), 'Sin ventas vigentes.'));

  listCard.append(muted('Cargando…'));
  body.replaceChildren(listCard, detail);
  api(BASE).then((out) => {
    people = out.people;
    // The list filter offers only the lists this role receives.
    bar = filterBar({ label: 'Buscar clientes', placeholder: 'Buscar: nombre, WhatsApp o correo', onChange: draw, groups: [{ id: 'source', label: 'Lista', options: out.sources.map((s) => ({ value: s, label: SOURCE_LABEL[s] })) }] });
    listCard.replaceChildren(bar.node, listBox);
    draw();
  }).catch((err) => listCard.replaceChildren(el('p', { class: 'notice error' }, err.message)));
}
