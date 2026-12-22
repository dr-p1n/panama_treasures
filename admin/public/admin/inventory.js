// Inventario: list, one-tap status, price / box / papers, history, and Publicar. Spanish throughout.
import { askSale } from './sale-prompt.js';
import { api, el, toast, uploadFile } from './dom.js';
import { withWhiteBackground } from './white-bg.js';
import { createPublishBar } from './publish-bar.js';
import { countUnregisteredBrands, renderBrandNames } from './brands.js';
import { openPreview, thumb } from './piece-preview.js';
import { confirmLeave, setDirty, trackForm } from './guard.js';
import { facetBar } from './facets.js';
import { createPlaces, forgetPlaces, redrawWhere, storageBlock, whereLine } from './storage.js';
import { WATCH_FACETS, locationFacet } from './facet-format.js';
import {
  fieldErrors, MOVEMENT_LABEL, STATUS_LABEL, STATUSES, eventLine, filterItems, formatMoney, itemNo, itemTitle,
  onSiteBadge, warningText, soldLast } from './format.js';

const FILTERS = [['all', 'Todas'], ['Available', 'Disponibles'], ['Reserved', 'Reservadas'], ['Sold', 'Vendidas'], ['off', 'Fuera del sitio'], ['noback', 'Sin foto de atrás']];

