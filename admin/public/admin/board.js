// An area's board (Inventario, Clientes, Campañas, Arcade): a bird's-eye view, one box per screen of the area, each with a few figures and
// "Ver todo" into that screen. Each box loads on its own, so one that fails does not hide the rest. Only the screens the role has are drawn.
import { api, el } from './dom.js';
import { box } from './charts.js';
import { BOXES } from './board-format.js';

/** `views` = the area's other screens, already cut to the role's tabs; `go(tab)` opens one. */
export function renderBoard(body, views, go) {
  const asked = new Map(); // two boxes that read the same list ask once
  const read = (url) => {
    if (!asked.has(url)) asked.set(url, api(`/admin/api/${url}`));
    return asked.get(url);
  };
  body.replaceChildren(el('div', { class: 'bd' }, views.map((view) => {
    const inner = el('div', {}, el('p', { class: 'muted' }, 'Cargando…'));
    const spec = BOXES[view.id];
    if (!spec) inner.replaceChildren(el('p', { class: 'muted' }, view.about));
    else {
      read(spec.url).then((data) => {
        const { rows, note } = spec.read(data);
        inner.replaceChildren(...[
          note ? el('p', { class: 'muted small' }, note) : null,
          rows.length ? el('ul', { class: 'bd-rows' }, rows.map(([label, value]) => el('li', {}, el('span', {}, label), el('span', { class: 'muted' }, String(value))))) : null,
        ].filter(Boolean));
      }).catch((err) => inner.replaceChildren(el('p', { class: 'notice error' }, err.message)));
    }
    return box(view.label, el('button', { type: 'button', class: 'bd-link', 'aria-label': `Ver todo: ${view.label}`, onclick: () => go(view.tabs[0]) }, 'Ver todo →'), inner);
  })));
}
