// Where a piece is kept, for the three inventories: the list of places (owner and editor edit it), the block of an open piece
// (location, shop code, its label) and the "where" line of a card. Texts are Spanish DRAFTS.
import { api, el, toast } from './dom.js';
import { labelOf } from './labels-format.js';
import { printLabels } from './print-labels.js';

/** The places a screen works with. A failed read leaves the list empty; the rest of the screen still works. */
export function createPlaces() {
  const places = {
    list: [],
    async load() {
      try { places.list = (await api('/admin/api/locations')).locations; } catch (e) { toast(`No se pudieron cargar las ubicaciones. ${e.message}`, { tone: 'warn' }); }
      return places.list;
    },
    name: (id) => places.list.find((p) => p.id === id)?.name || '',
  };
  return places;
}

/** A piece whose place was deleted has none any more. */
export function forgetPlaces(places, items) {
  for (const i of items) if (i.locationId != null && !places.name(i.locationId)) i.locationId = null;
}

const whereText = (places, item, withCode) => [places.name(item.locationId), withCode && item.shopCode ? `Cód. ${item.shopCode}` : ''].filter(Boolean).join(' · ');

/** "Vitrina · Cód. A-12" under a card's detail; hidden while there is nothing to say. A collectible already shows its code by its number. */
export function whereLine(places, item, { withCode = true } = {}) {
  const text = whereText(places, item, withCode);
  return el('p', { class: 'small item-where', hidden: !text, 'data-code': withCode ? '1' : '0' }, text);
}

/** Write again every "where" line inside `root` (after a move, or after the list of places changed). */
export function redrawWhere(root, places, items) {
  for (const card of root.querySelectorAll('[data-id]')) {
    const line = card.querySelector('.item-where');
    const item = items.find((i) => i.id === card.dataset.id);
    if (!line || !item) continue;
    line.textContent = whereText(places, item, line.dataset.code === '1');
    line.hidden = !line.textContent;
  }
  for (const block of root.querySelectorAll('.storage')) block.refresh();
}

/**
 * The block of an open piece. It sits outside the edit form and saves by itself, so nothing half typed in the form is lost.
 * `kind` is 'watch' | 'jewel' | 'collectible'; a collectible's code is its own "código interno", in its form.
 */
export function storageBlock(item, { places, kind, canEdit, onSaved, onPlacesChanged }) {
  const select = el('select', { 'aria-label': 'Ubicación' });
  const fill = () => {
    select.replaceChildren(el('option', { value: '' }, 'Sin ubicación'), ...places.list.map((p) => el('option', { value: String(p.id) }, p.name)));
    select.value = places.name(item.locationId) ? String(item.locationId) : '';
  };

  async function send(body) {
    const out = await api(`/admin/api/storage/${item.id}`, { method: 'PATCH', body });
    item.locationId = out.locationId;
    item.shopCode = out.shopCode;
    onSaved();
    return out;
  }

  async function move(locationId) {
    const before = item.locationId ?? null;
    select.disabled = true;
    try {
      await send({ locationId });
      toast(locationId == null ? `${item.id.toUpperCase()}: sin ubicación.` : `${item.id.toUpperCase()}: guardada en ${places.name(locationId)}.`, {
        action: { label: 'Deshacer', run: () => move(before) },
      });
    } catch (e) { toast(e.message, { tone: 'error' }); }
    fill();
    select.disabled = false;
  }
  select.addEventListener('change', () => move(select.value ? Number(select.value) : null));

  let code = null;
  if (canEdit && kind !== 'collectible') {
    code = el('input', { type: 'text', maxlength: '40', autocomplete: 'off', value: item.shopCode || '', placeholder: 'El de la tienda' });
    code.addEventListener('change', async () => {
      if (code.value.trim() === (item.shopCode || '')) return;
      try {
        const out = await send({ shopCode: code.value });
        code.value = item.shopCode || '';
        const shared = out.sharedWith || [];
        toast(shared.length ? `Código guardado. Ojo: también lo tiene ${shared.map((s) => s.toUpperCase()).join(', ')}.` : 'Código guardado.', { tone: shared.length ? 'warn' : 'ok' });
      } catch (e) { toast(e.message, { tone: 'error' }); }
    });
  }

  const node = el('div', { class: 'storage' },
    el('h4', {}, 'Dónde está'),
    el('div', { class: 'storage-fields' },
      el('label', { class: 'field' }, el('span', {}, 'Ubicación'), select),
      code ? el('label', { class: 'field' }, el('span', {}, 'Código de la tienda'), code) : null),
    el('p', { class: 'hint' }, 'Se guarda solo, sin pulsar Guardar. No cambia el sitio.'),
    el('div', { class: 'row' },
      el('button', { type: 'button', class: 'btn', onclick: () => printLabels([labelOf(kind, item)]) }, 'Imprimir su etiqueta'),
      canEdit ? el('button', { type: 'button', class: 'link', onclick: () => editPlaces(places, onPlacesChanged) }, 'Editar ubicaciones') : null));
  node.refresh = fill;
  fill();
  return node;
}

