// Coleccionables (monedas, billetes y medallas): the third catalog. List, one-tap status, price / specs, photo, history, new piece. Spanish throughout.
// One row = one physical piece (a coin in its slab). Separate from Relojes and Joyas on purpose: its own tab, its own routes, its own fields.
// The fixed lists (grade, fineness, grader, category) come from the server with the list, so there is one definition.
import { askSale } from './sale-prompt.js';
import { api, el, toast, uploadFile } from './dom.js';
import { confirmLeave, setDirty, trackForm } from './guard.js';
import { facetBar } from './facets.js';
import { createPlaces, forgetPlaces, redrawWhere, storageBlock, whereLine } from './storage.js';
import { COLLECTIBLE_FACETS, locationFacet } from './facet-format.js';
import { openPreview, thumb } from './piece-preview.js';
import { openFocused } from './focus.js';
import { STATUS_LABEL, STATUSES, formatMoney } from './format.js';
import {
  CATEGORY_LABEL, CATEGORY_PLURAL, GRADER_LABEL, FILTERS, filterCollectibles, collectibleDetail, collectibleEventLine, collectibleFieldErrors, collectibleNo, collectibleTitle, finenessLabel,
} from './collectible-format.js';

const PHOTO_MAX = 6 * 1024 * 1024;

