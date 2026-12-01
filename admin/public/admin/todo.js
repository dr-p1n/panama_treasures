// Clientes > Por responder: what waits for an answer (appointments, "Comparte tu pieza" consultas, campaign registrations), the next
// confirmed appointments, the VIP list, "Agregar cliente" and "Descargar lista". Each block is drawn only for the roles that may open
// its list: the API sends it only to them. Personal data, so it stays in this screen and in the CSV a person asked for.
import { api, el } from './dom.js';
import { openAddClient } from './client-add.js';
import { downloadLists, todoBlocks, waitingTotal } from './todo-format.js';

export async function renderTodo(body, me, go) {
  body.replaceChildren(el('p', { class: 'muted' }, 'Cargando…'));
  let t;
  try { t = await api('/admin/api/clients/todo'); } catch (err) { return body.replaceChildren(el('p', { class: 'notice error' }, err.message)); }

  const canAdd = me.tabs.includes('vip');
  const lists = downloadLists(me.tabs);
  const head = el('section', { class: 'card' },
    el('h2', {}, 'Por responder'),
    el('p', { class: 'muted small' }, waitingTotal(t) ? 'Esto es lo que espera una respuesta. Respóndales por WhatsApp o correo y márquelo en su pantalla.' : 'Todo al día: nada espera su respuesta.'),
    el('div', { class: 'row' }, canAdd ? el('button', { type: 'button', class: 'btn primary', onclick: () => openAddClient({ onAdded: () => renderTodo(body, me, go) }) }, 'Agregar cliente') : null));

  const download = lists.length ? el('section', { class: 'card' },
    el('h2', {}, 'Descargar lista'),
    el('p', { class: 'muted small' }, 'Un archivo CSV para Excel por lista. Tiene datos personales: úselo solo para el trabajo del equipo. Queda anotado quién lo descargó.'),
    el('div', { class: 'row' }, lists.map((l) => el('a', { class: 'btn', href: l.href, download: l.file }, l.label)))) : null;

  const blocks = todoBlocks(t, me.tabs).map((b) => el('section', { class: 'card todo-block' },
    el('h2', {}, el('span', { class: 'todo-n' }, String(b.count)), b.title),
    b.items.length
      ? el('ul', { class: 'todo-list' }, b.items.map((i) => el('li', {}, el('span', {}, i.title), el('span', { class: 'muted small' }, i.detail))))
      : (b.key === 'vip' && b.count ? null : el('p', { class: 'muted small' }, b.empty)),
    b.button ? el('div', { class: 'row' }, el('button', { type: 'button', class: 'btn', onclick: () => go(b.button.tab) }, b.button.label)) : null));

  body.replaceChildren(...[head, ...blocks, download].filter(Boolean));
}
