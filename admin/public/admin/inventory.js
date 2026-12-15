// Inventario: list, one-tap status, price / box / papers, history, and Publicar. Spanish throughout.
import { api, el, toast, uploadFile } from './dom.js';
import { askSale } from './sale-dialog.js';
import { createPublishBar } from './publish-bar.js';
import { openPreview, thumb } from './piece-preview.js';
import { confirmLeave, setDirty, trackForm } from './guard.js';
import {
  fieldErrors, MOVEMENT_LABEL, STATUS_LABEL, STATUSES, eventLine, filterItems, formatMoney, itemNo, itemTitle,
  onSiteBadge, warningText,
} from './format.js';

const FILTERS = [['all', 'Todas'], ['Available', 'Disponibles'], ['Reserved', 'Reservadas'], ['Sold', 'Vendidas'], ['off', 'Fuera del sitio']];

export async function renderInventory(root, me) {
  const canEditSpecs = me.role === 'owner' || me.role === 'editor';
  const isOwner = me.role === 'owner';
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
    // Marked Vendido: ask for the amount charged and the buyer (owner and sales; the team can skip it and the piece stays sold).
    if (out && status === 'Sold' && (isOwner || me.role === 'sales')) await askSale({ item: out.item, title: itemTitle(item) });
  }

  // ── photo: shown and replaced from the piece's panel; the same picker is used by "Nueva pieza" ──
  const PHOTO_MAX = 6 * 1024 * 1024;

  /** Thumbnail of the piece's photo: the one uploaded here, else the one the public site serves today. */
  function photoPreview(item) {
    const note = el('p', { class: 'hint', 'aria-live': 'polite' });
    const img = el('img', { class: 'watch-photo', alt: `Foto de ${itemTitle(item)}`, loading: 'lazy' });
    const show = (src, text) => { img.hidden = false; img.src = src; note.textContent = text; };
    img.addEventListener('error', () => {
      if (item.photo && img.src !== item.siteImage) { show(item.siteImage, 'Foto actual del sitio.'); return; }
      img.hidden = true;
      note.textContent = 'Este reloj todavía no tiene foto. Sin foto no se publica en el sitio.';
    });
    if (item.photo) show(item.photo.url, 'Foto subida desde el panel. Sale en el sitio con la próxima publicación.');
    else show(item.siteImage, 'Foto actual del sitio.');
    return { img, note };
  }

  /** Upload a JPG or PNG for `item`; resolves with the fresh item. Throws an Error with a Spanish message. */
  async function sendPhoto(item, file) {
    if (!/^image\/(jpeg|png)$/.test(file.type)) throw new Error('La foto de un reloj debe ser JPG o PNG.');
    if (file.size > PHOTO_MAX) throw new Error('La imagen pesa más de 6 MB. Reduzca su tamaño e intente de nuevo.');
    const out = await uploadFile(`/admin/api/photos/${encodeURIComponent(item.id)}`, file);
    bar.markChanged();
    return out.item;
  }

  function photoBlock(item) {
    const { img, note } = photoPreview(item);
    const file = el('input', { type: 'file', accept: 'image/jpeg,image/png', 'aria-label': 'Elegir una foto' });
    const status = el('p', { class: 'hint', 'aria-live': 'polite' }, 'JPG o PNG, hasta 6 MB. Mejor con fondo liso y el reloj centrado.');
    file.addEventListener('change', async () => {
      const f = file.files?.[0];
      if (!f) return;
      status.textContent = 'Subiendo…';
      file.disabled = true;
      try {
        const fresh = await sendPhoto(item, f);
        toast('Foto guardada. Pulse Publicar para que salga en el sitio.');
        replaceItem(fresh);
      } catch (err) {
        if (err.code === 'conflict' && err.data?.item) replaceItem({ ...err.data.item, onSite: item.onSite });
        status.textContent = err.message;
        file.value = '';
        file.disabled = false;
      }
    });
    return el('div', { class: 'photo-block' }, el('h4', {}, 'Foto'), img, note, file, status);
  }

  // ── Nueva pieza ──
  const newBox = el('div', {});
  function showNew() {
    const f = {
      brand: el('input', { type: 'text', maxlength: '60', autocomplete: 'off' }),
      model: el('input', { type: 'text', maxlength: '80', autocomplete: 'off' }),
      reference: el('input', { type: 'text', maxlength: '40', autocomplete: 'off' }),
      priceUsd: el('input', { type: 'text', inputmode: 'numeric', autocomplete: 'off', placeholder: 'USD' }),
      movement: el('select', {}, Object.entries(MOVEMENT_LABEL).map(([v, l]) => el('option', { value: v }, l))),
      caseSizeMm: el('input', { type: 'text', inputmode: 'decimal', placeholder: '0 = se desconoce' }),
    };
    const box = el('input', { type: 'checkbox' });
    const papers = el('input', { type: 'checkbox' });
    const photo = el('input', { type: 'file', accept: 'image/jpeg,image/png', 'aria-label': 'Elegir una foto' });
    const errors = el('p', { class: 'field-error', role: 'alert' });
    const form = el('form', { class: 'panel', novalidate: true, onsubmit: async (ev) => {
      ev.preventDefault();
      errors.textContent = '';
      const file = photo.files?.[0] || null;
      if (file && !/^image\/(jpeg|png)$/.test(file.type)) { errors.textContent = 'La foto de un reloj debe ser JPG o PNG.'; return; }
      submit.disabled = true;
      try {
        const out = await api('/admin/api/inventory', { method: 'POST', body: {
          brand: f.brand.value, model: f.model.value, reference: f.reference.value,
          priceUsd: f.priceUsd.value.trim().replace(/[$,\s]/g, ''), movement: f.movement.value,
          caseSizeMm: f.caseSizeMm.value || '0', hasBox: box.checked, hasPapers: papers.checked,
        } });
        if (out.pending) {
          // Not an owner: the piece waits for approval ("Por aprobar"); nothing changed in the catalog.
          let note = '';
          if (file) {
            try { await uploadFile(`/admin/api/drafts/${out.draft.id}/photo`, file); } catch (err) { note = ` La foto no se pudo subir (${err.message}); agréguela desde Por aprobar.`; }
          }
          setDirty(false);
          newBox.replaceChildren();
          toast(`${itemTitle(out.draft)} se envió a aprobación. Un propietario la revisa en Por aprobar.${note}`, { tone: note ? 'warn' : 'ok' });
          return;
        }
        bar.markChanged();
        let item = out.item;
        let photoNote = '';
        if (file) {
          try { item = await sendPhoto(item, file); } catch (err) { photoNote = ` La foto no se pudo subir (${err.message}); súbala desde Editar.`; }
        }
        state.items.push(item);
        state.open.add(item.id);
        state.q = '';
        state.status = 'all';
        search.value = '';
        for (const c of chips.children) c.setAttribute('aria-pressed', String(c.dataset.v === 'all'));
        setDirty(false);
        newBox.replaceChildren();
        drawList();
        toast(`${itemTitle(item)} agregado como ${itemNo(item)}.${photoNote || (item.photo ? ' Pulse Publicar para que salga en el sitio.' : ' Falta la foto: sin foto no sale en el sitio.')}`, { tone: photoNote ? 'warn' : 'ok' });
        list.querySelector(`[data-id="${item.id}"]`)?.scrollIntoView({ block: 'start' });
      } catch (err) {
        const fields = err.data?.fields || {};
        errors.textContent = Object.keys(fields).length ? fieldErrors(fields) : err.message;
        submit.disabled = false;
      }
    } },
      el('h3', {}, 'Nueva pieza'),
      el('p', { class: 'hint' }, me.role === 'owner'
        ? 'Marca, modelo y precio son obligatorios. Se guarda con un número nuevo (PT-…) que no se reutiliza. Sale en el sitio con la próxima publicación, y solo si tiene foto.'
        : 'Marca, modelo y precio son obligatorios. La pieza no entra al catálogo hasta que un propietario la apruebe (Por aprobar). Para varias piezas a la vez, use la importación de archivo en Por aprobar.'),
      field('Marca', f.brand), field('Modelo', f.model), field('Referencia', f.reference),
      field('Precio (USD)', f.priceUsd), field('Movimiento', f.movement), field('Tamaño de caja (mm)', f.caseSizeMm),
      el('div', { class: 'checks' },
        el('label', { class: 'check' }, box, el('span', {}, 'Con caja')),
        el('label', { class: 'check' }, papers, el('span', {}, 'Con papeles'))),
      field('Foto (opcional ahora; JPG o PNG, hasta 6 MB)', photo),
      errors);
    const submit = el('button', { type: 'submit', class: 'btn primary' }, me.role === 'owner' ? 'Agregar pieza' : 'Enviar a aprobación');
    form.append(el('div', { class: 'row' }, submit, el('button', { type: 'button', class: 'btn', onclick: () => { if (!confirmLeave()) return; setDirty(false); newBox.replaceChildren(); } }, 'Cancelar')));
    trackForm(form);
    newBox.replaceChildren(form);
    f.brand.focus();
  }

  const watchDetail = (item) => [item.movement && MOVEMENT_LABEL[item.movement], item.caseSizeMm ? `${item.caseSizeMm} mm` : null, item.hasBox ? 'caja' : null, item.hasPapers ? 'papeles' : null].filter(Boolean).join(' · ');

  /** The piece's preview window; "Editar" opens its edit panel in the list. */
  function showPreview(item) {
    openPreview(item, {
      no: itemNo(item), title: itemTitle(item), price: formatMoney(item.priceUsd), statusLabel: STATUS_LABEL[item.status],
      detail: watchDetail(item), badge: onSiteBadge(item.onSite),
    }, () => {
      if (!state.open.has(item.id)) { state.open.add(item.id); replaceItem(item); }
      list.querySelector(`[data-id="${item.id}"]`)?.scrollIntoView({ block: 'start' });
    });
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
        el('div', { class: 'item-id' },
          thumb(item, itemTitle(item), () => showPreview(item)),
          el('div', {},
            el('p', { class: 'item-no' }, `N.º ${itemNo(item)}`),
            el('h3', { class: 'item-title' }, itemTitle(item)),
            el('p', { class: 'muted small' }, watchDetail(item)))),
        el('p', { class: 'price' }, formatMoney(item.priceUsd))),
      el('p', { class: `badge ${badge.tone}` }, badge.text),
      statusButtons,
      item.status === 'Sold' && (isOwner || me.role === 'sales') ? el('div', {}, el('button', { type: 'button', class: 'link', onclick: () => askSale({ item, title: itemTitle(item) }) }, 'Registrar o cambiar la venta')) : null,
      el('button', { type: 'button', class: 'link', 'aria-expanded': String(open), onclick: () => { if (open && !confirmLeave()) return; setDirty(false); open ? state.open.delete(item.id) : state.open.add(item.id); replaceItem(item); } }, open ? 'Cerrar' : 'Editar'));
    if (open) node.append(editPanel(item));
    return node;
  }

  /** "Eliminar pieza": owners only, and only offered for a piece that is Available and not on the site. The Worker decides again. */
  function deleteBlock(item) {
    // 'unknown' = the panel has never published (production today), so the Worker's own check decides; 'live' and a changed published piece never qualify.
    const eligible = item.status === 'Available' && (['off', 'unknown'].includes(item.onSite.state) || (item.onSite.state === 'pending' && item.onSite.isNew));
    if (!isOwner || !eligible) return null;
    const note = el('p', { class: 'hint', role: 'alert' });
    const btn = el('button', { type: 'button', class: 'btn danger', onclick: async () => {
      note.textContent = '';
      if (!window.confirm(`¿Eliminar ${itemTitle(item)} (${itemNo(item)})?\n\nEsta pieza todavía no salió en el sitio. Se borra del inventario y no se puede deshacer.`)) return;
      btn.disabled = true;
      try {
        await api(`/admin/api/inventory/${item.id}`, { method: 'DELETE', body: { confirm: item.id } });
        setDirty(false);
        state.items = state.items.filter((x) => x.id !== item.id);
        state.open.delete(item.id);
        drawList();
        toast(`${itemTitle(item)} (${itemNo(item)}) se eliminó.`);
      } catch (err) {
        note.textContent = err.message;
        btn.disabled = false;
      }
    } }, 'Eliminar pieza');
    return el('div', { class: 'danger-zone' },
      el('h4', {}, 'Eliminar'),
      el('p', { class: 'hint' }, 'Solo para una pieza hecha en el panel que todavía no salió en el sitio (por ejemplo, una prueba o un error). Una pieza vendida, reservada o ya publicada no se puede eliminar.'),
      btn, note);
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
      canEditSpecs ? photoBlock(item) : null,
      errors,
      el('button', { type: 'submit', class: 'btn primary' }, 'Guardar'),
      el('h4', {}, 'Historial'),
      history,
      deleteBlock(item));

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

  const newButton = canEditSpecs ? el('div', { class: 'row' }, el('button', { type: 'button', class: 'btn primary', onclick: () => showNew() }, 'Nueva pieza')) : null;
  root.replaceChildren(bar.node, ...(newButton ? [newButton] : []), newBox, search, chips, count, list);
  try {
    const data = await api('/admin/api/inventory');
    state.items = data.items;
    bar.set(data.publish);
    drawList();
  } catch (err) {
    root.replaceChildren(el('p', { class: 'notice error' }, err.message));
  }
}
