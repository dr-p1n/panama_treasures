// Relojes > Nombres de marcas: how the public site spells each brand, and which brands are sold. Owner and editor. Spanish throughout.
// A brand that is not here still goes on the site, in title case ("Breguet"): nothing has to be registered before a new brand can be added.
// The list is completed from the inventory: a brand in a piece, or in a row waiting in Por aprobar (for example from an inventory file),
// shows up here by itself as "Sin registrar", ready to be renamed or switched off. A brand switched off is dropped from the site at the
// next Publicar, whatever its price or status. Changes reach the site with the next Publicar.
// The list is a compact table. Each brand also has a country (a small menu; admin only, it never reaches the site): choose one to sort and filter the list.
import { api, el, toast } from './dom.js';

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** How many brands in the list still have no entry (they appear by themselves from the inventory): the button shows it. */
export async function countUnregisteredBrands() {
  const { brands } = await api('/admin/api/brands');
  return brands.filter((b) => !b.registered).length;
}

/** Fill `box` with the editor. `onChanged` runs after a save or a removal (the caller marks the catalog as changed). */
export async function renderBrandNames(box, { onChanged, onClose }) {
  const list = el('tbody', {});
  const table = el('table', { class: 'ch-t brand-table' },
    el('thead', {}, el('tr', {}, ...['Marca', 'Nombre en el sitio', 'País', 'Se vende', ''].map((h) => el('th', { scope: 'col', class: 'ch-left' }, h)))), list);
  let countries = [];
  const countryName = (code) => countries.find((c) => c.code === code)?.name ?? '';
  const summary = el('p', { class: 'muted small', 'aria-live': 'polite' });
  const filter = el('input', { type: 'search', class: 'search', placeholder: 'Buscar una marca', 'aria-label': 'Buscar una marca', oninput: () => draw() });
  const show = el('select', { 'aria-label': 'Mostrar', onchange: () => draw() },
    [['all', 'Todas las marcas'], ['off', 'Fuera del sitio'], ['new', 'Sin registrar'], ['used', 'Con piezas']].map(([v, l]) => el('option', { value: v }, l)));
  const byCountry = el('select', { 'aria-label': 'Filtrar por país', onchange: () => draw() }, el('option', { value: '' }, 'Todos los países'));
  const sortBy = el('select', { 'aria-label': 'Ordenar', onchange: () => draw() },
    [['key', 'Ordenar: marca'], ['country', 'Ordenar: país']].map(([v, l]) => el('option', { value: v }, l)));
  let brands = [];

  /** `country`: undefined keeps it, '' clears it, a code sets it. Saving a country also registers a brand that was "Sin registrar". */
  async function put(name, display, enabled, country) {
    const body = { name, display, ...(enabled === undefined ? {} : { enabled }), ...(country === undefined ? {} : { country }) };
    const out = await api('/admin/api/brands', { method: 'PUT', body });
    const old = brands.find((b) => b.key === out.brand.key);
    const next = { ...out.brand, pieces: old?.pieces ?? 0, waiting: old?.waiting ?? 0 };
    brands = old ? brands.map((b) => (b.key === next.key ? next : b)) : [...brands, next].sort((a, b) => a.key.localeCompare(b.key));
    onChanged?.();
    return next;
  }

  function row(b) {
    const input = el('input', { type: 'text', value: b.display, maxlength: '60', 'aria-label': `Cómo se muestra ${b.key}` });
    const save = el('button', { type: 'button', class: 'btn sm', hidden: b.registered, onclick: async () => {
      save.disabled = true;
      try { await put(b.key, input.value); toast(`${b.key}: guardado. Pulse Publicar para que salga en el sitio.`); draw(); } catch (err) { toast(err.message, { tone: 'error' }); save.disabled = false; }
    } }, b.registered ? 'Guardar' : 'Registrar');
    input.addEventListener('input', () => { save.hidden = b.registered && input.value.trim() === b.display; });

    const sold = el('input', { type: 'checkbox', checked: b.enabled, onchange: async () => {
      const on = sold.checked;
      if (!on && b.pieces > 0 && !globalThis.confirm(`${b.key} tiene ${plural(b.pieces, 'pieza', 'piezas')} en el inventario. Dejarán de salir en el sitio con el próximo Publicar. ¿Desactivar la marca?`)) { sold.checked = true; return; }
      sold.disabled = true;
      try {
        await put(b.key, b.display, on);
        toast(on ? `${b.key}: se vende en el sitio. Pulse Publicar para que salga.` : `${b.key}: fuera del sitio. Pulse Publicar para que se retire.`);
        draw();
      } catch (err) { toast(err.message, { tone: 'error' }); sold.checked = !on; sold.disabled = false; }
    } });
    const remove = b.registered ? el('button', { type: 'button', class: 'btn sm', onclick: async () => {
      const back = b.enabled ? 'Sus relojes seguirán saliendo en el sitio, con el nombre en formato título.' : 'La marca volverá a venderse en el sitio, con el nombre en formato título.';
      if (!globalThis.confirm(`¿Quitar ${b.key} de la lista? ${back}`)) return;
      try { await api(`/admin/api/brands?key=${encodeURIComponent(b.key)}`, { method: 'DELETE' }); brands = brands.map((x) => (x.key === b.key ? { ...x, registered: false, custom: false, enabled: true } : x)).filter((x) => x.pieces + x.waiting > 0); onChanged?.(); toast('Marca quitada de la lista. Pulse Publicar para que salga en el sitio.'); draw(); } catch (err) { toast(err.message, { tone: 'error' }); }
    } }, 'Quitar') : null;

    const where = el('select', { class: 'brand-country', 'aria-label': `País de ${b.key}`, onchange: async () => {
      const code = where.value;
      where.disabled = true;
      try {
        await put(b.key, b.display, undefined, code);
        toast(code ? `${b.key}: ${countryName(code)}.` : `${b.key}: sin país.`);
        draw();
      } catch (err) { toast(err.message, { tone: 'error' }); where.value = b.country ?? ''; where.disabled = false; }
    } }, el('option', { value: '' }, '—'), ...countries.map((c) => el('option', { value: c.code }, c.name)));
    where.value = b.country ?? '';

    const used = [b.pieces ? plural(b.pieces, 'pieza', 'piezas') : null, b.waiting ? `${plural(b.waiting, 'por aprobar', 'por aprobar')}` : null].filter(Boolean).join(' · ');
    return el('tr', { class: `brand-row${b.enabled ? '' : ' off'}`, 'data-key': b.key },
      el('th', { scope: 'row', class: 'ch-left brand-key' }, b.key,
        b.custom ? el('span', { class: 'badge' }, 'Agregada') : null,
        b.registered ? null : el('span', { class: 'badge' }, 'Sin registrar'),
        b.enabled ? null : el('span', { class: 'badge off' }, 'Fuera del sitio'),
        used ? el('span', { class: 'muted' }, used) : null),
      el('td', { class: 'ch-left' }, el('div', { class: 'brand-name-cell' }, input, save)),
      el('td', { class: 'ch-left' }, where),
      el('td', { class: 'ch-left' }, el('label', { class: 'check brand-sold' }, sold, el('span', { class: 'sr-only' }, `${b.key} se vende en el sitio`))),
      el('td', { class: 'ch-left' }, remove));
  }

  function draw() {
    const q = filter.value.trim().toUpperCase();
    const mode = show.value;
    const pass = (b) => (mode === 'off' ? !b.enabled : mode === 'new' ? !b.registered : mode === 'used' ? b.pieces + b.waiting > 0 : true);
    const cf = byCountry.value;
    const passCountry = (b) => (cf === '' ? true : cf === '-' ? !b.country : b.country === cf);
    const order = (b) => (b.country ? countries.findIndex((c) => c.code === b.country) : 999);
    const shown = brands.filter((b) => pass(b) && passCountry(b) && (!q || b.key.includes(q) || b.display.toUpperCase().includes(q)))
      .sort((a, b) => (sortBy.value === 'country' ? order(a) - order(b) : 0) || a.key.localeCompare(b.key));
    const off = brands.filter((b) => !b.enabled).length;
    const fresh = brands.filter((b) => !b.registered).length;
    summary.textContent = `${plural(brands.length, 'marca', 'marcas')} · ${off} fuera del sitio · ${fresh} sin registrar (salen del inventario)`;
    list.replaceChildren(...(shown.length ? shown.map(row) : [el('tr', {}, el('td', { class: 'muted ch-left', colspan: '5' }, q || mode !== 'all' || cf ? 'Ninguna marca coincide.' : 'La lista está vacía: todas las marcas salen en formato título.'))]));
  }

  // Add one: the name as it is typed in a piece, and how it should be written. A new brand is sold; switch it off in its row.
  const name = el('input', { type: 'text', maxlength: '60', autocomplete: 'off', placeholder: 'Ej.: jaeger lecoultre', 'aria-label': 'Marca como se escribe en la pieza' });
  const display = el('input', { type: 'text', maxlength: '60', autocomplete: 'off', placeholder: 'Ej.: Jaeger-LeCoultre', 'aria-label': 'Cómo se muestra en el sitio' });
  const errors = el('p', { class: 'field-error', role: 'alert' });
  const add = el('form', { class: 'brand-add', novalidate: true, onsubmit: async (ev) => {
    ev.preventDefault();
    errors.textContent = '';
    try {
      const b = await put(name.value, display.value);
      name.value = ''; display.value = ''; filter.value = ''; show.value = 'all';
      toast(`${b.key} → ${b.display}. Pulse Publicar para que salga en el sitio.`);
      draw();
    } catch (err) {
      const f = err.data?.fields || {};
      errors.textContent = f.name ? 'Escriba la marca (letras, números, espacios, & . - \').' : f.display ? 'Escriba cómo debe verse (letras, números, espacios, & . - \').' : err.message;
    }
  } },
    el('label', { class: 'field' }, el('span', {}, 'Marca, como se escribe en la pieza'), name),
    el('label', { class: 'field' }, el('span', {}, 'Cómo se muestra en el sitio'), display),
    el('button', { type: 'submit', class: 'btn primary' }, 'Agregar o cambiar'), errors);

  box.replaceChildren(el('div', { class: 'panel' },
    el('h3', {}, 'Nombres de marcas'),
    el('p', { class: 'hint' }, 'Cómo escribe el sitio cada marca y cuáles se venden. Una marca nueva no necesita registrarse: sale sola, con su nombre en formato título, y aparece aquí como «Sin registrar» en cuanto entra al inventario o a un archivo por aprobar. Registre una solo para fijar cómo se escribe, o apáguela para que no salga en el sitio.'),
    add, summary, el('div', { class: 'brand-tools' }, filter, show, byCountry, sortBy), el('div', { class: 'ch-scroll' }, table),
    el('div', { class: 'row' }, el('button', { type: 'button', class: 'btn', onclick: () => onClose?.() }, 'Cerrar'))));
  try {
    const data = await api('/admin/api/brands');
    brands = data.brands;
    countries = data.countries ?? [];
    byCountry.replaceChildren(el('option', { value: '' }, 'Todos los países'), ...countries.map((c) => el('option', { value: c.code }, c.name)), el('option', { value: '-' }, 'Sin país'));
    draw();
  } catch (err) {
    list.replaceChildren(el('tr', {}, el('td', { class: 'notice error', colspan: '5' }, err.message)));
  }
}
