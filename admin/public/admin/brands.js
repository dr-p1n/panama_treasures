// Relojes > Nombres de marcas: how the public site spells each brand. Owner and editor. Spanish throughout.
// It never decides which brands are sold: a brand that is not here still goes on the site, in title case ("Breguet").
// Listing it only fixes the spelling ("Jaeger-LeCoultre"). The change reaches the site with the next Publicar.
import { api, el, toast } from './dom.js';

/** Fill `box` with the editor. `onChanged` runs after a save or a removal (the caller marks the catalog as changed). */
export async function renderBrandNames(box, { onChanged, onClose }) {
  const list = el('ul', { class: 'brand-list' });
  const filter = el('input', { type: 'search', class: 'search', placeholder: 'Buscar una marca', 'aria-label': 'Buscar una marca', oninput: () => draw() });
  let brands = [];

  async function put(name, display) {
    const out = await api('/admin/api/brands', { method: 'PUT', body: { name, display } });
    const i = brands.findIndex((b) => b.key === out.brand.key);
    if (i >= 0) brands[i] = out.brand; else brands.push(out.brand);
    brands.sort((a, b) => a.key.localeCompare(b.key));
    onChanged?.();
    return out.brand;
  }

  function row(b) {
    const input = el('input', { type: 'text', value: b.display, maxlength: '60', 'aria-label': `Cómo se muestra ${b.key}` });
    const save = el('button', { type: 'button', class: 'btn sm', hidden: true, onclick: async () => {
      save.disabled = true;
      try { await put(b.key, input.value); toast(`${b.key}: guardado. Pulse Publicar para que salga en el sitio.`); draw(); } catch (err) { toast(err.message, { tone: 'error' }); save.disabled = false; }
    } }, 'Guardar');
    input.addEventListener('input', () => { save.hidden = input.value.trim() === b.display; });
    const remove = el('button', { type: 'button', class: 'btn sm', onclick: async () => {
      if (!globalThis.confirm(`¿Quitar ${b.key} de la lista? Sus relojes seguirán saliendo en el sitio, con el nombre en formato título.`)) return;
      try { await api(`/admin/api/brands?key=${encodeURIComponent(b.key)}`, { method: 'DELETE' }); brands = brands.filter((x) => x.key !== b.key); onChanged?.(); toast('Marca quitada de la lista. Pulse Publicar para que salga en el sitio.'); draw(); } catch (err) { toast(err.message, { tone: 'error' }); }
    } }, 'Quitar');
    return el('li', { class: 'brand-row', 'data-key': b.key },
      el('span', { class: 'brand-key' }, b.key, b.custom ? el('span', { class: 'badge' }, 'Agregada') : null),
      input, save, remove);
  }

  function draw() {
    const q = filter.value.trim().toUpperCase();
    const shown = q ? brands.filter((b) => b.key.includes(q) || b.display.toUpperCase().includes(q)) : brands;
    list.replaceChildren(...(shown.length ? shown.map(row) : [el('li', { class: 'muted' }, q ? 'Ninguna marca coincide.' : 'La lista está vacía: todas las marcas salen en formato título.')]));
  }

  // Add one: the name as it is typed in a piece, and how it should be written.
  const name = el('input', { type: 'text', maxlength: '60', autocomplete: 'off', placeholder: 'Ej.: jaeger lecoultre', 'aria-label': 'Marca como se escribe en la pieza' });
  const display = el('input', { type: 'text', maxlength: '60', autocomplete: 'off', placeholder: 'Ej.: Jaeger-LeCoultre', 'aria-label': 'Cómo se muestra en el sitio' });
  const errors = el('p', { class: 'field-error', role: 'alert' });
  const add = el('form', { class: 'brand-add', novalidate: true, onsubmit: async (ev) => {
    ev.preventDefault();
    errors.textContent = '';
    try {
      const b = await put(name.value, display.value);
      name.value = ''; display.value = ''; filter.value = '';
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
    el('p', { class: 'hint' }, 'Cómo escribe el sitio cada marca. No decide qué marcas se venden: una marca que no está aquí (Breguet, Vacheron Constantin…) igual sale, con su nombre en formato título. Agréguela solo para fijar cómo se escribe.'),
    add, filter, list,
    el('div', { class: 'row' }, el('button', { type: 'button', class: 'btn', onclick: () => onClose?.() }, 'Cerrar'))));
  try {
    brands = (await api('/admin/api/brands')).brands;
    draw();
  } catch (err) {
    list.replaceChildren(el('li', { class: 'notice error' }, err.message));
  }
}
