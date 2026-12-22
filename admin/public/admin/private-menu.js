// Menú privado (Inventario): the reserved pieces and offers only invited clients see. It lives apart from the catalog and the inventory:
// nothing here is on the public site, and it opens only with an invite code (the invitations are made in Clientes > VIP).
// Same API as the VIP screen (/admin/api/vip, owner and editor): the entries come with the list.
import { api, el, fold, openFolds, reopen, toast, uploadFile } from './dom.js';

const BASE = '/admin/api/vip';

export function renderPrivateMenu(body) {
  const entriesBox = el('div', { class: 'collections' }, el('p', { class: 'muted small' }, 'Cargando…'));
  body.replaceChildren(
    el('section', { class: 'card' },
      el('h3', {}, 'Menú privado'),
      el('p', { class: 'muted small' }, 'Relojes nuevos reservados para los invitados antes de publicarlos. Al pasar el último día de la reserva la pieza sale sola del menú; no se publica en el sitio. Sin precios por ahora. Las entradas ocultas no aparecen. Las fotos subidas aquí tienen un enlace difícil de adivinar, pero quien tenga el enlace puede abrirlas: no suba nada confidencial.'),
      entriesBox));

  async function load() {
    try {
      const out = await api(BASE);
      const open = openFolds(entriesBox).filter((id) => id !== 'new'); // a saved entry stays open; the new one shuts
      entriesBox.replaceChildren(
        fold('new', '+ Nueva entrada', 'add', entryForm(null)),
        ...(out.entries.length
          ? out.entries.map((e) => fold(`entry-${e.id}`, `${nameOf(e)}${e.active ? '' : ' · oculta'}`, 'sect', entryForm(e)))
          : [el('p', { class: 'muted small' }, 'Todavía no hay entradas.')]));
      reopen(entriesBox, open);
    } catch (err) {
      entriesBox.replaceChildren(el('p', { class: 'notice error' }, err.message));
    }
  }

  const nameOf = (e) => `${e.kind === 'offer' ? 'Oferta' : 'Pieza'}: ${e.titleEs || e.titleEn || [e.brand, e.model].filter(Boolean).join(' ')}`;

  function entryForm(e) {
    const f = (name, v = '') => el('input', { type: 'text', name, value: v ?? '', maxlength: '300' });
    const area = (name, v = '') => el('textarea', { name, rows: '3', maxlength: '1500' }, v ?? '');
    const kind = el('select', { name: 'kind' }, el('option', { value: 'piece' }, 'Pieza'), el('option', { value: 'offer' }, 'Oferta'));
    kind.value = e?.kind ?? 'piece';
    const titleEs = f('titleEs', e?.titleEs); const titleEn = f('titleEn', e?.titleEn);
    const bodyEs = area('bodyEs', e?.bodyEs); const bodyEn = area('bodyEn', e?.bodyEn);
    const price = el('input', { type: 'number', min: '1', step: '1', inputmode: 'numeric', value: e?.priceUsd ?? '', placeholder: 'USD (vacío = “Consultar”)' });
    const image = f('image', e?.image);
    const sort = el('input', { type: 'number', step: '1', value: e?.sort ?? 0, 'aria-label': 'Orden' });
    const itemKind = el('select', { name: 'itemKind' }, el('option', { value: 'watch' }, 'Reloj'), el('option', { value: 'jewelry' }, 'Joya'), el('option', { value: 'gem' }, 'Gema'));
    itemKind.value = e?.itemKind ?? 'watch';
    const brand = f('brand', e?.brand); const model = f('model', e?.model); const reference = f('reference', e?.reference);
    const movement = el('select', { name: 'movement' }, el('option', { value: '' }, '—'), el('option', { value: 'Automatic' }, 'Automático'), el('option', { value: 'Quartz' }, 'Cuarzo'), el('option', { value: 'Mechanic' }, 'Mecánico'));
    movement.value = e?.movement ?? '';
    const size = el('input', { type: 'number', min: '0', max: '200', step: '0.5', inputmode: 'decimal', value: e?.caseSizeMm || '', placeholder: 'mm' });
    const hasBox = el('input', { type: 'checkbox', checked: e?.hasBox ?? false }); const hasPapers = el('input', { type: 'checkbox', checked: e?.hasPapers ?? false });
    const until = el('input', { type: 'date', value: e?.reservedUntilDay ?? '' });
    const active = el('input', { type: 'checkbox', checked: e ? e.active : true });
    const pick = el('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp,image/avif', onchange: async () => {
      const file = pick.files[0]; if (!file) return;
      try { const out = await uploadFile(`${BASE}/upload`, file); image.value = out.url; toast('Imagen subida. Guarde la entrada para usarla.'); } catch (err) { toast(err.message, { tone: 'error' }); }
    } });
    const payload = () => ({ kind: kind.value, titleEs: titleEs.value, titleEn: titleEn.value, bodyEs: bodyEs.value, bodyEn: bodyEn.value, priceUsd: price.value, image: image.value, active: active.checked, sort: Number(sort.value || 0),
      itemKind: itemKind.value, brand: brand.value, model: model.value, reference: reference.value, movement: movement.value, caseSizeMm: size.value, hasBox: hasBox.checked, hasPapers: hasPapers.checked, reservedUntil: until.value });
    async function save() {
      try {
        if (e) await api(`${BASE}/entries/${e.id}`, { method: 'PATCH', body: payload() }); else await api(`${BASE}/entries`, { method: 'POST', body: payload() });
        toast('Entrada guardada.'); await load();
      } catch (err) { toast(err.message, { tone: 'error' }); }
    }
    async function remove() {
      if (!globalThis.confirm('¿Eliminar esta entrada del menú privado? No se puede deshacer. (Para solo ocultarla, desmarque “Visible”.)')) return;
      try { await api(`${BASE}/entries/${e.id}`, { method: 'DELETE' }); toast('Entrada eliminada.'); await load(); } catch (err) { toast(err.message, { tone: 'error' }); }
    }
    return el('fieldset', { class: 'pair' }, el('legend', {}, e ? nameOf(e) : 'Nueva entrada'),
      el('label', {}, 'Tipo ', kind), el('label', {}, 'Categoría ', itemKind),
      el('label', {}, 'Marca ', brand), el('label', {}, 'Modelo ', model), el('label', {}, 'Referencia ', reference),
      el('label', {}, 'Movimiento ', movement), el('label', {}, 'Tamaño de caja (mm) ', size),
      el('label', { class: 'check' }, hasBox, ' Con caja'), el('label', { class: 'check' }, hasPapers, ' Con papeles'),
      el('label', {}, 'Reservada hasta (último día; vacío = sin fecha) ', until),
      el('p', { class: 'muted small' }, 'Si indica marca y modelo no hace falta título: el menú muestra “Marca Modelo”.'),
      el('label', {}, 'Título (español) ', titleEs), el('label', {}, 'Título (inglés) ', titleEn),
      el('label', {}, 'Descripción (español) ', bodyEs), el('label', {}, 'Descripción (inglés) ', bodyEn),
      el('label', {}, 'Precio ', price), el('label', {}, 'Imagen (enlace) ', image), el('label', {}, 'o subir una imagen ', pick),
      el('label', {}, 'Orden (menor = primero) ', sort), el('label', { class: 'check' }, active, ' Visible para los invitados'),
      el('div', { class: 'row' }, el('button', { type: 'button', class: 'btn primary', onclick: save }, e ? 'Guardar' : 'Añadir al menú'), e ? el('button', { type: 'button', class: 'btn danger', onclick: remove }, 'Eliminar') : null));
  }

  load();
}