export async function renderInventory(root, me) {
  const canEditSpecs = me.role === 'owner' || me.role === 'editor';
  const isOwner = me.role === 'owner';
  const buyerOpts = { canBuyer: isOwner || me.role === 'sales', role: me.role }; // who bought is personal data: the owner and sales record it
  const state = { items: [], q: '', status: 'all', open: new Set() };

  const bar = createPublishBar({ slim: true });
  const list = el('div', { class: 'list' });
  const places = createPlaces();
  const facets = facetBar({ facets: [...WATCH_FACETS, locationFacet(() => places.list)], onChange: () => drawList() });   // by what the piece is
  const visible = () => facets.apply(filterItems(state.items, state));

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
    if (out?.sale) askSale(out.sale, buyerOpts); // the sale was recorded: confirm the price charged and the campaign (never blocks the screen)
  }


  // "Anotar o cambiar el comprador": the sale of a piece that is already Vendido, opened again (owner and sales).
  async function openBuyer(itemId) {
    try {
      const { sale } = await api(`/admin/api/sales/item/${itemId}`);
      if (!sale) { toast('Esta pieza no tiene una venta registrada.', { tone: 'warn' }); return; }
      await askSale(sale, buyerOpts);
    } catch (e) { toast(e.message, { tone: 'error' }); }
  }

  // ── photo: shown and replaced from the piece's panel; the same picker is used by "Nueva pieza" ──
  const PHOTO_MAX = 6 * 1024 * 1024;

  // Each watch has up to four photos, in the order of its page: front (the cover; required to be on the site), back (also required, but it
  // never keeps a piece off the site), and two optional ones, a side view and a detail.
  const SIDE = {
    front: {
      title: 'Foto de frente (obligatoria)', pick: 'Elegir la foto de frente', altOf: (item) => `Foto de frente de ${itemTitle(item)}`,
      uploaded: (item) => item.photo, sites: (item) => item.siteImages || [item.siteImage],
      saved: 'Foto de frente guardada. Pulse Publicar para que salga en el sitio.',
      missing: 'No se pudo mostrar la foto de frente aquí. Si el reloj está "En el sitio", la foto sí está publicada; sin foto no se publica.',
    },
    back: {
      title: 'Foto de atrás (obligatoria)', pick: 'Elegir la foto de atrás', altOf: (item) => `Foto de atrás de ${itemTitle(item)}`,
      uploaded: (item) => item.photoBack, sites: (item) => item.siteImagesBack || [item.siteImageBack],
      saved: 'Foto de atrás guardada. Pulse Publicar para que salga en el sitio.',
      missing: 'Todavía no tiene foto de atrás. Falta subirla; mientras tanto el reloj sale en el sitio con la de frente.',
    },
    side: {
      title: 'Foto lateral (opcional)', pick: 'Elegir la foto lateral', altOf: (item) => `Foto lateral de ${itemTitle(item)}`,
      uploaded: (item) => item.photoSide, sites: (item) => item.siteImagesSide || [],
      saved: 'Foto lateral guardada. Pulse Publicar para que salga en el sitio.',
      missing: 'Sin foto lateral. Es opcional.',
    },
    detail: {
      title: 'Foto de detalle (opcional)', pick: 'Elegir la foto de detalle', altOf: (item) => `Foto de detalle de ${itemTitle(item)}`,
      uploaded: (item) => item.photoDetail, sites: (item) => item.siteImagesDetail || [],
      saved: 'Foto de detalle guardada. Pulse Publicar para que salga en el sitio.',
      missing: 'Sin foto de detalle. Es opcional.',
    },
  };

  /** Thumbnail of one side of the piece: the one uploaded here, else the one the public site serves today. */
  function photoPreview(item, side) {
    const cfg = SIDE[side];
    const note = el('p', { class: 'hint', 'aria-live': 'polite' });
    const img = el('img', { class: 'watch-photo', alt: cfg.altOf(item), loading: 'lazy' });
    const uploaded = cfg.uploaded(item);
    const sources = [uploaded?.url, ...cfg.sites(item)].filter((u, k, all) => typeof u === 'string' && u && all.indexOf(u) === k); // the uploaded photo first, then the site's (.png, then .jpg)
    let i = 0;
    const next = () => {
      if (i >= sources.length) { img.hidden = true; note.textContent = cfg.missing; return; }
      const src = sources[i++];
      img.hidden = false; img.src = src;
      note.textContent = uploaded && src === uploaded.url
        ? 'Foto subida desde el panel. Sale en el sitio con la próxima publicación.' : 'Foto actual del sitio.';
    };
    img.addEventListener('error', next);
    next();
    return { img, note };
  }

  /** The header of an upload: `?side=back|side|detail` picks the photo, the front is the default. */
  const photoPath = (item, side) => `/admin/api/photos/${encodeURIComponent(item.id)}${side === 'front' ? '' : `?side=${side}`}`;

  /** Upload a JPG or PNG for `item` (its front, or its back); resolves with the fresh item. Throws an Error with a Spanish message. */
  async function sendPhoto(item, file, side = 'front') {
    if (!/^image\/(jpeg|png)$/.test(file.type)) throw new Error('La foto de un reloj debe ser JPG o PNG.');
    if (file.size > PHOTO_MAX) throw new Error('La imagen pesa más de 6 MB. Reduzca su tamaño e intente de nuevo.');
    const out = await uploadFile(photoPath(item, side), file);
    bar.markChanged();
    return out.item;
  }

  /** One labelled picker: the title says which side of the watch it is, so two uploads can never be mistaken for each other. */
  function photoSlot(item, side) {
    const cfg = SIDE[side];
    const { img, note } = photoPreview(item, side);
    const file = el('input', { type: 'file', accept: 'image/jpeg,image/png', 'aria-label': cfg.pick });
    const status = el('p', { class: 'hint', 'aria-live': 'polite' }, side === 'front'
      ? 'JPG o PNG, hasta 6 MB. Mejor con fondo liso y el reloj centrado.'
      : side === 'back' ? 'JPG o PNG, hasta 6 MB. La parte trasera del reloj (caja, grabado).'
      : side === 'side' ? 'JPG o PNG, hasta 6 MB. El reloj de perfil (corona, grosor).' : 'JPG o PNG, hasta 6 MB. Un detalle: esfera, corona, correa o grabado.');
    file.addEventListener('change', async () => {
      const f = file.files?.[0];
      if (!f) return;
      file.disabled = true;
      try {
        const chosen = await withWhiteBackground(f, `${cfg.title}: fondo blanco`);
        if (!chosen) { file.value = ''; file.disabled = false; return; }
        status.textContent = 'Subiendo…';
        const fresh = await sendPhoto(item, chosen, side);
        toast(cfg.saved);
        replaceItem(fresh);
      } catch (err) {
        if (err.code === 'conflict' && err.data?.item) replaceItem({ ...err.data.item, onSite: item.onSite });
        status.textContent = err.message;
        file.value = '';
        file.disabled = false;
      }
    });
    return el('div', { class: 'photo-block', 'data-side': side }, el('h4', {}, cfg.title), img, note, file, status);
  }

  const PHOTO_SIDES = ['front', 'back', 'side', 'detail'];
  const photoBlock = (item) => el('div', { class: 'photo-pair' }, ...PHOTO_SIDES.map((s) => photoSlot(item, s)));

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
      material: metalInput(),
    };
    const box = el('input', { type: 'checkbox' });
    const papers = el('input', { type: 'checkbox' });
    const pick = Object.fromEntries(PHOTO_SIDES.map((s) => [s, el('input', { type: 'file', accept: 'image/jpeg,image/png', 'aria-label': SIDE[s].pick })]));
    const NAME = { front: 'de frente', back: 'de atrás', side: 'lateral', detail: 'de detalle' };
    // The white background is offered as each photo is chosen. `chosen` keeps the promise of what will be uploaded, so that
    // saving waits for a JPG that is still being written.
    const chosen = {};
    for (const s of PHOTO_SIDES) {
      pick[s].addEventListener('change', () => {
        const x = pick[s].files?.[0];
        chosen[s] = x ? withWhiteBackground(x, `${SIDE[s].title}: fondo blanco`).then((out) => { if (!out) pick[s].value = ''; return out; }) : null;
      });
    }
    const errors = el('p', { class: 'field-error', role: 'alert' });
    const form = el('form', { class: 'panel', novalidate: true, onsubmit: async (ev) => {
      ev.preventDefault();
      errors.textContent = '';
      submit.disabled = true; // before waiting, so a second press cannot create the piece twice
      const picked = await Promise.all(PHOTO_SIDES.map(async (s) => [(await chosen[s]) || pick[s].files?.[0] || null, s, NAME[s]]));
      if (picked.some(([x]) => x && !/^image\/(jpeg|png)$/.test(x.type))) { errors.textContent = 'La foto de un reloj debe ser JPG o PNG.'; submit.disabled = false; return; }
      try {
        const out = await api('/admin/api/inventory', { method: 'POST', body: {
          brand: f.brand.value, model: f.model.value, reference: f.reference.value,
          priceUsd: f.priceUsd.value.trim().replace(/[$,\s]/g, ''), movement: f.movement.value,
          caseSizeMm: f.caseSizeMm.value || '0', hasBox: box.checked, hasPapers: papers.checked,
          material: f.material.value,
        } });
        if (out.pending) {
          // Not an owner: the piece waits for approval ("Por aprobar"); nothing changed in the catalog.
          let note = '';
          for (const [f2, side, name] of picked) {
            if (!f2) continue;
            try { await uploadFile(`/admin/api/drafts/${out.draft.id}/photo${side === 'front' ? '' : `?side=${side}`}`, f2); } catch (err) { note += ` La foto ${name} no se pudo subir (${err.message}); agréguela desde Por aprobar.`; }
          }
          setDirty(false);
          newBox.replaceChildren();
          toast(`${itemTitle(out.draft)} se envió a aprobación. Un propietario la revisa en Por aprobar.${note}`, { tone: note ? 'warn' : 'ok' });
          return;
        }
        bar.markChanged();
        let item = out.item;
        let photoNote = '';
        for (const [f2, side, name] of picked) {
          if (!f2) continue;
          try { item = await sendPhoto(item, f2, side); } catch (err) { photoNote += ` La foto ${name} no se pudo subir (${err.message}); súbala desde Editar.`; }
        }
        state.items.push(item);
        state.open.add(item.id);
        state.q = '';
        state.status = 'all';
        search.value = '';
        facets.clear();
        for (const c of chips.children) c.setAttribute('aria-pressed', String(c.dataset.v === 'all'));
        setDirty(false);
        newBox.replaceChildren();
        drawList();
        toast(`${itemTitle(item)} agregado como ${itemNo(item)}.${photoNote || (item.photo ? ` Pulse Publicar para que salga en el sitio.${item.photoBack ? '' : ' Falta la foto de atrás.'}` : ' Falta la foto de frente: sin foto no sale en el sitio.')}`, { tone: photoNote ? 'warn' : 'ok' });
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
      field('Precio (USD)', f.priceUsd), field('Movimiento', f.movement), field('Tamaño de caja (mm)', f.caseSizeMm), field('Metal', f.material), metalList(),
      el('div', { class: 'checks' },
        el('label', { class: 'check' }, box, el('span', {}, 'Con caja')),
        el('label', { class: 'check' }, papers, el('span', {}, 'Con papeles'))),
      ...PHOTO_SIDES.map((s) => field(`${SIDE[s].title}; JPG o PNG, hasta 6 MB`, pick[s])),
      errors);
    const submit = el('button', { type: 'submit', class: 'btn primary' }, me.role === 'owner' ? 'Agregar pieza' : 'Enviar a aprobación');
    form.append(el('div', { class: 'row' }, submit, el('button', { type: 'button', class: 'btn', onclick: () => { if (!confirmLeave()) return; setDirty(false); newBox.replaceChildren(); } }, 'Cancelar')));
    trackForm(form);
    newBox.replaceChildren(form);
    f.brand.focus();
  }

  const watchDetail = (item) => [item.movement && MOVEMENT_LABEL[item.movement], item.caseSizeMm ? `${item.caseSizeMm} mm` : null, item.material || null, item.hasBox ? 'caja' : null, item.hasPapers ? 'papeles' : null].filter(Boolean).join(' · ');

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

  // ── where it is kept ──
  const redrawPlaces = () => { redrawWhere(list, places, state.items); drawCount(); };
  const placesChanged = () => { forgetPlaces(places, state.items); if (facets.prune(state.items)) drawList(); else redrawPlaces(); };
  const storage = (item) => storageBlock(item, { places, kind: 'watch', canEdit: canEditSpecs, onSaved: redrawPlaces, onPlacesChanged: placesChanged });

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
            el('p', { class: 'muted small' }, watchDetail(item)),
            whereLine(places, item))),
        el('p', { class: 'price' }, formatMoney(item.priceUsd))),
      el('p', { class: `badge ${badge.tone}` }, badge.text),
      statusButtons,
      item.status === 'Sold' && buyerOpts.canBuyer ? el('div', {}, el('button', { type: 'button', class: 'link', onclick: () => openBuyer(item.id) }, 'Anotar o cambiar el comprador')) : null,
      el('button', { type: 'button', class: 'btn', 'aria-expanded': String(open), onclick: () => { if (open && !confirmLeave()) return; setDirty(false); open ? state.open.delete(item.id) : state.open.add(item.id); replaceItem(item); } }, open ? 'Cerrar' : 'Editar pieza'));
    if (open) node.append(storage(item), editPanel(item));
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

  // The metal is free text (the shop writes "Acero y oro", "Oro rosa 18k"); the list only suggests.
  const metalInput = (value = '') => el('input', { type: 'text', maxlength: '80', autocomplete: 'off', list: 'metales-reloj', value, placeholder: 'Ej. Acero' });
  const metalList = () => el('datalist', { id: 'metales-reloj' }, ['Acero', 'Oro 18k', 'Oro rosa 18k', 'Acero y oro', 'Titanio', 'Platino', 'Plata', 'Bronce'].map((v) => el('option', { value: v })));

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
      specInputs.material = metalInput(item.material);
      specFields.push(
        field('Marca', specInputs.brand), field('Modelo', specInputs.model), field('Referencia', specInputs.reference),
        field('Movimiento', specInputs.movement), field('Tamaño de caja (mm)', specInputs.caseSizeMm), field('Metal', specInputs.material), metalList());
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
        for (const k of ['brand', 'model', 'reference', 'material']) if (specInputs[k].value.trim() !== item[k]) patch[k] = specInputs[k].value;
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
    facets.update(state.items, visible().length);
  }
  function drawList() {
    const shown = soldLast(visible());   // what can still be sold comes first
    list.replaceChildren(...(shown.length ? shown.map(card) : [el('p', { class: 'muted' }, 'No hay piezas con ese filtro.')]));
    drawCount();
  }

  const search = el('input', { type: 'search', class: 'search', placeholder: 'Buscar número, marca, modelo, referencia o código', 'aria-label': 'Buscar', oninput: (e) => { state.q = e.target.value; drawList(); } });
  const chips = el('div', { class: 'chips', role: 'group', 'aria-label': 'Filtrar por estado' },
    FILTERS.map(([v, l]) => el('button', { type: 'button', class: 'chip', 'data-v': v, 'aria-pressed': String(v === 'all'), onclick: (e) => {
      state.status = v;
      for (const c of chips.children) c.setAttribute('aria-pressed', String(c === e.currentTarget));
      drawList();
    } }, l)));

  // Nombres de marcas: how the site spells each brand (owner and editor).
  const brandsBox = el('div', {});
  const brandsButton = el('button', { type: 'button', class: 'btn', onclick: () => showBrands() }, 'Nombres de marcas');
  /** The button says how many brands came in from the inventory without an entry yet ("Nombres de marcas · 2 nuevas"). */
  const refreshBrandsButton = async () => {
    try { const n = await countUnregisteredBrands(); brandsButton.textContent = n ? `Nombres de marcas · ${n} ${n === 1 ? 'nueva' : 'nuevas'}` : 'Nombres de marcas'; } catch { /* the button keeps its plain name */ }
  };
  const showBrands = () => renderBrandNames(brandsBox, { onChanged: () => { bar.markChanged(); refreshBrandsButton(); }, onClose: () => { brandsBox.replaceChildren(); refreshBrandsButton(); } });
  const newButton = canEditSpecs ? el('div', { class: 'row new-row' },
    el('button', { type: 'button', class: 'btn primary', onclick: () => showNew() }, 'Nueva pieza'),
    brandsButton) : null;
  root.replaceChildren(bar.node, ...(newButton ? [newButton] : []), newBox, brandsBox, search, chips, facets.node, list);
  try {
    const [data] = await Promise.all([api('/admin/api/inventory'), places.load()]);
    state.items = data.items;
    bar.set(data.publish);
    drawList();
    if (canEditSpecs) refreshBrandsButton();
  } catch (err) {
    root.replaceChildren(el('p', { class: 'notice error' }, err.message));
  }
}
