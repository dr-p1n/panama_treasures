// Clientes > Por responder: what waits for an answer (appointments, "Comparte tu pieza" consultas, campaign registrations), the next
// confirmed appointments, the VIP list, "Agregar cliente" and "Descargar lista". Each block is drawn only for the roles that may open
// its list: the API sends it only to them. Personal data, so it stays in this screen and in the CSV a person asked for.
import { api, el } from './dom.js';
import { openAddClient } from './client-add.js';
import { downloadLists, todoColumns, waitingTotal } from './todo-format.js';

export async function renderTodo(body, me, go) {
  body.replaceChildren(el('p', { class: 'muted' }, 'Cargando…'));
  let t;
  try { t = await api('/admin/api/clients/todo'); } catch (err) { return body.replaceChildren(el('p', { class: 'notice error' }, err.message)); }

  const canAdd = me.tabs.includes('vip');
  const lists = downloadLists(me.tabs);
  const add = () => openAddClient({ onAdded: () => renderTodo(body, me, go) });

  const blockNode = (b, col) => el('section', { class: 'todo-block' },
    col.key === 'upcoming' ? null : el('h3', {}, el('span', { class: 'todo-n' }, String(b.count)), b.title), // the column's own title already says it
    b.items.length
      ? el('ul', { class: 'todo-list' }, b.items.map((i) => el('li', {}, el('span', {}, i.title), el('span', { class: 'muted small' }, i.detail))))
      : (b.key === 'vip' && b.count ? null : el('p', { class: 'muted small' }, b.empty)),
    b.button ? el('div', { class: 'row' }, el('button', { type: 'button', class: 'btn', onclick: () => go(b.button.tab) }, b.button.label)) : null);

  const downloadNode = () => el('section', { class: 'todo-block' },
    el('h3', {}, 'Descargar lista'),
    el('p', { class: 'muted small' }, 'Un archivo CSV para Excel por lista. Tiene datos personales: úselo solo para el trabajo del equipo. Queda anotado quién lo descargó.'),
    el('div', { class: 'row' }, lists.map((l) => el('a', { class: 'btn', href: l.href, download: l.file }, l.label))));

  const column = (c) => el('section', { class: 'card todo-col' },
    el('header', { class: 'todo-col-head' }, el('h2', {}, c.title), c.count == null ? null : el('span', { class: 'todo-col-n', 'aria-label': `${c.count} en total` }, String(c.count))),
    el('p', { class: 'muted small' }, c.hint),
    c.actions.includes('add') && canAdd ? el('div', { class: 'row' }, el('button', { type: 'button', class: 'btn primary', onclick: add }, 'Agregar cliente')) : null,
    ...c.blocks.map((b) => blockNode(b, c)),
    c.actions.includes('download') ? downloadNode() : null);

  const cols = todoColumns(t, me.tabs);
  body.replaceChildren(...[
    // The page title's context line already says what the screen is for; this line appears only when there is news: nothing waits.
    waitingTotal(t) ? null : el('div', { class: 'todo-intro' }, el('p', { class: 'muted' }, 'Todo al día: nada espera su respuesta. Aquí también están las próximas citas y sus listas.')),
    el('div', { class: `todo-cols cols-${cols.length}` }, cols.map(column)),
  ].filter(Boolean)); // replaceChildren(null) would write the text "null"
}
