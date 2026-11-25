// Campañas: seasonal landing pages (the first is Black Friday). The list, then one campaign: its dates, the copy in Spanish
// and English side by side, its pieces with optional campaign prices. Saving never blocks on a warning.
import { api, el, toast, uploadFile } from './dom.js';
import { fieldErrors, formatMoney, formatWhen, itemNo, STATUS_LABEL } from './format.js';
import { CAMPAIGN_STATUS_LABEL, PHASE_LABEL, PHASE_TONE, REG_STATUS_LABEL, campaignEventText, campaignPath, longWhenPanama, paragraphsToText, priceFromText, sameItems, textToParagraphs, whenPanama } from './campaigns-format.js';
import { confirmLeave, setDirty, trackForm } from './guard.js';
import { lintPair } from './lint.js';
import { msToPanama, panamaToMs } from './dates.js';
import { createPublishBar } from './publish-bar.js';

const path = (id) => `/admin/api/campaigns/${encodeURIComponent(id)}`;

export async function renderCampaigns(root) {
  const bar = createPublishBar();
  const body = el('div', {});
  root.replaceChildren(bar.node, body);

  async function showList(force = false) {
    if (!force && !confirmLeave()) return;
    setDirty(false);
    body.replaceChildren(el('p', { class: 'muted' }, 'Cargando…'));
    try {
      const data = await api('/admin/api/campaigns');
      bar.set(data.publish);
      body.replaceChildren(
        el('p', { class: 'muted small' }, 'Páginas de campaña de temporada. Una campaña se publica cuando está "Lista" y se pulsa Publicar; no inventamos precios ni condiciones: todo lo escribe usted.'),
        el('div', { class: 'row' }, el('button', { type: 'button', class: 'btn primary', onclick: () => showNew() }, 'Nueva campaña')),
        data.campaigns.length
          ? el('ul', { class: 'records' }, data.campaigns.map((c) => el('li', {}, el('button', { type: 'button', class: 'record', onclick: () => showOne(c.id) },
            el('span', { class: 'record-label' }, c.titleEs || c.titleEn || c.slug, el('span', { class: 'muted small' }, ` · ${c.pieces} pieza(s) · ${whenPanama(c.startsAt)} a ${whenPanama(c.endsAt)}`)),
            el('span', { class: `badge ${PHASE_TONE[c.phase] === 'ok' ? 'ok' : PHASE_TONE[c.phase] === 'warn' ? 'warn' : ''}` }, PHASE_LABEL[c.phase])))))
          : el('p', { class: 'muted' }, 'Todavía no hay campañas.'));
    } catch (err) {
      body.replaceChildren(el('p', { class: 'notice error' }, err.message));
    }
  }

  function showNew() {
    setDirty(false);
    const slug = el('input', { type: 'text', name: 'slug', maxlength: '60', placeholder: 'black-friday-2026', autocomplete: 'off', autocapitalize: 'none' });
    const es = el('input', { type: 'text', maxlength: '300', placeholder: 'Black Friday' });
    const en = el('input', { type: 'text', maxlength: '300', placeholder: 'Black Friday' });
    const errors = el('p', { class: 'field-error', role: 'alert' });
    body.replaceChildren(el('form', { class: 'editor', novalidate: true, onsubmit: async (ev) => {
      ev.preventDefault();
      errors.textContent = '';
      try {
        const out = await api('/admin/api/campaigns', { method: 'POST', body: { slug: slug.value, titleEs: es.value, titleEn: en.value } });
        bar.markChanged();
        setDirty(false);
        toast('Campaña creada como borrador.');
        draw(out, []);
      } catch (err) {
        errors.textContent = err.data?.fields ? fieldErrors(err.data.fields) : err.message;
      }
    } },
    el('h2', {}, 'Nueva campaña'),
    el('p', { class: 'muted small' }, 'La dirección no se puede cambiar después: es el enlace que se comparte. Solo letras minúsculas, números y guiones.'),
    el('label', { class: 'col' }, el('span', { class: 'lang' }, 'Dirección (después de /campaigns/)'), slug),
    el('div', { class: 'cols' }, el('label', { class: 'col' }, el('span', { class: 'lang' }, 'Título en español'), es), el('label', { class: 'col' }, el('span', { class: 'lang' }, 'Title in English'), en)),
    errors,
    el('div', { class: 'row' }, el('button', { type: 'submit', class: 'btn primary' }, 'Crear borrador'), el('button', { type: 'button', class: 'btn', onclick: () => showList() }, 'Cancelar'))));
  }

  /** `keepScroll`: after a save the screen is drawn again; put the person back where they were. */
  async function showOne(id, { keepScroll = false } = {}) {
    const y = keepScroll ? window.scrollY : 0;
    setDirty(false);
    body.replaceChildren(el('p', { class: 'muted' }, 'Cargando…'));
    try {
      const out = await api(path(id));
      draw(out, out.events || []);
      if (keepScroll) window.scrollTo(0, y);
    } catch (err) {
      body.replaceChildren(el('p', { class: 'notice error' }, err.message), backLink());
    }
  }
  const backLink = () => el('button', { type: 'button', class: 'link', onclick: () => showList() }, '← Volver a las campañas');

  function draw(out, events) {
    const { campaign: c, items, warnings, phase } = out;
    const f = {}; // field -> () => value
    const text = (value, rows = 2) => { const t = el('textarea', { rows: String(rows), maxlength: '8000' }); t.value = value ?? ''; return t; };
    const line = (value) => { const i = el('input', { type: 'text', maxlength: '300' }); i.value = value ?? ''; return i; };
    const col = (lang, input) => el('label', { class: 'col' }, el('span', { class: 'lang' }, lang), input);

    const pair = (label, base, kind, rows) => {
      const make = kind === 'paras' ? text : (v) => line(v);
      const a = kind === 'paras' ? make(paragraphsToText(c[`${base}Es`]), rows) : make(c[`${base}Es`]);
      const b = kind === 'paras' ? make(paragraphsToText(c[`${base}En`]), rows) : make(c[`${base}En`]);
      f[`${base}Es`] = kind === 'paras' ? () => textToParagraphs(a.value) : () => a.value;
      f[`${base}En`] = kind === 'paras' ? () => textToParagraphs(b.value) : () => b.value;
      const warn = el('ul', { class: 'warns', 'aria-live': 'polite' });
      const check = () => warn.replaceChildren(...lintPair(a.value, b.value).map((w) => el('li', { class: 'warn-line' }, `⚠ ${w.message}`)));
      a.addEventListener('input', check); b.addEventListener('input', check); check();
      return el('fieldset', { class: 'pair' }, el('legend', {}, label), el('div', { class: 'cols' }, col('Español', a), col('English', b)), warn);
    };

    const status = el('select', {}, Object.entries(CAMPAIGN_STATUS_LABEL).map(([v, l]) => el('option', { value: v, selected: v === c.status }, l)));
    const starts = el('input', { type: 'datetime-local' }); starts.value = msToPanama(c.startsAt);
    const ends = el('input', { type: 'datetime-local' }); ends.value = msToPanama(c.endsAt);
    // The field itself follows the phone's language; this line always spells the date out in Spanish.
    const dateHint = (input) => {
      const note = el('p', { class: 'hint', 'aria-live': 'polite' });
      const draw = () => { note.textContent = longWhenPanama(panamaToMs(input.value)); };
      input.addEventListener('input', draw); draw();
      return note;
    };
    const hero = el('input', { type: 'text', maxlength: '200', placeholder: 'Suba una imagen o escriba una ruta', 'aria-label': 'Imagen principal' }); hero.value = c.heroImage;
    const heroBlock = heroPicker(c, hero);
    // The registration form: a switch, two optional questions, and the shop's words around it. Name and WhatsApp are always asked.
    const flags = {};
    const flag = (key, label) => {
      const box = el('input', { type: 'checkbox', checked: Boolean(c[key]) });
      flags[key] = box;
      return el('label', { class: 'check' }, box, el('span', {}, label));
    };
    const formSwitch = flag('formEnabled', 'Mostrar el formulario de registro en la página');
    const formAsks = [flag('formAskEmail', 'Pedir también el correo (opcional para quien se registra)'), flag('formAskMessage', 'Pedir también un mensaje (opcional)')];
    const formBlock = el('fieldset', { class: 'pair' }, el('legend', {}, 'Formulario de registro'),
      el('p', { class: 'muted small' }, 'Siempre pide nombre y WhatsApp. La persona acepta un texto de consentimiento (Ley 81 de 2019) que es fijo y no se edita aquí.'),
      formSwitch, ...formAsks,
      pair('Título del formulario', 'formHeading', 'line'),
      pair('Texto del botón', 'formButton', 'line'),
      pair('Mensaje de gracias (al registrarse)', 'formThanks', 'line'));
    const showForm = () => { formBlock.classList.toggle('is-off', !flags.formEnabled.checked); };
    flags.formEnabled.addEventListener('change', showForm); showForm();
    const errors = el('p', { class: 'field-error', role: 'alert' });

    async function save(ev) {
      ev.preventDefault();
      const next = { status: status.value, startsAt: starts.value || null, endsAt: ends.value || null, heroImage: hero.value };
      for (const [k, box] of Object.entries(flags)) next[k] = box.checked;
      for (const [k, read] of Object.entries(f)) next[k] = read();
      const patch = { expectedUpdatedAt: c.updatedAt };
      const same = { status: c.status, startsAt: msToPanama(c.startsAt) || null, endsAt: msToPanama(c.endsAt) || null, heroImage: c.heroImage };
      for (const [k, v] of Object.entries(next)) {
        const before = k in same ? same[k] : c[k];
        if (JSON.stringify(v) !== JSON.stringify(before)) patch[k] = v;
      }
      if (Object.keys(patch).length === 1) { errors.textContent = 'No hay cambios que guardar.'; return; }
      errors.textContent = '';
      try {
        const res = await api(path(c.id), { method: 'PATCH', body: patch });
        bar.markChanged();
        toast(res.warnings.length ? `Guardado, con ${res.warnings.length} aviso(s).` : 'Guardado.', { tone: res.warnings.length ? 'warn' : 'ok' });
        showOne(c.id, { keepScroll: true });
      } catch (err) {
        if (err.code === 'conflict') { toast(err.message, { tone: 'error' }); return showOne(c.id); }
        errors.textContent = err.data?.fields ? fieldErrors(err.data.fields) : err.message;
      }
    }

    const form = el('form', { class: 'editor', novalidate: true, onsubmit: save },
      el('h2', {}, c.titleEs || c.titleEn || c.slug),
      el('p', { class: 'muted small' }, `${campaignPath(c.slug)} · ${PHASE_LABEL[phase]} · actualizada ${formatWhen(c.updatedAt)} por ${c.updatedBy}`),
      status.value === 'ready' ? el('p', { class: 'notice' }, 'Está "Lista": la próxima publicación la sube al sitio. El estado "En curso" o "Finalizada" se calcula solo con las fechas.') : null,
      el('fieldset', { class: 'pair' }, el('legend', {}, 'Estado y fechas (hora de Panamá)'),
        el('div', { class: 'cols' }, col('Estado', status), heroBlock),
        el('div', { class: 'cols' }, el('div', {}, col('Inicio', starts), dateHint(starts)), el('div', {}, col('Cierre', ends), dateHint(ends)))),
      pair('Título', 'title', 'line'),
      pair('Subtítulo', 'subtitle', 'line'),
      pair('Introducción', 'intro', 'paras', 6),
      pair('Términos y condiciones', 'terms', 'paras', 5),
      pair('Texto del botón', 'ctaLabel', 'line'),
      pair('Mensaje de WhatsApp (precargado)', 'ctaMessage', 'line'),
      el('p', { class: 'muted small' }, 'Párrafos: separe con una línea en blanco.'),
      formBlock,
      errors,
      el('div', { class: 'row' }, el('button', { type: 'submit', class: 'btn primary' }, 'Guardar campaña'), el('button', { type: 'button', class: 'btn', onclick: () => showList() }, 'Volver')));

    trackForm(form);
    body.replaceChildren(backLink(), form, piecesCard(out), registrationsCard(c), warningsCard(warnings), historyCard(events));
  }

  /**
   * The hero image: pick a file, it is uploaded to the media bucket, and its address fills the field. Nothing on the page
   * changes until "Guardar campaña" is pressed. The field stays editable for a static file already in the site.
   */
  function heroPicker(c, hero) {
    const MAX = 6 * 1024 * 1024;
    const file = el('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp,image/avif', 'aria-label': 'Elegir una imagen' });
    const note = el('p', { class: 'hint', 'aria-live': 'polite' }, 'JPG, PNG, WebP o AVIF, hasta 6 MB.');
    const preview = el('img', { class: 'hero-preview', alt: 'Vista previa de la imagen principal', hidden: true });
    const previewNote = el('p', { class: 'hint', 'aria-live': 'polite' });
    const showPreview = () => {
      const v = hero.value.trim();
      const ok = /^https:\/\/media\.panamatreasures\.com\//.test(v);
      preview.hidden = !ok;
      previewNote.textContent = '';
      if (ok) preview.src = v;
    };
    preview.addEventListener('error', () => { preview.hidden = true; previewNote.textContent = 'No se pudo mostrar la vista previa de esa dirección. Si acaba de subirla, espere un minuto y recargue.'; });
    hero.addEventListener('input', showPreview);
    file.addEventListener('change', async () => {
      const f = file.files?.[0];
      if (!f) return;
      if (f.size > MAX) { note.textContent = 'La imagen pesa más de 6 MB. Reduzca su tamaño e intente de nuevo.'; file.value = ''; return; }
      note.textContent = 'Subiendo…';
      file.disabled = true;
      try {
        const out = await uploadFile(`/admin/api/upload/campaigns/${encodeURIComponent(c.id)}`, f);
        hero.value = out.url;
        hero.dispatchEvent(new Event('input', { bubbles: true })); // marks the form unsaved and refreshes the preview
        note.textContent = 'Imagen subida. Pulse "Guardar campaña" para usarla.';
      } catch (err) {
        note.textContent = err.message;
      } finally {
        file.disabled = false;
        file.value = '';
      }
    });
    showPreview();
    return el('div', { class: 'col' }, el('span', { class: 'lang' }, 'Imagen principal'), file, note, hero, preview, previewNote);
  }

  /** The people who registered on the page: who they are, whether the shop has answered, a CSV, and deletion on request. */
  function registrationsCard(c) {
    const list = el('div', { class: 'collections' }, el('p', { class: 'muted small' }, 'Cargando…'));
    const summary = el('p', { class: 'muted small' });
    const csv = el('a', { class: 'btn', href: `${path(c.id)}/registrations.csv`, download: `registros-${c.slug}.csv` }, 'Descargar CSV');
    const card = el('section', { class: 'card' }, el('h3', {}, 'Registros'), summary, list, el('div', { class: 'row' }, csv));

    async function load() {
      try {
        const out = await api(`${path(c.id)}/registrations`);
        const n = out.counts;
        summary.textContent = n.total
          ? `${n.total} registro(s): ${n.new} nuevo(s), ${n.contacted} contactado(s), ${n.closed} cerrado(s). Contacte a cada persona por WhatsApp.`
          : c.formEnabled ? 'Todavía nadie se ha registrado.' : 'El formulario está apagado y no hay registros.';
        csv.hidden = !n.total;
        list.replaceChildren(...out.registrations.map(row));
      } catch (err) {
        list.replaceChildren(el('p', { class: 'notice error' }, err.message));
      }
    }

    async function setStatus(r, status) {
      try {
        await api(`${path(c.id)}/registrations/${r.id}`, { method: 'PATCH', body: { status } });
        toast(`Marcado como ${REG_STATUS_LABEL[status].toLowerCase()}.`);
        await load();
      } catch (err) { toast(err.message, { tone: 'error' }); }
    }

    async function remove(r) {
      if (!globalThis.confirm(`¿Eliminar el registro de ${r.name}? Se borra para siempre y no se puede deshacer. Úselo cuando la persona pida cancelar sus datos.`)) return;
      try {
        await api(`${path(c.id)}/registrations/${r.id}`, { method: 'DELETE' });
        toast('Registro eliminado.');
        await load();
      } catch (err) { toast(err.message, { tone: 'error' }); }
    }

    function row(r) {
      const digits = String(r.whatsapp).replace(/\D/g, '');
      return el('div', { class: 'para' },
        el('div', { class: 'reg-head' }, el('strong', {}, r.name), el('span', { class: `badge ${r.status === 'new' ? 'warn' : ''}` }, REG_STATUS_LABEL[r.status])),
        el('p', { class: 'muted small' }, `${formatWhen(r.createdAt)} · ${r.lang === 'en' ? 'inglés' : 'español'}${r.handledBy ? ` · atendido por ${r.handledBy}` : ''}`),
        el('p', {}, el('a', { href: `https://wa.me/${digits}`, target: '_blank', rel: 'noopener noreferrer' }, `WhatsApp ${r.whatsapp}`)),
        r.email ? el('p', { class: 'small' }, r.email) : null,
        r.message ? el('p', { class: 'small' }, r.message) : null,
        el('div', { class: 'row' },
          ...Object.keys(REG_STATUS_LABEL).filter((s) => s !== r.status).map((s) => el('button', { type: 'button', class: 'btn', onclick: () => setStatus(r, s) }, `Marcar ${REG_STATUS_LABEL[s].toLowerCase()}`)),
          el('button', { type: 'button', class: 'btn danger', onclick: () => remove(r) }, 'Eliminar')));
    }

    load();
    return card;
  }

  function piecesCard(out) {
    const c = out.campaign;
    let rows = out.items.map((i) => ({ ...i }));
    const saved = out.items.map((i) => ({ itemId: i.itemId, priceUsd: i.priceUsd, wasPriceUsd: i.wasPriceUsd }));
    const list = el('div', { class: 'collections' });
    const err = el('p', { class: 'field-error', role: 'alert' });
    const saveBtn = el('button', { type: 'button', class: 'btn primary', onclick: save }, 'Guardar piezas');
    const picker = el('input', { type: 'search', placeholder: 'Añadir pieza: N.º, marca, modelo o título de joya', autocomplete: 'off' });
    const results = el('ul', { class: 'records' });
    let inventory = null;

    const current = () => rows.map((r) => ({ itemId: r.itemId, priceUsd: r.priceUsd ?? null, wasPriceUsd: r.wasPriceUsd ?? null }));
    const dirty = () => { const same = sameItems(current(), saved); saveBtn.disabled = same; if (!same) setDirty(true); };

    function draw() {
      list.replaceChildren(...(rows.length ? rows.map(row) : [el('p', { class: 'muted small' }, 'Sin piezas todavía.')]));
      dirty();
    }
    function row(r, i) {
      const price = el('input', { type: 'text', inputmode: 'numeric', placeholder: r.catalogPriceUsd != null ? `catálogo ${formatMoney(r.catalogPriceUsd)}` : 'catálogo', 'aria-label': 'Precio de campaña' });
      price.value = r.priceUsd ?? '';
      const was = el('input', { type: 'text', inputmode: 'numeric', placeholder: 'precio anterior (opcional)', 'aria-label': 'Precio anterior' });
      was.value = r.wasPriceUsd ?? '';
      const take = () => { r.priceUsd = priceFromText(price.value); r.wasPriceUsd = priceFromText(was.value); dirty(); };
      price.addEventListener('input', take); was.addEventListener('input', take);
      return el('div', { class: 'para' },
        el('strong', {}, `${itemNo({ id: r.itemId })} · ${r.label}`),
        el('span', { class: 'muted small' }, ` ${r.status ? STATUS_LABEL[r.status] : ''}${r.onSite === false ? ' · no está en el sitio' : ''}`),
        el('div', { class: 'cols' }, col2('Precio de campaña', price), col2('Precio anterior', was)),
        el('div', { class: 'row' },
          el('button', { type: 'button', class: 'link small', disabled: i === 0, onclick: () => { [rows[i - 1], rows[i]] = [rows[i], rows[i - 1]]; draw(); } }, 'Subir'),
          el('button', { type: 'button', class: 'link small', disabled: i === rows.length - 1, onclick: () => { [rows[i + 1], rows[i]] = [rows[i], rows[i + 1]]; draw(); } }, 'Bajar'),
          el('button', { type: 'button', class: 'link small', onclick: () => { rows.splice(i, 1); draw(); } }, 'Quitar')));
    }
    const col2 = (label, input) => el('label', { class: 'col' }, el('span', { class: 'lang' }, label), input);

    async function search() {
      const q = picker.value.trim().toLowerCase();
      if (!q) { results.replaceChildren(); return; }
      // Watches and, from the second catalog, jewelry and gems: one list, each piece with its own number (PT-, PJ-, PG-).
      if (!inventory) {
        const [watches, jewels] = await Promise.all([api('/admin/api/inventory'), api('/admin/api/jewelry').catch(() => ({ items: [] }))]); // an older admin without jewelry still lists watches
        inventory = [
          ...watches.items.map((i) => ({ ...i, label: `${i.brand} ${i.model}`, hay: `${i.id} ${i.brand} ${i.model} ${i.reference}`, off: i.onSite?.state === 'off' })),
          ...jewels.items.map((i) => ({ ...i, label: [i.titleEs, i.reference].filter(Boolean).join(' · '), hay: `${i.id} ${i.titleEs} ${i.titleEn} ${i.reference} ${i.material} ${i.stones}`, off: false })),
        ];
      }
      const have = new Set(rows.map((r) => r.itemId));
      const hits = inventory.filter((i) => !have.has(i.id) && i.hay.toLowerCase().includes(q)).slice(0, 8);
      results.replaceChildren(...(hits.length ? hits.map((i) => el('li', {}, el('button', { type: 'button', class: 'record', onclick: () => {
        rows.push({ itemId: i.id, priceUsd: null, wasPriceUsd: null, label: i.label, catalogPriceUsd: i.priceUsd, status: i.status, onSite: i.off ? false : null });
        picker.value = ''; results.replaceChildren(); draw();
      } }, el('span', { class: 'record-label' }, `${itemNo(i)} · ${i.label}`), el('span', { class: 'muted small' }, formatMoney(i.priceUsd))))) : [el('li', { class: 'muted small' }, 'Sin resultados.')]));
    }
    picker.addEventListener('input', () => { search().catch((e) => { err.textContent = e.message; }); });

    async function save() {
      const items = current();
      if (items.some((i) => Number.isNaN(i.priceUsd) || Number.isNaN(i.wasPriceUsd))) { err.textContent = 'Hay un precio que no es un número.'; return; }
      err.textContent = '';
      try {
        await api(`${path(c.id)}/items`, { method: 'PUT', body: { items, expectedUpdatedAt: c.updatedAt } });
        bar.markChanged();
        toast('Piezas guardadas.');
        showOne(c.id, { keepScroll: true });
      } catch (e) {
        if (e.code === 'conflict') { toast(e.message, { tone: 'error' }); return showOne(c.id); }
        err.textContent = e.data?.fields ? fieldErrors(e.data.fields) : e.message;
      }
    }
    draw();
    return el('section', { class: 'card' }, el('h3', {}, 'Piezas de la campaña'),
      el('p', { class: 'muted small' }, 'El precio de campaña se deja vacío para usar el del catálogo. Solo escriba un precio anterior si fue un precio real publicado antes.'),
      list, picker, results, err, el('div', { class: 'row' }, saveBtn));
  }

  const warningsCard = (w) => el('section', { class: 'card' }, el('h3', {}, 'Avisos'),
    w.length ? el('ul', { class: 'warns' }, w.map((x) => el('li', { class: 'warn-line' }, `⚠ ${x.message}`))) : el('p', { class: 'muted small' }, 'Sin avisos.'));
  const historyCard = (events) => el('section', { class: 'card' }, el('h3', {}, 'Historial'),
    el('ul', { class: 'history' }, events.length ? events.map((e) => el('li', {}, `${formatWhen(e.at)} · ${e.actor} · ${campaignEventText(e)}`)): [el('li', { class: 'muted' }, 'Sin cambios registrados.')]));

  await showList();
}
