// Catálogo, shown as a preview: the shop's pieces as a photo gallery, each with our own inventory number,
// and the photo edited from the piece itself. What really runs here, in the visitor's browser, on the file
// they pick: EXIF-upright, alpha sharpen and trim to the watch (the same pixel code the portal uses, ported
// from scripts/process-photo.py). What does not: background removal (Cloudflare Workers AI) and saving to
// R2 (media.panamatreasures.com). The steps say which is which. Nothing is uploaded anywhere.
// Status and price are read-only here; they are changed in Inventario.
import { el, toast } from '../public/admin/dom.js';
import { STATUS_LABEL, formatMoney, itemNo, itemTitle, onSiteBadge, filterItems } from '../public/admin/format.js';
import {
  DEFAULT_HIGH, DEFAULT_LOW, DEFAULT_PADDING, alphaBBox, crop, hasTransparency, loadUpright, padBBox, sharpenAlpha,
} from '../../src/app/portal/photos/pipeline.ts';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const MAX_BYTES = 12 * 1024 * 1024;
const STATE_LABEL = { idle: 'pendiente', running: 'en curso', done: 'listo', skipped: 'omitido', blocked: 'no disponible' };
const FILTERS = [['all', 'Todas'], ['Available', 'Disponibles'], ['Reserved', 'Reservadas'], ['Sold', 'Vendidas']];

const thumbs = () => window.__PT_DEMO_DATA__.thumbs || {};
const photoOverride = new Map(); // slug -> data URL chosen in this tab

