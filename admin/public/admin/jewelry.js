// Joyas y gemas: the second catalog. List, one-tap status, price / specs, photo, history, new piece. Spanish throughout.
// Separate from Inventario (watches) on purpose: its own tab, its own routes, its own fields.
import { askSale } from './sale-prompt.js';
import { api, el, toast, uploadFile } from './dom.js';
import { confirmLeave, setDirty, trackForm } from './guard.js';
import { facetBar } from './facets.js';
import { createPlaces, forgetPlaces, redrawWhere, storageBlock, whereLine } from './storage.js';
import { JEWEL_FACETS, locationFacet } from './facet-format.js';
import { openPreview, thumb } from './piece-preview.js';
import { openFocused } from './focus.js';
import { STATUS_LABEL, STATUSES, formatMoney } from './format.js';
import { CATEGORY_LABEL, CATEGORY_PLURAL, FILTERS, filterJewels, jewelDetail, jewelEventLine, jewelFieldErrors, jewelNo, jewelTitle } from './jewelry-format.js';

const PHOTO_MAX = 6 * 1024 * 1024;

export async function renderJewelry(root, me, { focus } = {}) {
  const canEditSpecs = me.role === 'owner' || me.role === 'editor';
  const buyerOpts = { canBuyer: me.role === 'owner' || me.role === 'sales', role: me.role }; // who bought is personal data: the owner and sales record it
  const isOwner = me.role === 'owner';
  const state = { items: [], q: '', status: 'all', category: 'all', open: new Set() };

  const list = el('div', { class: 'list' });
  const places = createPlaces();
  const facets = facetBar({ facets: [...JEWEL_FACETS, locationFacet(() => places.list)], onChange: () => drawList() });   // by what the piece is
  const visible = () => facets.apply(filterJewels(state.items, state));
  const newBox = el('div', {});

  function field(label, input, error) {
    return el('label', { class: 'field' }, el('span', {}, label), input, error ? el('span', { class: 'field-error' }, error) : null);
  }
  const categorySelect = (selected) => el('select', {}, Object.entries(CATEGORY_LABEL).map(([v, l]) => el('option', { value: v, selected: selected === v }, l)));

  // ── saving ──
  function replaceItem(item) {
    const i = state.items.findIndex((x) => x.id === item.id);
    if (i >= 0) state.items[i] = item;
    const old = list.querySelector(`[data-id="${item.id}"]`);
    if (old) old.replaceWith(card(item));
    drawCount();
  }

  async function save(item, patch) {
    try {
      const out = await api(`/admin/api/jewelry/${item.id}`, { method: 'PATCH', body: { ...patch, expectedUpdatedAt: item.updatedAt } });
      replaceItem(out.item);
      return out;
    } catch (err) {
      if (err.code === 'conflict' && err.data?.item) replaceItem(err.data.item);
      toast(err.message, { tone: 'error' });
      return null;
    }
  }

  async function setStatus(item, status) {
    if (status === item.status) return;
    const before = item.status;
    const out = await save(item, { status });
    if (out) toast(`${item.titleEs}: ${STATUS_LABEL[status]}.`, { action: { label: 'Deshacer', run: () => save(out.item, { status: before }) } });
    if (out?.sale) askSale(out.sale, buyerOpts); // the sale was recorded: confirm the price charged and the campaign
  }

  // ── photo ──
  async function sendPhoto(item, file) {
    if (!/^image\/(jpeg|png)$/.test(file.type)) throw new Error('La foto debe ser JPG o PNG.');
    if (file.size > PHOTO_MAX) throw new Error('La imagen pesa más de 6 MB. Reduzca su tamaño e intente de nuevo.');
    return (await uploadFile(`/admin/api/photos/jewelry/${encodeURIComponent(item.id)}`, file)).item;
  }

  function photoBlock(item) {
    const note = el('p', { class: 'hint', 'aria-live': 'polite' }, item.photo ? 'Foto subida desde el panel.' : 'Esta pieza todavía no tiene foto.');
    const img = el('img', { class: 'watch-photo', alt: `Foto de ${item.titleEs}`, loading: 'lazy', hidden: !item.photo });
    if (item.photo) img.src = item.photo.url;
    img.addEventListener('error', () => { img.hidden = true; note.textContent = 'La foto se guardó, pero no se pudo mostrar aquí.'; });
    const file = el('input', { type: 'file', accept: 'image/jpeg,image/png', 'aria-label': 'Elegir una foto' });
    const status = el('p', { class: 'hint', 'aria-live': 'polite' }, 'JPG o PNG, hasta 6 MB. Mejor con fondo liso y la pieza centrada.');
    file.addEventListener('change', async () => {
      const f = file.files?.[0];
      if (!f) return;
      status.textContent = 'Subiendo…';
      file.disabled = true;
      try {
        replaceItem(await sendPhoto(item, f));
        toast('Foto guardada.');
      } catch (err) {
        if (err.code === 'conflict' && err.data?.item) replaceItem(err.data.item);
        status.textContent = err.message;
        file.value = '';
        file.disabled = false;
      }
    });
    return el('div', { class: 'photo-block' }, el('h4', {}, 'Foto'), img, note, file, status);
  }

  // ── Nueva joya: an owner's piece goes straight in; an editor's waits in Joyas por aprobar ──
  function showNew() {
    const f = {
      category: categorySelect('ring'),
      titleEs: el('input', { type: 'text', maxlength: '100', autocomplete: 'off', placeholder: 'Ej. Anillo solitario' }),
      titleEn: el('input', { type: 'text', maxlength: '100', autocomplete: 'off', placeholder: 'Opcional' }),
      reference: el('input', { type: 'text', maxlength: '40', autocomplete: 'off' }),
      material: el('input', { type: 'text', maxlength: '80', autocomplete: 'off', placeholder: 'Ej. Oro 18k' }),
      weightG: el('input', { type: 'text', inputmode: 'decimal', placeholder: '0 = se desconoce' }),
      stones: el('input', { type: 'text', maxlength: '120', autocomplete: 'off', placeholder: 'Ej. Diamante 0.50 ct' }),
      priceUsd: el('input', { type: 'text', inputmode: 'numeric', autocomplete: 'off', placeholder: 'USD' }),
    };
    const box = el('input', { type: 'checkbox' });
    const cert = el('input', { type: 'checkbox' });
    const photo = el('input', { type: 'file', accept: 'image/jpeg,image/png', 'aria-label': 'Elegir una foto' });
    const errors = el('p', { class: 'field-error', role: 'alert' });
    const submit = el('button', { type: 'submit', class: 'btn primary' }, isOwner ? 'Agregar pieza' : 'Enviar a aprobación');
    const form = el('form', { class: 'panel', novalidate: true, onsubmit: async (ev) => {
      ev.preventDefault();
      errors.textContent = '';
      const file = photo.files?.[0] || null;
      if (file && !/^image\/(jpeg|png)$/.test(file.type)) { errors.textContent = 'La foto debe ser JPG o PNG.'; return; }
      submit.disabled = true;
      try {
        const out = await api('/admin/api/jewelry', { method: 'POST', body: {
          category: f.category.value, titleEs: f.titleEs.value, titleEn: f.titleEn.value, reference: f.reference.value, material: f.material.value,
          weightG: f.weightG.value || '0', stones: f.stones.value, priceUsd: f.priceUsd.value.trim().replace(/[$,\s]/g, ''), hasBox: box.checked, hasCertificate: cert.checked,
        } });
        if (out.pending) {
          // An editor's piece: it waits for an owner. Its photo goes to the draft and is attached on approval.
          let note = '';
          if (file) {
            try { await uploadFile(`/admin/api/jewelry-drafts/${out.draft.id}/photo`, file); } catch (err) { note = ` La foto no se pudo subir (${err.message}); agréguela en la lista por aprobar.`; }
          }
          setDirty(false);
          newBox.replaceChildren();
          toast(`${out.draft.titleEs} se envió a aprobación. Un propietario la revisa en «${out.draft.category === 'gem' ? 'Gemas' : 'Joyas'} por aprobar».${note}`, { tone: note ? 'warn' : 'ok' });
          return;
        }
        let item = out.item;
        let note = '';
        if (file) {
          try { item = await sendPhoto(item, file); } catch (err) { note = ` La foto no se pudo subir (${err.message}); súbala desde Editar.`; }
        }
        state.items.push(item);
        state.open.add(item.id);
        state.q = ''; state.status = 'all'; state.category = 'all';
        search.value = '';
        facets.clear();
        drawChips();
        setDirty(false);
        newBox.replaceChildren();
        drawList();
        toast(`${item.titleEs} agregada como ${jewelNo(item)}.${note}`, { tone: note ? 'warn' : 'ok' });
        list.querySelector(`[data-id="${item.id}"]`)?.scrollIntoView({ block: 'start' });
      } catch (err) {
        const fields = err.data?.fields || {};
        errors.textContent = Object.keys(fields).length ? jewelFieldErrors(fields) : err.message;
        submit.disabled = false;
      }
    } },
      el('h3', {}, 'Nueva joya o gema'),
      el('p', { class: 'hint' }, isOwner
        ? 'Tipo, título en español y precio son obligatorios. Se guarda con un número nuevo (PJ-… para joyas, PG-… para gemas) que no se reutiliza. Todavía no hay página pública de joyas: la pieza queda en el inventario.'
        : 'Tipo, título en español y precio son obligatorios. La pieza espera en «Joyas por aprobar» (o «Gemas por aprobar», si es una gema) hasta que un propietario la apruebe; entonces recibe su número (PJ-… o PG-…).'),
      field('Tipo', f.category), field('Título (español)', f.titleEs), field('Título (inglés)', f.titleEn), field('Referencia', f.reference),
      field('Material', f.material), field('Peso (g)', f.weightG), field('Piedras', f.stones), field('Precio (USD)', f.priceUsd),
      el('div', { class: 'checks' },
        el('label', { class: 'check' }, box, el('span', {}, 'Con estuche')),
        el('label', { class: 'check' }, cert, el('span', {}, 'Con certificado'))),
      field('Foto (opcional ahora; JPG o PNG, hasta 6 MB)', photo),
      errors);
    form.append(el('div', { class: 'row' }, submit, el('button', { type: 'button', class: 'btn', onclick: () => { if (!confirmLeave()) return; setDirty(false); newBox.replaceChildren(); } }, 'Cancelar')));
    trackForm(form);
    newBox.replaceChildren(form);
    f.titleEs.focus();
  }

  // ── one card ──
  /** The piece's preview window; "Editar" opens its edit panel in the list. */
  function showPreview(item) {
    openPreview(item, {
      no: jewelNo(item), title: jewelTitle(item), price: formatMoney(item.priceUsd), statusLabel: STATUS_LABEL[item.status],
      detail: [CATEGORY_LABEL[item.category] || item.category, jewelDetail(item)].filter(Boolean).join(' · '), badge: null,
    }, () => {
      if (!state.open.has(item.id)) { state.open.add(item.id); replaceItem(item); }
      list.querySelector(`[data-id="${item.id}"]`)?.scrollIntoView({ block: 'start' });
    });
  }

  // "Anotar o cambiar el comprador": the sale of a piece that is already Vendido, opened again (owner and sales).
  async function openBuyer(itemId) {
    try {
      const { sale } = await api(`/admin/api/sales/item/${itemId}`);
      if (!sale) { toast('Esta pieza no tiene una venta registrada.', { tone: 'warn' }); return; }
      await askSale(sale, buyerOpts);
    } catch (e) { toast(e.message, { tone: 'error' }); }
  }

  // ── where it is kept ──
  const redrawPlaces = () => { redrawWhere(list, places, state.items); drawCount(); };
  const placesChanged = () => { forgetPlaces(places, state.items); if (facets.prune(state.items)) drawList(); else redrawPlaces(); };
  const storage = (item) => storageBlock(item, { places, kind: 'jewel', canEdit: canEditSpecs, onSaved: redrawPlaces, onPlacesChanged: placesChanged });

  // ── one card ──
  function card(item) {
    const open = state.open.has(item.id);
    const statusButtons = el('div', { class: 'seg', role: 'group', 'aria-label': 'Estado' },
      STATUSES.map((s) => el('button', { type: 'button', class: `seg-btn s-${s}`, 'aria-pressed': String(item.status === s), onclick: () => setStatus(item, s) }, STATUS_LABEL[s])));
    const node = el('article', { class: 'item', 'data-id': item.id },
      el('div', { class: 'item-head' },
        el('div', { class: 'item-id' },
          thumb(item, jewelTitle(item), () => showPreview(item)),
          el('div', {},
            el('p', { class: 'item-no' }, `N.º ${jewelNo(item)} · ${CATEGORY_LABEL[item.category] || item.category}`),
            el('h3', { class: 'item-title' }, jewelTitle(item)),
            el('p', { class: 'muted small' }, jewelDetail(item)),
            whereLine(places, item))),
        el('p', { class: 'price' }, formatMoney(item.priceUsd))),
      statusButtons,
      item.status === 'Sold' && buyerOpts.canBuyer ? el('div', {}, el('button', { type: 'button', class: 'link', onclick: () => openBuyer(item.id) }, 'Anotar o cambiar el comprador')) : null,
      el('button', { type: 'button', class: 'btn', 'aria-expanded': String(open), onclick: () => { if (open && !confirmLeave()) return; setDirty(false); open ? state.open.delete(item.id) : state.open.add(item.id); replaceItem(item); } }, open ? 'Cerrar' : 'Editar pieza'));
    if (open) node.append(storage(item), editPanel(item));
    return node;
  }

  function deleteBlock(item) {
    if (!isOwner || item.status !== 'Available') return null;
    const note = el('p', { class: 'hint', role: 'alert' });
    const btn = el('button', { type: 'button', class: 'btn danger', onclick: async () => {
      note.textContent = '';
      if (!window.confirm(`¿Eliminar ${item.titleEs} (${jewelNo(item)})?\n\nSe borra del inventario y no se puede deshacer.`)) return;
      btn.disabled = true;
      try {
        await api(`/admin/api/jewelry/${item.id}`, { method: 'DELETE', body: { confirm: item.id } });
        setDirty(false);
        state.items = state.items.filter((x) => x.id !== item.id);
        state.open.delete(item.id);
        drawList();
        toast(`${item.titleEs} (${jewelNo(item)}) se eliminó.`);
      } catch (err) {
        note.textContent = err.message;
        btn.disabled = false;
      }
    } }, 'Eliminar pieza');
    return el('div', { class: 'danger-zone' },
      el('h4', {}, 'Eliminar'),
      el('p', { class: 'hint' }, 'Solo para una pieza hecha en el panel que está Disponible (por ejemplo, una prueba o un error). Una pieza vendida o reservada se conserva.'),
      btn, note);
  }

  function editPanel(item) {
    const price = el('input', { type: 'text', inputmode: 'numeric', value: String(item.priceUsd), autocomplete: 'off' });
    const box = el('input', { type: 'checkbox', checked: item.hasBox });
    const cert = el('input', { type: 'checkbox', checked: item.hasCertificate });
    const spec = {};
    const specFields = [];
    if (canEditSpecs) {
      // A gem stays a gem and a jewel stays a jewel: the choice is limited to the item's own kind.
      const choices = Object.entries(CATEGORY_LABEL).filter(([v]) => (v === 'gem') === (item.kind === 'gem'));
      spec.category = el('select', {}, choices.map(([v, l]) => el('option', { value: v, selected: item.category === v }, l)));
      spec.titleEs = el('input', { type: 'text', value: item.titleEs, maxlength: '100' });
      spec.titleEn = el('input', { type: 'text', value: item.titleEn, maxlength: '100' });
      spec.reference = el('input', { type: 'text', value: item.reference, maxlength: '40' });
      spec.material = el('input', { type: 'text', value: item.material, maxlength: '80' });
      spec.weightG = el('input', { type: 'text', inputmode: 'decimal', value: String(item.weightG || ''), placeholder: '0 = se desconoce' });
      spec.stones = el('input', { type: 'text', value: item.stones, maxlength: '120' });
      specFields.push(
        field('Tipo', spec.category), field('Título (español)', spec.titleEs), field('Título (inglés)', spec.titleEn), field('Referencia', spec.reference),
        field('Material', spec.material), field('Peso (g)', spec.weightG), field('Piedras', spec.stones));
    }
    const history = el('ul', { class: 'history' });
    const errors = el('p', { class: 'field-error', role: 'alert' });
    const form = el('form', { class: 'panel', novalidate: true, onsubmit: async (ev) => {
      ev.preventDefault();
      const patch = {};
      const money = price.value.trim().replace(/[$,\s]/g, '');
      if (money !== String(item.priceUsd)) patch.priceUsd = money;
      if (box.checked !== item.hasBox) patch.hasBox = box.checked;
      if (cert.checked !== item.hasCertificate) patch.hasCertificate = cert.checked;
      if (canEditSpecs) {
        for (const k of ['titleEs', 'titleEn', 'reference', 'material', 'stones']) if (spec[k].value.trim() !== item[k]) patch[k] = spec[k].value;
        if (spec.category.value !== item.category) patch.category = spec.category.value;
        if (spec.weightG.value.trim() !== String(item.weightG || '')) patch.weightG = spec.weightG.value || '0';
      }
      if (!Object.keys(patch).length) { errors.textContent = 'No hay cambios que guardar.'; return; }
      errors.textContent = '';
      try {
        const out = await api(`/admin/api/jewelry/${item.id}`, { method: 'PATCH', body: { ...patch, expectedUpdatedAt: item.updatedAt } });
        setDirty(false);
        replaceItem(out.item);
        toast('Guardado.');
      } catch (err) {
        if (err.code === 'conflict' && err.data?.item) replaceItem(err.data.item);
        const fields = err.data?.fields || {};
        errors.textContent = Object.keys(fields).length ? jewelFieldErrors(fields) : err.message;
      }
    } },
      field('Precio (USD)', price),
      el('div', { class: 'checks' },
        el('label', { class: 'check' }, box, el('span', {}, 'Con estuche')),
        el('label', { class: 'check' }, cert, el('span', {}, 'Con certificado'))),
      specFields,
      canEditSpecs ? photoBlock(item) : null,
      errors,
      el('button', { type: 'submit', class: 'btn primary' }, 'Guardar'),
      el('h4', {}, 'Historial'),
      history,
      deleteBlock(item));
    trackForm(form);
    api(`/admin/api/jewelry/${item.id}`).then((d) => {
      history.replaceChildren(...(d.events.length ? d.events.map((e) => el('li', {}, jewelEventLine(e))) : [el('li', { class: 'muted' }, 'Sin cambios registrados.')]));
    }).catch(() => history.replaceChildren(el('li', { class: 'muted' }, 'No se pudo cargar el historial.')));
    return form;
  }

  // ── list and filters ──
  function drawCount() {
    facets.update(state.items, visible().length);
  }
  function drawList() {
    const shown = visible();
    const empty = state.items.length
      ? 'No hay piezas con ese filtro.'
      : 'Todavía no hay joyas ni gemas en el inventario.' + (isOwner ? ' Use «Nueva joya o gema» para agregar la primera.' : canEditSpecs ? ' Use «Nueva joya o gema»: un propietario la aprueba.' : ' Un propietario las agrega.');
    list.replaceChildren(...(shown.length ? shown.map(card) : [el('p', { class: 'muted' }, empty)]));
    drawCount();
  }

  const search = el('input', { type: 'search', class: 'search', placeholder: 'Buscar número, título, material, piedras o código', 'aria-label': 'Buscar', oninput: (e) => { state.q = e.target.value; drawList(); } });
  const statusChips = el('div', { class: 'chips', role: 'group', 'aria-label': 'Filtrar por estado' });
  const categoryChips = el('div', { class: 'chips', role: 'group', 'aria-label': 'Filtrar por tipo' });
  function drawChips() {
    statusChips.replaceChildren(...FILTERS.map(([v, l]) => el('button', { type: 'button', class: 'chip', 'aria-pressed': String(state.status === v), onclick: () => { state.status = v; drawChips(); drawList(); } }, l)));
    const present = new Set(state.items.map((i) => i.category));
    const cats = [['all', 'Todos los tipos'], ...Object.keys(CATEGORY_PLURAL).filter((c) => present.has(c)).map((c) => [c, CATEGORY_PLURAL[c]])];
    categoryChips.replaceChildren(...cats.map(([v, l]) => el('button', { type: 'button', class: 'chip', 'aria-pressed': String(state.category === v), onclick: () => { state.category = v; drawChips(); drawList(); } }, l)));
  }

  const newButton = canEditSpecs ? el('div', { class: 'row' }, el('button', { type: 'button', class: 'btn primary', onclick: () => showNew() }, 'Nueva joya o gema')) : null;
  root.replaceChildren(el('div', { class: 'catalog-stack' }, el('p', { class: 'hint' }, 'Segundo catálogo, aparte de los relojes. Todavía no tiene página pública ni publicación.'), ...(newButton ? [newButton] : []), newBox, search, statusChips, categoryChips, facets.node, list));
  try {
    const [data] = await Promise.all([api('/admin/api/jewelry'), places.load()]);
    state.items = data.items;
    drawChips();
    openFocused(focus, state, list, drawList);
  } catch (err) {
    root.replaceChildren(el('p', { class: 'notice error' }, err.message));
  }
}
