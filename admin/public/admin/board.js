// An area's board (Inventario, Clientes, Campañas, Arcade): a bird's-eye view of its screens, ranked. The ones that matter most are boxes with a few
// figures and "Ver todo"; the rest are one line each underneath. Each loads on its own, so one that fails does not hide the rest. Only the screens
// the role has are drawn.
import { api, el } from './dom.js';
import { box } from './charts.js';
import { BOXES, FIRST } from './board-format.js';

/** `area` = the menu entry's id; `views` = its other screens, already cut to the role's tabs; `go(tab)` opens one. */
export function renderBoard(body, area, views, go) {
  const asked = new Map(); // two boxes that read the same list ask once
  const read = (url) => {
    if (!asked.has(url)) asked.set(url, api(`/admin/api/${url}`));
    return asked.get(url);
  };
  // Asks for a screen's figures and hands them to `draw`; a failure is written in its place.
  const load = (view, place, draw) => {
    const spec = BOXES[view.id];
    if (!spec) return place.replaceChildren(el('span', { class: 'muted small' }, view.about));
    read(spec.url).then((data) => draw(spec.read(data))).catch((err) => place.replaceChildren(el('span', { class: 'notice error' }, err.message)));
  };

  const card = (view) => {
    const inner = el('div', {}, el('p', { class: 'muted' }, 'Cargando…'));
    load(view, inner, ({ rows, note }) => inner.replaceChildren(...[
      note ? el('p', { class: 'muted small' }, note) : null,
      rows.length ? el('ul', { class: 'bd-rows' }, rows.map(([label, value]) => el('li', {}, el('span', {}, label), el('span', { class: 'muted' }, String(value))))) : null,
    ].filter(Boolean)));
    return box(view.label, el('button', { type: 'button', class: 'bd-link', 'aria-label': `Ver todo: ${view.label}`, onclick: () => go(view.tabs[0]) }, 'Ver todo →'), inner);
  };

  const line = (view) => {
    const figures = el('span', { class: 'muted small' }, '…');
    load(view, figures, ({ rows, note }) => figures.replaceChildren(rows.length ? rows.map(([label, value]) => `${label}: ${value}`).join(' · ') : note || ''));
    return el('li', {}, el('button', { type: 'button', class: 'bd-line', onclick: () => go(view.tabs[0]) }, el('span', {}, `${view.label} →`), figures));
  };

  const first = (FIRST[area] || []).map((id) => views.find((v) => v.id === id)).filter(Boolean);
  const rest = views.filter((v) => !first.includes(v));
  body.replaceChildren(el('div', { class: 'bd' },
    first.map(card),
    rest.length ? el('ul', { class: 'bd-rest bd-wide' }, rest.map(line)) : null));
}