export async function renderCatalog(root) {
  root.replaceChildren(el('p', { class: 'muted' }, 'Cargando…'));
  let items;
  try {
    items = (await (await fetch('/admin/api/inventory', { headers: { Accept: 'application/json', 'X-Requested-With': 'admin' } })).json()).items;
  } catch {
    root.replaceChildren(el('p', { class: 'notice error' }, 'No se pudo cargar el catálogo.'));
    return;
  }
  const state = { q: '', status: 'all', open: null };
  const grid = el('div', { class: 'cat-grid' });
  const count = el('p', { class: 'muted count' });

  const photoOf = (i) => photoOverride.get(i.slug) || thumbs()[i.slug] || null;

  function draw() {
    const shown = filterItems(items, state);
    grid.replaceChildren(...(shown.length ? shown.map(card) : [el('p', { class: 'muted' }, 'No hay piezas con ese filtro.')]));
    count.textContent = `${shown.length} de ${items.length} piezas`;
  }

  function card(item) {
    const open = state.open === item.id;
    const src = photoOf(item);
    const badge = onSiteBadge(item.onSite);
    const node = el('article', { class: `item cat-card${open ? ' open' : ''}`, 'data-id': item.id },
      el('figure', { class: 'cat-photo' }, src ? el('img', { src, alt: `Foto de ${itemTitle(item)}` }) : el('span', { class: 'muted small' }, 'Sin foto')),
      el('div', { class: 'cat-body' },
        el('p', { class: 'item-no' }, `N.º ${itemNo(item)}`),
        el('h3', { class: 'item-title' }, itemTitle(item)),
        el('p', { class: 'cat-line' }, el('span', { class: 'price' }, formatMoney(item.priceUsd)), el('span', { class: 'muted small' }, STATUS_LABEL[item.status])),
        el('p', { class: `badge ${badge.tone}` }, badge.text),
        el('p', { class: 'muted small' }, photoOverride.has(item.slug) ? 'Foto nueva (solo en esta pestaña)' : 'Foto del catálogo'),
        el('button', { type: 'button', class: 'link', 'aria-expanded': String(open), onclick: () => { state.open = open ? null : item.id; draw(); } }, open ? 'Cerrar' : 'Cambiar foto')));
    if (open) node.append(processor(item));
    return node;
  }

  function processor(item) {
    const steps = [
      { key: 'upright', label: 'Orientar con EXIF y escalar' },
      { key: 'remove', label: 'Quitar el fondo' },
      { key: 'sharpen', label: `Endurecer el borde (${DEFAULT_LOW} a ${DEFAULT_HIGH})` },
      { key: 'trim', label: `Recortar al reloj con ${DEFAULT_PADDING} px de margen` },
      { key: 'save', label: 'Guardar en el sitio' },
    ].map((s) => ({ ...s, state: 'idle', note: '' }));
    const stepList = el('ol', { class: 'steps' });
    const before = el('div', { class: 'compare-cell' });
    const after = el('div', { class: 'compare-cell' });
    const message = el('p', { class: 'field-error', role: 'alert' });
    const use = el('button', { type: 'button', class: 'btn primary', disabled: true }, 'Usar esta foto');
    let result = null;

    const drawSteps = () => stepList.replaceChildren(...steps.map((s) => el('li', { class: `step s-${s.state}` },
      el('span', { class: 'step-name' }, s.label),
      el('span', { class: 'step-state' }, STATE_LABEL[s.state]),
      s.note ? el('span', { class: 'muted small step-note' }, s.note) : null)));
    const set = (key, patch) => { Object.assign(steps.find((s) => s.key === key), patch); drawSteps(); };
    drawSteps();

    async function run(file) {
      message.textContent = '';
      result = null;
      use.disabled = true;
      if (!/^image\/(png|jpeg|webp)$/.test(file.type)) { message.textContent = 'Use una foto PNG, JPG o WebP.'; return; }
      if (file.size > MAX_BYTES) { message.textContent = 'La foto pesa más de 12 MB. Use una más liviana.'; return; }
      for (const s of steps) Object.assign(s, { state: 'idle', note: '' });
      drawSteps();
      before.replaceChildren(el('img', { src: URL.createObjectURL(file), alt: 'Foto original' }));
      after.replaceChildren();
      try {
        set('upright', { state: 'running' }); await wait(250);
        const { canvas, scale } = await loadUpright(file);
        const ctx = canvas.getContext('2d');
        let image = ctx.getImageData(0, 0, canvas.width, canvas.height);
        set('upright', { state: 'done', note: `${canvas.width}×${canvas.height} px${scale < 1 ? ` (${Math.round(scale * 100)} %)` : ''}` });

        set('remove', { state: 'running' }); await wait(350);
        const transparent = hasTransparency(image);
        set('remove', transparent
          ? { state: 'skipped', note: 'La foto ya viene recortada.' }
          : { state: 'blocked', note: 'En el panel real lo hace la IA de Cloudflare (Workers AI), que todavía no está conectada. En esta vista previa la foto conserva su fondo.' });

        set('sharpen', { state: 'running' }); await wait(250);
        const { changed } = sharpenAlpha(image);
        ctx.putImageData(image, 0, 0);
        set('sharpen', { state: 'done', note: `${changed.toLocaleString('es-PA')} píxeles ajustados` });

        set('trim', { state: 'running' }); await wait(250);
        image = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const box = alphaBBox(image);
        let out = canvas;
        if (transparent && box) {
          out = crop(canvas, padBBox(box, canvas.width, canvas.height));
          set('trim', { state: 'done', note: `${out.width}×${out.height} px` });
        } else {
          set('trim', { state: 'skipped', note: 'Sin fondo quitado no hay nada que recortar.' });
        }
        result = out.toDataURL('image/png');
        after.replaceChildren(el('img', { src: result, alt: 'Foto procesada' }));
        set('save', { state: 'blocked', note: 'En el panel real la foto se guarda en el almacenamiento de Cloudflare (R2), que todavía no está conectado. Puede usarla solo en esta pestaña.' });
        use.disabled = false;
      } catch (err) {
        console.error(err);
        message.textContent = 'No se pudo leer esa foto. Pruebe con otra.';
      }
    }

    use.addEventListener('click', () => {
      if (!result) return;
      // keep it small: the gallery shows ~160 px cards
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        const k = Math.min(1, 240 / Math.max(img.width, img.height));
        c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        photoOverride.set(item.slug, c.toDataURL('image/png'));
        state.open = null;
        draw();
        toast('Foto cambiada en esta vista previa. No se subió a ninguna parte.');
      };
      img.src = result;
    });

    const input = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', id: `file-${item.id}`, onchange: (e) => { const f = e.target.files?.[0]; if (f) run(f); } });
    return el('div', { class: 'panel cat-panel' },
      el('label', { class: 'field', for: `file-${item.id}` }, el('span', {}, 'Elegir una foto de su computadora o teléfono'), input),
      message, stepList,
      el('div', { class: 'compare' },
        el('figure', { class: 'compare-fig' }, before, el('figcaption', { class: 'muted small' }, 'Antes')),
        el('figure', { class: 'compare-fig' }, after, el('figcaption', { class: 'muted small' }, 'Después'))),
      use);
  }

  const search = el('input', { type: 'search', class: 'search', placeholder: 'Buscar número, marca, modelo o referencia', 'aria-label': 'Buscar', oninput: (e) => { state.q = e.target.value; draw(); } });
  const chips = el('div', { class: 'chips', role: 'group', 'aria-label': 'Filtrar por estado' },
    FILTERS.map(([v, l]) => el('button', { type: 'button', class: 'chip', 'aria-pressed': String(v === 'all'), onclick: (e) => {
      state.status = v;
      for (const c of chips.children) c.setAttribute('aria-pressed', String(c === e.currentTarget));
      draw();
    } }, l)));
  root.replaceChildren(
    el('p', { class: 'notice' }, 'Vista previa con las piezas y fotos del catálogo actual (19 de octubre de 2026) como ejemplo. Aquí se ve cada pieza con su foto y se cambia la foto; el estado y el precio se cambian en Inventario. Orientar, endurecer el borde y recortar funcionan aquí, en su navegador. Guardar las fotos (R2) y quitar el fondo (Workers AI) dependen de Cloudflare y todavía no están conectados.'),
    search, chips, count, grid);
  draw();
}
