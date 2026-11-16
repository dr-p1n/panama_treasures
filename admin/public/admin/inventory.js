// Inventario: list, one-tap status, price / box / papers, history, and Publicar. Spanish throughout.
import { api, el, toast } from './dom.js';
import { createPublishBar } from './publish-bar.js';
import { confirmLeave, setDirty, trackForm } from './guard.js';
import {
  fieldErrors, MOVEMENT_LABEL, STATUS_LABEL, STATUSES, eventLine, filterItems, formatMoney, itemNo, itemTitle,
  onSiteBadge, warningText,
} from './format.js';

const FILTERS = [['all', 'Todas'], ['Available', 'Disponibles'], ['Reserved', 'Reservadas'], ['Sold', 'Vendidas'], ['off', 'Fuera del sitio']];

export async function renderInventory(root, me) {
  const canEditSpecs = me.role === 'owner' || me.role === 'editor';
  const state = { items: [], q: '', status: 'all', open: new Set() };

  const bar = createPublishBar();
  const list = el('div', { class: 'list' });
  const count = el('p', { class: 'muted count' });

  // ── saving ──
  function replaceItem(item) {
    const i = state.items.findIndex((x) => x.id === item.id);
    if (i >= 0) state.items[i] = item;
    const old = list.querySelector(`[data-id="${item.id}"]`);
    if (old) old.replaceWith(card(item));
    drawCount();
  }

  /** Save a partial patch. Returns the fresh item, or null when the save failed (the card is refreshed on a conflict). */
  async function save(item, patch) {
    try {
      const out = await api(`/admin/api/inventory/${item.id}`, { method: 'PATCH', body: { ...patch, expectedUpdatedAt: item.updatedAt } });
      if (out.changed.length) bar.markChanged();
      replaceItem(out.item);
      for (const w of out.warnings) toast(warningText(w), { tone: 'warn' });
      return out;
    } catch (err) {
      if (err.code === 'conflict' && err.data?.item) replaceItem({ ...err.data.item, onSite: item.onSite });
      toast(err.message, { tone: 'error' });
      return null;
    }
  }

  async function setStatus(item, status) {
    if (status === item.status) return;
    const before = item.status;
    const out = await save(item, { status });
    if (out && !out.warnings.length) {
      toast(`${itemTitle(item)}: ${STATUS_LABEL[status]}.`, {
        action: { label: 'Deshacer', run: () => save(out.item, { status: before }) },
      });
    }
  }

  // ── one card ──
  function card(item) {
    const open = state.open.has(item.id);
    const badge = onSiteBadge(item.onSite);
    const statusButtons = el('div', { class: 'seg', role: 'group', 'aria-label': 'Estado' },
      STATUSES.map((s) => el('button', {
        type: 'button', class: `seg-btn s-${s}`, 'aria-pressed': String(item.status === s),
        onclick: () => setStatus(item, s),
      }, STATUS_LABEL[s])));

    const node = el('article', { class: 'item', 'data-id': item.id },
      el('div', { class: 'item-head' },
        el('div', {},
          el('p', { class: 'item-no' }, `N.º ${itemNo(item)}`),
          el('h3', { class: 'item-title' }, itemTitle(item)),
          el('p', { class: 'muted small' }, [item.movement && MOVEMENT_LABEL[item.movement], item.caseSizeMm ? `${item.caseSizeMm} mm` : null, item.hasBox ? 'caja' : null, item.hasPapers ? 'papeles' : null].filter(Boolean).join(' · '))),
        el('p', { class: 'price' }, formatMoney(item.priceUsd))),
      el('p', { class: `badge ${badge.tone}` }, badge.text),
      statusButtons,
      el('button', { type: 'button', class: 'link', 'aria-expanded': String(open), onclick: () => { if (open && !confirmLeave()) return; setDirty(false); open ? state.open.delete(item.id) : state.open.add(item.id); replaceItem(item); } }, open ? 'Cerrar' : 'Editar'));
    if (open) node.append(editPanel(item));
    return node;
  }

  function field(label, input, error) {
    return el('label', { class: 'field' }, el('span', {}, label), input, error ? el('span', { class: 'field-error' }, error) : null);
  }

  function editPanel(item) {
    const price = el('input', { type: 'text', inputmode: 'numeric', value: String(item.priceUsd), autocomplete: 'off' });
    const box = el('input', { type: 'checkbox', checked: item.hasBox });
    const papers = el('input', { type: 'checkbox', checked: item.hasPapers });
    const specInputs = {};
    const specFields = [];
    if (canEditSpecs) {
      specInputs.brand = el('input', { type: 'text', value: item.brand, maxlength: '60' });
      specInputs.model = el('input', { type: 'text', value: item.model, maxlength: '80' });
      specInputs.reference = el('input', { type: 'text', value: item.reference, maxlength: '40' });
      specInputs.movement = el('select', {}, Object.entries(MOVEMENT_LABEL).map(([v, l]) => el('option', { value: v, selected: item.movement === v }, l)));
      specInputs.caseSizeMm = el('input', { type: 'text', inputmode: 'decimal', value: String(item.caseSizeMm || ''), placeholder: '0 = se desconoce' });
      specFields.push(
        field('Marca', specInputs.brand), field('Modelo', specInputs.model), field('Referencia', specInputs.reference),
        field('Movimiento', specInputs.movement), field('Tamaño de caja (mm)', specInputs.caseSizeMm));
    }
    const history = el('ul', { class: 'history' });
    const errors = el('p', { class: 'field-error', role: 'alert' });

    const form = el('form', { class: 'panel', novalidate: true, onsubmit: async (ev) => {
      ev.preventDefault();
      const patch = {};
      if (price.value.trim().replace(/[$,\s]/g, '') !== String(item.priceUsd)) patch.priceUsd = price.value.trim().replace(/[$,\s]/g, '');
      if (box.checked !== item.hasBox) patch.hasBox = box.checked;
      if (papers.checked !== item.hasPapers) patch.hasPapers = papers.checked;
      if (canEditSpecs) {
        for (const k of ['brand', 'model', 'reference']) if (specInputs[k].value.trim() !== item[k]) patch[k] = specInputs[k].value;
        if (specInputs.movement.value !== item.movement) patch.movement = specInputs.movement.value;
        if (specInputs.caseSizeMm.value.trim() !== String(item.caseSizeMm || '')) patch.caseSizeMm = specInputs.caseSizeMm.value || '0';
      }
      if (!Object.keys(patch).length) { errors.textContent = 'No hay cambios que guardar.'; return; }
      errors.textContent = '';
      try {
        const out = await api(`/admin/api/inventory/${item.id}`, { method: 'PATCH', body: { ...patch, expectedUpdatedAt: item.updatedAt } });
        bar.markChanged();
        setDirty(false);
        replaceItem(out.item);
        toast('Guardado.');
        for (const w of out.warnings) toast(warningText(w), { tone: 'warn' });
      } catch (err) {
        if (err.code === 'conflict' && err.data?.item) replaceItem({ ...err.data.item, onSite: item.onSite });
        const fields = err.data?.fields || {};
        errors.textContent = Object.keys(fields).length ? fieldErrors(fields) : err.message;
      }
    } },
      field('Precio (USD)', price),
      el('div', { class: 'checks' },
        el('label', { class: 'check' }, box, el('span', {}, 'Con caja')),
        el('label', { class: 'check' }, papers, el('span', {}, 'Con papeles'))),
      specFields,
      errors,
      el('button', { type: 'submit', class: 'btn primary' }, 'Guardar'),
      el('h4', {}, 'Historial'),
      history);

    trackForm(form);
    api(`/admin/api/inventory/${item.id}`).then((d) => {
      history.replaceChildren(...(d.events.length ? d.events.map((e) => el('li', {}, eventLine(e))) : [el('li', { class: 'muted' }, 'Sin cambios registrados.')]));
    }).catch(() => history.replaceChildren(el('li', { class: 'muted' }, 'No se pudo cargar el historial.')));
    return form;
  }

  // ── list ──
  function drawCount() {
    const shown = filterItems(state.items, state);
    count.textContent = `${shown.length} de ${state.items.length} piezas`;
  }
  function drawList() {
    const shown = filterItems(state.items, state);
    list.replaceChildren(...(shown.length ? shown.map(card) : [el('p', { class: 'muted' }, 'No hay piezas con ese filtro.')]));
    drawCount();
  }

  const search = el('input', { type: 'search', class: 'search', placeholder: 'Buscar número, marca, modelo o referencia', 'aria-label': 'Buscar', oninput: (e) => { state.q = e.target.value; drawList(); } });
  const chips = el('div', { class: 'chips', role: 'group', 'aria-label': 'Filtrar por estado' },
    FILTERS.map(([v, l]) => el('button', { type: 'button', class: 'chip', 'data-v': v, 'aria-pressed': String(v === 'all'), onclick: (e) => {
      state.status = v;
      for (const c of chips.children) c.setAttribute('aria-pressed', String(c === e.currentTarget));
      drawList();
    } }, l)));

  root.replaceChildren(bar.node, search, chips, count, list);
  try {
    const data = await api('/admin/api/inventory');
    state.items = data.items;
    bar.set(data.publish);
    drawList();
  } catch (err) {
    root.replaceChildren(el('p', { class: 'notice error' }, err.message));
  }
}