/** The "Ubicaciones" window: add, rename, delete. `onChanged` runs after each change, with `places.list` already new. */
export function editPlaces(places, onChanged) {
  const opener = document.activeElement;
  const list = el('div', { class: 'places-list' });
  const note = el('p', { class: 'field-error', role: 'alert' });

  async function change(path, method, body) {
    note.textContent = '';
    try {
      places.list = (await api(path, { method, body })).locations;
      draw();
      onChanged?.();
      return true;
    } catch (e) { note.textContent = e.message; return false; }
  }

  function row(p) {
    const name = el('input', { type: 'text', maxlength: '40', value: p.name, 'aria-label': `Nombre de ${p.name}` });
    const save = el('button', { type: 'button', class: 'btn sm', hidden: true, onclick: async () => { if (await change(`/admin/api/locations/${p.id}`, 'PATCH', { name: name.value })) toast('Nombre guardado.'); } }, 'Guardar');
    name.addEventListener('input', () => { save.hidden = name.value.trim() === p.name; });
    const remove = el('button', { type: 'button', class: 'btn sm danger', 'aria-label': `Borrar ${p.name}`, onclick: async () => {
      const inside = p.pieces === 1 ? 'La pieza que está ahí queda sin ubicación. ' : p.pieces ? `Las ${p.pieces} piezas que están ahí quedan sin ubicación. ` : '';
      if (!window.confirm(`¿Borrar la ubicación «${p.name}»? ${inside}No se borra ninguna pieza.`)) return;
      if (await change(`/admin/api/locations/${p.id}`, 'DELETE')) toast('Ubicación borrada.');
    } }, 'Borrar');
    return el('div', { class: 'place-row' }, name, el('span', { class: 'muted small' }, `${p.pieces} ${p.pieces === 1 ? 'pieza' : 'piezas'}`), save, remove);
  }

  const draw = () => list.replaceChildren(...(places.list.length ? places.list.map(row) : [el('p', { class: 'muted' }, 'Todavía no hay ubicaciones.')]));

  const added = el('input', { type: 'text', maxlength: '40', autocomplete: 'off', placeholder: 'Ej. Caja fuerte', 'aria-label': 'Nueva ubicación' });
  const form = el('form', { class: 'place-add', novalidate: true, onsubmit: async (ev) => {
    ev.preventDefault();
    if (await change('/admin/api/locations', 'POST', { name: added.value })) added.value = '';
  } }, added, el('button', { type: 'submit', class: 'btn' }, 'Agregar'));

  const close = el('button', { type: 'button', class: 'btn primary', onclick: () => dlg.close() }, 'Listo');
  const dlg = el('dialog', { class: 'dlg', 'aria-labelledby': 'places-title' },
    el('h2', { id: 'places-title' }, 'Ubicaciones'),
    el('p', { class: 'hint' }, 'Los lugares donde se guardan las piezas. La misma lista sirve para relojes, joyas y coleccionables.'),
    list, form, note, el('div', { class: 'dlg-actions' }, close));
  dlg.addEventListener('close', () => { dlg.remove(); if (opener?.isConnected) opener.focus(); });
  document.body.append(dlg);
  draw();
  dlg.showModal();
  places.load().then(draw);   // fresh piece counts
}