export async function renderCollectibles(root, me, { focus } = {}) {
  const canEditSpecs = me.role === 'owner' || me.role === 'editor';
  const buyerOpts = { canBuyer: me.role === 'owner' || me.role === 'sales', role: me.role }; // who bought is personal data: the owner and sales record it
  const isOwner = me.role === 'owner';
  const state = { items: [], q: '', status: 'all', category: 'all', open: new Set(), lists: { grades: [], gradeEndings: {}, finenesses: [], graders: ['none', 'PCGS', 'NGC', 'PMG', 'other'] } };

  const list = el('div', { class: 'list' });
  const places = createPlaces();
  const facets = facetBar({ facets: [...COLLECTIBLE_FACETS, locationFacet(() => places.list)], onChange: () => drawList() });   // by what the piece is
  const visible = () => facets.apply(filterCollectibles(state.items, state));
  const newBox = el('div', {});

  function field(label, input, error) {
    return el('label', { class: 'field' }, el('span', {}, label), input, error ? el('span', { class: 'field-error' }, error) : null);
  }
  const select = (options, selected) => el('select', {}, options.map(([v, l]) => el('option', { value: v, selected: String(selected ?? '') === String(v) }, l)));
  const categorySelect = (selected) => select(Object.entries(CATEGORY_LABEL), selected);
  const graderSelect = (selected) => select(state.lists.graders.map((g) => [g, GRADER_LABEL[g] || g]), selected);
  const gradeSelect = (selected) => select([['', 'Sin grado'], ...state.lists.grades.map((g) => [g, /^\d+$/.test(g) ? `${g} (billete)` : g])], selected);
  const finenessSelect = (selected) => select([['', 'No se sabe'], ...state.lists.finenesses.map((n) => [n, finenessLabel(n)])], selected);

  /**
   * The certificate number only applies when a grader certified the piece: the field is hidden (and sent empty) while "Sin certificado" is chosen.
   * Returns the label node to place in the form.
   */
  function certField(graderEl, cert) {
    const wrap = field('N.º de certificado', cert);
    const sync = () => { wrap.hidden = graderEl.value === 'none'; if (wrap.hidden) cert.value = ''; };
    graderEl.addEventListener('change', sync);
    sync();
    return wrap;
  }

  /** A grade is shown as two choices, the grade and its ending ("MS 65" + "RD"); the server keeps them as one text. */
  function gradePicker(current) {
    const [, base = '', ending = ''] = /^(.*?\d+)(?: (.+))?$/.exec(current || '') || [];
    const grade = gradeSelect(base);
    const end = el('select', {});
    const wrap = field('Terminación', end);
    const sync = (keep) => {
      const options = !grade.value || /^\d+$/.test(grade.value) ? [] : state.lists.gradeEndings[grade.value.split(' ')[0]] || state.lists.gradeEndings.other || [];
      end.replaceChildren(...[['', 'Ninguna'], ...options.map((o) => [o, o])].map(([v, l]) => el('option', { value: v, selected: v === keep }, l)));
      wrap.hidden = !options.length;
    };
    grade.addEventListener('change', () => sync(end.value));
    sync(ending);
    return { grade, end, wrap };
  }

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
      const out = await api(`/admin/api/collectibles/${item.id}`, { method: 'PATCH', body: { ...patch, expectedUpdatedAt: item.updatedAt } });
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
    return (await uploadFile(`/admin/api/photos/collectibles/${encodeURIComponent(item.id)}`, file)).item;
  }

  function photoBlock(item) {
    const note = el('p', { class: 'hint', 'aria-live': 'polite' }, item.photo ? 'Foto subida desde el panel.' : 'Esta pieza todavía no tiene foto.');
    const img = el('img', { class: 'watch-photo', alt: `Foto de ${item.titleEs}`, loading: 'lazy', hidden: !item.photo });
    if (item.photo) img.src = item.photo.url;
    img.addEventListener('error', () => { img.hidden = true; note.textContent = 'La foto se guardó, pero no se pudo mostrar aquí.'; });
    const file = el('input', { type: 'file', accept: 'image/jpeg,image/png', 'aria-label': 'Elegir una foto' });
    const status = el('p', { class: 'hint', 'aria-live': 'polite' }, 'JPG o PNG, hasta 6 MB. Cada pieza lleva su propia foto, mejor con fondo liso y la pieza centrada.');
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

  /** The spec inputs shared by "Nueva pieza" and the edit panel. `v` = the piece's current values (empty for a new one). */
  function specInputs(v = {}) {
    const picker = gradePicker(v.grade);
    const s = {
      category: categorySelect(v.category || 'coin'),
      titleEs: el('input', { type: 'text', maxlength: '100', autocomplete: 'off', value: v.titleEs || '', placeholder: 'Ej. Balboa 1931' }),
      titleEn: el('input', { type: 'text', maxlength: '100', autocomplete: 'off', value: v.titleEn || '', placeholder: 'Opcional' }),
      issuerCountry: el('input', { type: 'text', maxlength: '2', autocomplete: 'off', value: v.issuerCountry || '', placeholder: 'PA', 'aria-label': 'País, código de 2 letras' }),
      denomination: el('input', { type: 'text', maxlength: '60', autocomplete: 'off', value: v.denomination || '', placeholder: 'Ej. 1 balboa' }),
      year: el('input', { type: 'text', maxlength: '40', autocomplete: 'off', value: v.year || '', placeholder: 'Ej. 1931' }),
      mintMark: el('input', { type: 'text', maxlength: '20', autocomplete: 'off', value: v.mintMark || '' }),
      catalogRef: el('input', { type: 'text', maxlength: '40', autocomplete: 'off', value: v.catalogRef || '', placeholder: 'Ej. KM 14' }),
      material: el('input', { type: 'text', maxlength: '80', autocomplete: 'off', value: v.material || '', placeholder: 'Ej. Plata' }),
      fineness: finenessSelect(v.fineness),
      weightG: el('input', { type: 'text', inputmode: 'decimal', value: v.weightG ? String(v.weightG) : '', placeholder: 'Gramos' }),
      diameterMm: el('input', { type: 'text', inputmode: 'decimal', value: v.diameterMm ? String(v.diameterMm) : '', placeholder: 'Opcional' }),
      grader: graderSelect(v.grader || 'none'),
      grade: picker.grade,
      gradeEnding: picker.end,
      certNumber: el('input', { type: 'text', maxlength: '40', autocomplete: 'off', value: v.certNumber || '' }),
      internalCode: el('input', { type: 'text', maxlength: '40', autocomplete: 'off', value: v.internalCode || '', placeholder: 'El de la tienda (Excel)' }),
    };
    const nodes = [
      field('Tipo', s.category), field('Título (español)', s.titleEs), field('Título (inglés)', s.titleEn),
      field('País de origen (2 letras)', s.issuerCountry), field('Denominación', s.denomination), field('Año', s.year),
      field('Marca de ceca', s.mintMark), field('N.º de catálogo', s.catalogRef),
      field('Metal', s.material), field('Pureza', s.fineness), field('Peso (g)', s.weightG), field('Diámetro (mm)', s.diameterMm),
      field('Quién la graduó', s.grader), field('Grado', s.grade), picker.wrap, certField(s.grader, s.certNumber), field('Código interno de la tienda', s.internalCode),
    ];
    return { s, nodes };
  }
  /** The body the server reads, from the inputs (numbers and the empty choices as text: the server validates them). */
  const specBody = (s) => ({
    category: s.category.value, titleEs: s.titleEs.value, titleEn: s.titleEn.value, issuerCountry: s.issuerCountry.value, denomination: s.denomination.value,
    year: s.year.value, mintMark: s.mintMark.value, catalogRef: s.catalogRef.value, material: s.material.value, fineness: s.fineness.value,
    weightG: s.weightG.value, diameterMm: s.diameterMm.value, grader: s.grader.value, grade: [s.grade.value, s.gradeEnding.value].filter(Boolean).join(' '), certNumber: s.certNumber.value.trim(), internalCode: s.internalCode.value,
  });

  // ── Nueva pieza: an owner's piece goes straight in; an editor's waits in Coleccionables por aprobar ──
  function showNew() {
    const { s, nodes } = specInputs();
    const price = el('input', { type: 'text', inputmode: 'numeric', autocomplete: 'off', placeholder: 'USD' });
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
        const out = await api('/admin/api/collectibles', { method: 'POST', body: { ...specBody(s), priceUsd: price.value.trim().replace(/[$,\s]/g, '') } });
        if (out.pending) {
          // An editor's piece: it waits for an owner. Its photo goes to the draft and is attached on approval.
          let note = '';
          if (file) {
            try { await uploadFile(`/admin/api/collectible-drafts/${out.draft.id}/photo`, file); } catch (err) { note = ` La foto no se pudo subir (${err.message}); agréguela en la lista por aprobar.`; }
          }
          setDirty(false);
          newBox.replaceChildren();
          toast(`${out.draft.titleEs} se envió a aprobación. Un propietario la revisa en «Coleccionables por aprobar».${note}`, { tone: note ? 'warn' : 'ok' });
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
        toast(`${item.titleEs} agregada como ${collectibleNo(item)}.${note}`, { tone: note ? 'warn' : 'ok' });
        list.querySelector(`[data-id="${item.id}"]`)?.scrollIntoView({ block: 'start' });
      } catch (err) {
        const fields = err.data?.fields || {};
        errors.textContent = Object.keys(fields).length ? collectibleFieldErrors(fields) : err.message;
        submit.disabled = false;
      }
    } },
      el('h3', {}, 'Nueva moneda, billete o medalla'),
      el('p', { class: 'hint' }, isOwner
        ? 'Obligatorios: tipo, título en español, país, año, metal, peso y precio. Una pieza es una sola unidad física: si tiene varias iguales, agréguelas una por una. Se guarda con un número nuevo (PC-…) que no se reutiliza.'
        : 'Obligatorios: tipo, título en español, país, año, metal, peso y precio. La pieza espera en «Coleccionables por aprobar» hasta que un propietario la apruebe; entonces recibe su número (PC-…).'),
      ...nodes, field('Precio (USD)', price),
      field('Foto de esta pieza (opcional ahora; JPG o PNG, hasta 6 MB)', photo),
      errors);
    form.append(el('div', { class: 'row' }, submit, el('button', { type: 'button', class: 'btn', onclick: () => { if (!confirmLeave()) return; setDirty(false); newBox.replaceChildren(); } }, 'Cancelar')));
    trackForm(form);
    newBox.replaceChildren(form);
    s.titleEs.focus();
  }

  // ── one card ──
  /** The piece's preview window; "Editar" opens its edit panel in the list. */
  function showPreview(item) {
    openPreview(item, {
      no: collectibleNo(item), title: collectibleTitle(item), price: formatMoney(item.priceUsd), statusLabel: STATUS_LABEL[item.status],
      detail: [CATEGORY_LABEL[item.category] || item.category, collectibleDetail(item)].filter(Boolean).join(' · '), badge: null,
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
  const storage = (item) => storageBlock(item, { places, kind: 'collectible', canEdit: canEditSpecs, onSaved: redrawPlaces, onPlacesChanged: placesChanged });

  function card(item) {
    const open = state.open.has(item.id);
    const statusButtons = el('div', { class: 'seg', role: 'group', 'aria-label': 'Estado' },
      STATUSES.map((s) => el('button', { type: 'button', class: `seg-btn s-${s}`, 'aria-pressed': String(item.status === s), onclick: () => setStatus(item, s) }, STATUS_LABEL[s])));
    const node = el('article', { class: 'item', 'data-id': item.id },
      el('div', { class: 'item-head' },
        el('div', { class: 'item-id' },
          thumb(item, collectibleTitle(item), () => showPreview(item)),
          el('div', {},
            el('p', { class: 'item-no' }, `N.º ${collectibleNo(item)} · ${CATEGORY_LABEL[item.category] || item.category}${item.internalCode ? ` · ${item.internalCode}` : ''}`),
            el('h3', { class: 'item-title' }, collectibleTitle(item)),
            el('p', { class: 'muted small' }, collectibleDetail(item)),
            whereLine(places, item, { withCode: false }))),
        el('p', { class: 'price' }, formatMoney(item.priceUsd))),
      item.status === 'Available' && !item.photo ? el('p', { class: 'hint' }, 'Sin foto: no sale en el sitio.') : null,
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
      if (!window.confirm(`¿Eliminar ${item.titleEs} (${collectibleNo(item)})?\n\nSe borra del inventario y no se puede deshacer.`)) return;
      btn.disabled = true;
      try {
        await api(`/admin/api/collectibles/${item.id}`, { method: 'DELETE', body: { confirm: item.id } });
        setDirty(false);
        state.items = state.items.filter((x) => x.id !== item.id);
        state.open.delete(item.id);
        drawList();
        toast(`${item.titleEs} (${collectibleNo(item)}) se eliminó.`);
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
    const spec = canEditSpecs ? specInputs(item) : null;
    const history = el('ul', { class: 'history' });
    const errors = el('p', { class: 'field-error', role: 'alert' });
    const form = el('form', { class: 'panel', novalidate: true, onsubmit: async (ev) => {
      ev.preventDefault();
      const patch = {};
      const money = price.value.trim().replace(/[$,\s]/g, '');
      if (money !== String(item.priceUsd)) patch.priceUsd = money;
      if (spec) {
        const now = specBody(spec.s);
        const was = {
          category: item.category, titleEs: item.titleEs, titleEn: item.titleEn, issuerCountry: item.issuerCountry, denomination: item.denomination, year: item.year,
          mintMark: item.mintMark, catalogRef: item.catalogRef, material: item.material, fineness: item.fineness == null ? '' : String(item.fineness),
          weightG: item.weightG ? String(item.weightG) : '', diameterMm: item.diameterMm ? String(item.diameterMm) : '', grader: item.grader, grade: item.grade,
          certNumber: item.certNumber, internalCode: item.internalCode || '',
        };
        for (const k of Object.keys(was)) if (String(now[k]).trim() !== String(was[k])) patch[k] = now[k];
      }
      if (!Object.keys(patch).length) { errors.textContent = 'No hay cambios que guardar.'; return; }
      errors.textContent = '';
      try {
        const out = await api(`/admin/api/collectibles/${item.id}`, { method: 'PATCH', body: { ...patch, expectedUpdatedAt: item.updatedAt } });
        setDirty(false);
        replaceItem(out.item);
        toast('Guardado.');
      } catch (err) {
        if (err.code === 'conflict' && err.data?.item) replaceItem(err.data.item);
        const fields = err.data?.fields || {};
        errors.textContent = Object.keys(fields).length ? collectibleFieldErrors(fields) : err.message;
      }
    } },
      field('Precio (USD)', price),
      spec ? spec.nodes : null,
      canEditSpecs ? photoBlock(item) : null,
      errors,
      el('button', { type: 'submit', class: 'btn primary' }, 'Guardar'),
      el('h4', {}, 'Historial'),
      history,
      deleteBlock(item));
    trackForm(form);
    api(`/admin/api/collectibles/${item.id}`).then((d) => {
      history.replaceChildren(...(d.events.length ? d.events.map((e) => el('li', {}, collectibleEventLine(e))) : [el('li', { class: 'muted' }, 'Sin cambios registrados.')]));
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
      : 'Todavía no hay monedas, billetes ni medallas en el inventario.' + (isOwner ? ' Use «Nueva moneda, billete o medalla» para agregar la primera.' : canEditSpecs ? ' Use «Nueva moneda, billete o medalla»: un propietario la aprueba.' : ' Un propietario las agrega.');
    list.replaceChildren(...(shown.length ? shown.map(card) : [el('p', { class: 'muted' }, empty)]));
    drawCount();
  }

  const search = el('input', { type: 'search', class: 'search', placeholder: 'Buscar número, título, país, año, grado, certificado o código', 'aria-label': 'Buscar', oninput: (e) => { state.q = e.target.value; drawList(); } });
  const statusChips = el('div', { class: 'chips', role: 'group', 'aria-label': 'Filtrar por estado' });
  const categoryChips = el('div', { class: 'chips', role: 'group', 'aria-label': 'Filtrar por tipo' });
  function drawChips() {
    statusChips.replaceChildren(...FILTERS.map(([v, l]) => el('button', { type: 'button', class: 'chip', 'aria-pressed': String(state.status === v), onclick: () => { state.status = v; drawChips(); drawList(); } }, l)));
    const present = new Set(state.items.map((i) => i.category));
    const cats = [['all', 'Todos los tipos'], ...Object.keys(CATEGORY_PLURAL).filter((c) => present.has(c)).map((c) => [c, CATEGORY_PLURAL[c]])];
    categoryChips.replaceChildren(...cats.map(([v, l]) => el('button', { type: 'button', class: 'chip', 'aria-pressed': String(state.category === v), onclick: () => { state.category = v; drawChips(); drawList(); } }, l)));
  }

  const newButton = canEditSpecs ? el('div', { class: 'row' }, el('button', { type: 'button', class: 'btn primary', onclick: () => showNew() }, 'Nueva moneda, billete o medalla')) : null;
  root.replaceChildren(el('div', { class: 'catalog-stack' }, el('p', { class: 'hint' }, 'Tercer catálogo, aparte de los relojes y las joyas. Cada fila es una pieza física con su propia foto. Al publicar salen en el sitio las piezas disponibles que tengan foto.'), ...(newButton ? [newButton] : []), newBox, search, statusChips, categoryChips, facets.node, list));
  try {
    const [data] = await Promise.all([api('/admin/api/collectibles'), places.load()]);
    state.items = data.items;
    state.lists = { grades: data.grades || [], gradeEndings: data.gradeEndings || {}, finenesses: data.finenesses || [], graders: data.graders || state.lists.graders };
    drawChips();
    openFocused(focus, state, list, drawList);
  } catch (err) {
    root.replaceChildren(el('p', { class: 'notice error' }, err.message));
  }
}
