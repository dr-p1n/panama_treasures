// Inventario > Etiquetas: the three inventories in one list. Mark pieces and print their labels; the places are edited from here too.
import { api, el, toast } from './dom.js';
import { createPlaces, editPlaces, forgetPlaces } from './storage.js';
import { KINDS, filterLabels, labelOf } from './labels-format.js';
import { printLabels } from './print-labels.js';

const SOURCES = [['watch', '/admin/api/inventory'], ['jewel', '/admin/api/jewelry'], ['collectible', '/admin/api/collectibles']];

export async function renderLabels(root, me) {
  const canEdit = me.role === 'owner' || me.role === 'editor';
  const places = createPlaces();
  const state = { rows: [], q: '', kind: 'all', place: '', sold: false, marked: new Set() };
  const list = el('ul', { class: 'label-list' });
  const count = el('p', { class: 'muted count', 'aria-live': 'polite' });

  const shown = () => filterLabels(state.rows, state);
  const print = el('button', { type: 'button', class: 'btn primary', onclick: () => printLabels(state.rows.filter((r) => state.marked.has(r.id))) });
  const clear = el('button', { type: 'button', class: 'btn', onclick: () => { state.marked.clear(); draw(); } }, 'Desmarcar');
  const markAll = el('button', { type: 'button', class: 'btn', onclick: () => { for (const r of shown()) state.marked.add(r.id); draw(); } });
  const bar = el('div', { class: 'label-bar' }, print, clear);

  function drawBar() {
    const n = state.marked.size;
    print.textContent = n ? `Imprimir ${n} ${n === 1 ? 'etiqueta' : 'etiquetas'}` : 'Marque piezas para imprimir';
    print.disabled = !n;
    clear.hidden = !n;
  }

  function row(r) {
    const box = el('input', { type: 'checkbox', checked: state.marked.has(r.id), onchange: () => { box.checked ? state.marked.add(r.id) : state.marked.delete(r.id); drawBar(); } });
    const where = [places.name(r.locationId) || 'Sin ubicación', r.code ? `Cód. ${r.code}` : '', r.sold ? 'Vendida' : ''].filter(Boolean).join(' · ');
    return el('li', {}, el('label', { class: 'label-row' }, box,
      el('span', {}, el('span', { class: 'item-no' }, r.no), el('span', { class: 'label-name' }, r.title), el('span', { class: 'muted small' }, where))));
  }

  function draw() {
    const rows = shown();
    list.replaceChildren(...(rows.length ? rows.map(row) : [el('li', { class: 'muted' }, state.rows.length ? 'No hay piezas con ese filtro.' : 'Todavía no hay piezas.')]));
    count.textContent = `${rows.length} de ${state.rows.length} piezas`;
    markAll.textContent = `Marcar las ${rows.length} de la lista`;
    markAll.hidden = !rows.length;
    drawBar();
  }

  const select = (label, options, onPick) => {
    const node = el('select', { 'aria-label': label, onchange: () => { onPick(node.value); draw(); } }, options.map(([v, l]) => el('option', { value: v }, l)));
    return node;
  };
  const kind = select('Inventario', KINDS, (v) => { state.kind = v; });
  const place = select('Ubicación', [], (v) => { state.place = v; });
  function fillPlaces() {
    place.replaceChildren(el('option', { value: '' }, 'Todas'), ...places.list.map((p) => el('option', { value: String(p.id) }, p.name)), el('option', { value: 'none' }, 'Sin ubicación'));
    if (![...place.options].some((o) => o.value === state.place)) state.place = '';
    place.value = state.place;
  }
  const search = el('input', { type: 'search', class: 'search', placeholder: 'Buscar número, código o nombre', 'aria-label': 'Buscar', oninput: (e) => { state.q = e.target.value; draw(); } });
  const sold = el('input', { type: 'checkbox', onchange: () => { state.sold = sold.checked; draw(); } });
  const placesButton = canEdit ? el('div', { class: 'row' }, el('button', { type: 'button', class: 'btn', onclick: () => editPlaces(places, () => { forgetPlaces(places, state.rows); fillPlaces(); draw(); }) }, 'Editar ubicaciones')) : null;

  root.replaceChildren(el('div', { class: 'catalog-stack labels-screen' }, ...[
    placesButton, search,
    el('div', { class: 'label-filters' }, ...[['Inventario', kind], ['Ubicación', place]].map(([l, node]) => el('label', { class: 'facet' }, el('span', { class: 'fbar-label' }, l), node))),
    el('label', { class: 'check' }, sold, el('span', {}, 'Mostrar también las vendidas')),
    el('div', { class: 'facet-head' }, count, markAll),
    list, bar,
  ].filter(Boolean)));
  drawBar();

  try {
    const [answers] = await Promise.all([Promise.all(SOURCES.map(([, path]) => api(path))), places.load()]);
    state.rows = answers.flatMap((a, k) => a.items.map((i) => labelOf(SOURCES[k][0], i)));
    fillPlaces();
    draw();
  } catch (err) {
    toast(err.message, { tone: 'error' });
    root.replaceChildren(el('p', { class: 'notice error' }, err.message));
  }
}
