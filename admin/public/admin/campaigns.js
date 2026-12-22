// Campañas: seasonal landing pages (the first is Black Friday). The list, then one campaign: its dates, the copy in Spanish
// and English side by side, its pieces with optional campaign prices. Saving never blocks on a warning.
import { api, el, toast, uploadFile } from './dom.js';
import { fieldErrors, formatMoney, formatWhen, itemNo, STATUS_LABEL } from './format.js';
import { CAMPAIGN_STATUS_LABEL, PHASE_LABEL, STEP_LABELS, nextStep, publishBlocker, PHASE_TONE, REG_STATUS_LABEL, campaignEventText, campaignPath, longWhenPanama, paragraphsToText, priceFromText, sameItems, textToParagraphs, whenPanama } from './campaigns-format.js';
import { confirmLeave, setDirty, trackForm } from './guard.js';
import { subClosed, subOpened } from './back.js';
import { askConfirm } from './confirm-dialog.js';
import { lintPair } from './lint.js';
import { msToPanama, panamaToMs } from './dates.js';
import { createPublishBar } from './publish-bar.js';
import { askCampaignPublish } from './campaign-publish.js';
import { browserStore, clearDraft, clearPart, listDrafts, loadDraft, sameData, saveDraft, usefulDraft } from './campaign-autosave.js';
import { BIG_CHANGE_PCT, applyPlan, clearPrices, discountedPrice, inventoryRows, parsePercent, percentOff, planDiscount } from './campaign-pricing.js';

// Keep in step with MAX_ITEMS in admin/src/lib/campaigns.js.
const MAX_PIECES = 200;

const path = (id) => `/admin/api/campaigns/${encodeURIComponent(id)}`;

export async function renderCampaigns(root) {
  const bar = createPublishBar({ slim: true });
  const store = browserStore(); // emergency copy of unsaved work; null when the browser blocks storage
  const body = el('div', {});
  root.replaceChildren(bar.node, body);

  async function showList(force = false) {
    if (!force && !confirmLeave()) return;
    setDirty(false);
    subClosed();
    body.replaceChildren(el('p', { class: 'muted' }, 'Cargando…'));
    try {
      const data = await api('/admin/api/campaigns');
      bar.set(data.publish);
      const unsaved = new Map(listDrafts(store).map((d) => [d.id, d.savedAt]));
      body.replaceChildren(
        el('p', { class: 'muted small' }, 'Páginas de campaña de temporada. Una campaña se publica cuando está "Lista" y se pulsa Publicar; no inventamos precios ni condiciones: todo lo escribe usted.'),
        el('div', { class: 'row' }, el('button', { type: 'button', class: 'btn primary', onclick: () => showNew() }, 'Nueva campaña')),
        data.campaigns.length
          ? el('ul', { class: 'records' }, data.campaigns.map((c) => el('li', {}, el('button', { type: 'button', class: 'record', onclick: () => showOne(c.id) },
            el('span', { class: 'record-label' }, c.titleEs || c.titleEn || c.slug, el('span', { class: 'muted small' }, ` · ${c.pieces} pieza(s) · ${whenPanama(c.startsAt)} a ${whenPanama(c.endsAt)}`)),
            unsaved.has(String(c.id)) ? el('span', { class: 'badge warn', title: `Copia de seguridad del ${formatWhen(unsaved.get(String(c.id)))}` }, 'Cambios sin guardar') : null,
            el('span', { class: `badge ${PHASE_TONE[c.phase] === 'ok' ? 'ok' : PHASE_TONE[c.phase] === 'warn' ? 'warn' : ''}` }, PHASE_LABEL[c.phase])))))
          : el('p', { class: 'muted' }, 'Todavía no hay campañas.'));
    } catch (err) {
      body.replaceChildren(el('p', { class: 'notice error' }, err.message));
    }
  }

  function showNew() {
    setDirty(false);
    if (body.isConnected) subOpened(() => showList(true));   // a save can finish after the person left
    const slug = el('input', { type: 'text', name: 'slug', maxlength: '60', placeholder: 'black-friday-2026', autocomplete: 'off', autocapitalize: 'none' });
    const es = el('input', { type: 'text', maxlength: '300', placeholder: 'Black Friday' });
    const en = el('input', { type: 'text', maxlength: '300', placeholder: 'Black Friday' });
    const errors = el('p', { class: 'field-error', role: 'alert' });
    const form = el('form', { class: 'editor', novalidate: true, onsubmit: async (ev) => {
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
    el('div', { class: 'row' }, el('button', { type: 'submit', class: 'btn primary' }, 'Crear borrador'), el('button', { type: 'button', class: 'btn', onclick: () => showList() }, 'Cancelar')));
    trackForm(form);
    body.replaceChildren(form);
  }

  /** `keepScroll`: after a save the screen is drawn again; put the person back where they were. */
  async function showOne(id, { keepScroll = false } = {}) {
    const y = keepScroll ? window.scrollY : 0;
    setDirty(false);
    if (body.isConnected) subOpened(() => showList(true));   // a save can finish after the person left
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
    const fset = {}; // field -> (value) => puts it back (used to restore a copy)
    const text = (value, rows = 2) => { const t = el('textarea', { rows: String(rows), maxlength: '8000' }); t.value = value ?? ''; return t; };
    const line = (value) => { const i = el('input', { type: 'text', maxlength: '300' }); i.value = value ?? ''; return i; };
    const col = (lang, input) => el('label', { class: 'col' }, el('span', { class: 'lang' }, lang), input);

    const pair = (label, base, kind, rows) => {
      const make = kind === 'paras' ? text : (v) => line(v);
      const a = kind === 'paras' ? make(paragraphsToText(c[`${base}Es`]), rows) : make(c[`${base}Es`]);
      const b = kind === 'paras' ? make(paragraphsToText(c[`${base}En`]), rows) : make(c[`${base}En`]);
      f[`${base}Es`] = kind === 'paras' ? () => textToParagraphs(a.value) : () => a.value;
      f[`${base}En`] = kind === 'paras' ? () => textToParagraphs(b.value) : () => b.value;
      const put = (input) => (v) => { input.value = kind === 'paras' ? paragraphsToText(v) : (v ?? ''); input.dispatchEvent(new Event('input', { bubbles: true })); };
      fset[`${base}Es`] = put(a); fset[`${base}En`] = put(b);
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

    const readForm = () => {
      const next = { status: status.value, startsAt: starts.value || null, endsAt: ends.value || null, heroImage: hero.value };
      for (const [k, box] of Object.entries(flags)) next[k] = box.checked;
      for (const [k, read] of Object.entries(f)) next[k] = read();
      return next;
    };

    // ── Emergency copy: while something is unsaved, a copy is left in this browser every second or so (see campaign-autosave.js). ──
    const auto = { armed: false, dead: false, timer: null, pieces: null, restorePieces: null, note: el('p', { class: 'hint', 'aria-live': 'polite' }) };
    let savedForm = null;
    const flush = () => {
      if (!auto.armed || auto.dead || !store) return;
      const form = readForm();
      const ok = saveDraft(store, c.id, { baseUpdatedAt: c.updatedAt, form: sameData(form, savedForm) ? null : form, pieces: auto.pieces });
      auto.note.textContent = ok ? `Copia de seguridad automática en este navegador: ${formatWhen(Date.now())}.` : '';
    };
    const schedule = () => { clearTimeout(auto.timer); auto.timer = setTimeout(flush, 1000); };
    auto.setPieces = (rows) => { auto.pieces = rows; schedule(); };

    /** Saves what changed in the form. Returns the server's answer ({ warnings: [] } when nothing changed) or null when it failed. */
    async function persist(next) {
      const patch = { expectedUpdatedAt: c.updatedAt };
      const same = { status: c.status, startsAt: msToPanama(c.startsAt) || null, endsAt: msToPanama(c.endsAt) || null, heroImage: c.heroImage };
      for (const [k, v] of Object.entries(next)) {
        const before = k in same ? same[k] : c[k];
        if (JSON.stringify(v) !== JSON.stringify(before)) patch[k] = v;
      }
      errors.textContent = '';
      if (Object.keys(patch).length === 1) return { warnings: [], unchanged: true };
      try {
        const res = await api(path(c.id), { method: 'PATCH', body: patch });
        clearTimeout(auto.timer); auto.dead = true; clearPart(store, c.id, 'form');
        bar.markChanged();
        return res;
      } catch (err) {
        if (err.code === 'conflict') { toast(err.message, { tone: 'error' }); showOne(c.id); return null; }
        errors.textContent = err.data?.fields ? fieldErrors(err.data.fields) : err.message;
        return null;
      }
    }

    const saved = (res) => toast(res.warnings.length ? `Guardado, con ${res.warnings.length} aviso(s).` : 'Guardado.', { tone: res.warnings.length ? 'warn' : 'ok' });

    async function save(ev) {
      ev.preventDefault();
      const res = await persist(readForm());
      if (!res) return;
      if (res.unchanged) { errors.textContent = 'No hay cambios que guardar.'; return; }
      saved(res);
      showOne(c.id, { keepScroll: true });
    }

    async function publishCampaign() {
      if (auto.pieces) { errors.textContent = 'Hay piezas o precios sin guardar. Pulse «Guardar piezas» y vuelva a intentar.'; return; }
      errors.textContent = '';
      const next = readForm();
      const alreadyReady = c.status === 'ready';
      const choice = await askCampaignPublish({
        name: next.titleEs || next.titleEn || c.slug,
        alreadyReady,
        blocker: publishBlocker({ startsAt: panamaToMs(next.startsAt), endsAt: panamaToMs(next.endsAt) }, items.length),
        warnings,
      });
      if (!choice) return;
      if (choice === 'live') next.status = 'ready';
      else if (!alreadyReady) next.status = 'draft';
      const res = await persist(next);
      if (!res) return;
      if (choice === 'draft') {
        saved(res);
      } else {
        try {
          await api('/admin/api/publish', { method: 'POST' });
          toast('Publicación solicitada. Tarda unos minutos en verse en el sitio.');
        } catch (err) {
          toast(`La campaña quedó «Lista», pero no se envió a producción: ${err.message}`, { tone: 'error' });
        }
      }
      showOne(c.id, { keepScroll: true });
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
      el('div', { class: 'row' }, el('button', { type: 'submit', class: 'btn' }, 'Guardar campaña'),
        c.status === 'archived' ? null : el('button', { type: 'button', class: 'btn primary', onclick: publishCampaign }, 'Publicar campaña'),
        el('button', { type: 'button', class: 'btn', onclick: () => showList() }, 'Volver')));

    savedForm = readForm();
    form.addEventListener('input', schedule); form.addEventListener('change', schedule);
    form.querySelector('h2').after(auto.note);
    trackForm(form);
    const pieces = piecesCard(out, auto);
    // replaceChildren(null) would write the text "null", so an absent banner is dropped first.
    body.replaceChildren(...[backLink(), recoveryBanner(out, savedForm), form, pieces, registrationsCard(c), warningsCard(warnings), historyCard(events), endCard(out), stepsBar(out)].filter(Boolean));
    if (!body.querySelector('.recovery')) auto.armed = true;

    // A copy left by an earlier session that still differs from what is saved: offer it back. Until the person chooses, no new
    // copy is written, so the old one cannot be overwritten by a few keystrokes.
    function recoveryBanner(out, saved) {
      const d = usefulDraft(loadDraft(store, c.id), saved, out.items);
      if (!d) { clearDraft(store, c.id); return null; }
      const parts = [d.form ? 'datos de la campaña' : null, d.pieces ? 'piezas y precios' : null].filter(Boolean).join(' y ');
      const box = el('div', { class: 'notice recovery', role: 'status' },
        el('p', {}, el('strong', {}, 'Hay cambios sin guardar de una sesión anterior. '), `Copia de seguridad del ${formatWhen(d.savedAt)}: ${parts}.`),
        d.baseUpdatedAt !== c.updatedAt ? el('p', { class: 'muted small' }, 'La campaña se guardó después de esa copia. Revise los datos antes de guardar.') : null,
        el('p', { class: 'muted small' }, 'Mientras no elija, no se hace una copia nueva.'),
        el('div', { class: 'row' },
          el('button', { type: 'button', class: 'btn primary', onclick: () => {
            if (d.form) restoreForm(d.form);
            if (d.pieces) auto.restorePieces(d.pieces);
            setDirty(true); box.remove(); auto.armed = true; schedule();
          } }, 'Restaurar'),
          el('button', { type: 'button', class: 'btn', onclick: () => { clearDraft(store, c.id); box.remove(); auto.armed = true; } }, 'Descartar')));
      return box;
    }

    function restoreForm(v) {
      if ('status' in v) status.value = v.status;
      if ('startsAt' in v) { starts.value = v.startsAt ?? ''; starts.dispatchEvent(new Event('input', { bubbles: true })); }
      if ('endsAt' in v) { ends.value = v.endsAt ?? ''; ends.dispatchEvent(new Event('input', { bubbles: true })); }
      if ('heroImage' in v) { hero.value = v.heroImage ?? ''; hero.dispatchEvent(new Event('input', { bubbles: true })); }
      for (const [k, box] of Object.entries(flags)) if (k in v) { box.checked = Boolean(v[k]); box.dispatchEvent(new Event('change', { bubbles: true })); }
      for (const k of Object.keys(fset)) if (k in v) fset[k](v[k]);
    }
  }

  /** Borrador → Lista → En vivo, with what to do next. Sticky at the bottom (above the menu bar on a phone). */
  function stepsBar({ campaign: c, items, phase }) {
    const n = nextStep(c, items.length, phase);
    return el('nav', { class: 'cstep', 'aria-label': 'Avance de la campaña' },
      el('ol', { class: 'cstep-list' }, STEP_LABELS.map((label, i) => el('li', {
        class: `cstep-i ${i < n.current || (n.done && n.current === 2) ? 'is-done' : ''} ${i === n.current && !n.done ? 'is-now' : ''}`,
        'aria-current': i === n.current && !n.done ? 'step' : null,
      }, el('span', { class: 'cstep-n', 'aria-hidden': 'true' }, String(i + 1)), label))),
      el('p', { class: 'cstep-next' }, n.text));
  }

  /**
   * The end of a campaign's life, at the bottom of its screen. A draft that never reached the site can be deleted (the server checks:
   * never "Lista", no registrations). Anything else is archived: it leaves the site at the next Publicar and keeps its registrations.
   */
  function endCard(out) {
    const { campaign: c, deletable } = out;
    const name = c.titleEs || c.titleEn || c.slug;
    if (deletable) {
      return el('div', { class: 'danger-zone' },
        el('p', { class: 'muted small' }, 'Este borrador nunca salió en el sitio y no tiene registros: puede eliminarlo. No se puede deshacer.'),
        el('button', { type: 'button', class: 'btn danger', onclick: async () => {
          if (!confirmLeave()) return;
          if (!(await askConfirm({ title: 'Eliminar borrador', message: [`¿Eliminar el borrador «${name}» y sus piezas?`, 'No se puede deshacer.'], confirmLabel: 'Eliminar borrador', danger: true }))) return;
          try {
            await api(path(c.id), { method: 'DELETE', body: { confirm: c.id } });
            setDirty(false); clearDraft(store, c.id);
            toast('Borrador eliminado.');
            showList(true);
          } catch (err) {
            toast(err.message, { tone: 'error' });
            if (err.code === 'conflict') showOne(c.id);
          }
        } }, 'Eliminar borrador'));
    }
    if (c.status === 'archived') return null;
    return el('div', { class: 'danger-zone' },
      el('p', { class: 'muted small' }, 'Archivar la saca del sitio en la próxima publicación. Se conservan sus piezas, sus registros y su historial.'),
      el('button', { type: 'button', class: 'btn', onclick: async () => {
        if (!confirmLeave()) return;
        if (!(await askConfirm({ title: 'Archivar campaña', message: [`¿Archivar «${name}»?`, 'Deja de salir en el sitio después de pulsar «Revisar y publicar». Puede volver a ponerla en «Borrador» o «Lista» cuando quiera.'], confirmLabel: 'Archivar' }))) return;
        try {
          await api(path(c.id), { method: 'PATCH', body: { status: 'archived', expectedUpdatedAt: c.updatedAt } });
          setDirty(false);
          bar.markChanged();
          toast('Campaña archivada. Pulse «Revisar y publicar» para que salga del sitio.');
          showOne(c.id);
        } catch (err) {
          toast(err.message, { tone: 'error' });
          if (err.code === 'conflict') showOne(c.id);
        }
      } }, 'Archivar'));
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
      if (!(await askConfirm({ title: 'Eliminar el registro', message: [`¿Eliminar el registro de ${r.name}?`, 'Se borra para siempre y no se puede deshacer. Úselo cuando la persona pida cancelar sus datos.'], confirmLabel: 'Eliminar', danger: true }))) return;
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

  function piecesCard(out, auto) {
    const c = out.campaign;
    let rows = out.items.map((i) => ({ ...i }));
    const saved = out.items.map((i) => ({ itemId: i.itemId, priceUsd: i.priceUsd, wasPriceUsd: i.wasPriceUsd }));
    const marked = new Set();
    let filter = '';
    let onlyMissing = false;
    const list = el('div', { class: 'price-rows' });
    const count = el('p', { class: 'muted small', 'aria-live': 'polite' });
    const err = el('p', { class: 'field-error', role: 'alert' });
    const saveBtn = el('button', { type: 'button', class: 'btn primary', onclick: save }, 'Guardar piezas');
    const picker = el('input', { type: 'search', placeholder: 'Añadir pieza: N.º, marca, modelo o título de joya', autocomplete: 'off' });
    const results = el('ul', { class: 'records' });
    const preview = el('div', { class: 'bulk-preview', hidden: true });
    let inventory = null;

    const current = () => rows.map((r) => ({ itemId: r.itemId, priceUsd: r.priceUsd ?? null, wasPriceUsd: r.wasPriceUsd ?? null }));
    const dirty = () => { const same = sameItems(current(), saved); saveBtn.disabled = same; if (!same) setDirty(true); auto.setPieces(same ? null : rows.map((r) => ({ ...r }))); };
    const visible = () => rows.filter((r) => (!filter || `${r.itemId} ${r.label}`.toLowerCase().includes(filter)) && (!onlyMissing || r.priceUsd == null));

    // Watches and, from the second catalog, jewelry and gems: one list, each piece with its own number (PT-, PJ-, PG-).
    async function loadInventory() {
      if (inventory) return inventory;
      const [watches, jewels] = await Promise.all([api('/admin/api/inventory'), api('/admin/api/jewelry').catch(() => ({ items: [] }))]); // an older admin without jewelry still lists watches
      inventory = [
        ...watches.items.map((i) => ({ ...i, label: `${i.brand} ${i.model}`, hay: `${i.id} ${i.brand} ${i.model} ${i.reference}`, off: i.onSite?.state === 'off' })),
        ...jewels.items.map((i) => ({ ...i, label: [i.titleEs, i.reference].filter(Boolean).join(' · '), hay: `${i.id} ${i.titleEs} ${i.titleEn} ${i.reference} ${i.material} ${i.stones}`, off: false })),
      ];
      return inventory;
    }

    function draw() {
      const shown = visible();
      list.replaceChildren(...(rows.length ? shown.map(row) : [el('p', { class: 'muted small' }, 'Sin piezas todavía.')]));
      const priced = rows.filter((r) => r.priceUsd != null).length;
      count.textContent = rows.length ? `${rows.length} pieza(s) · ${priced} con precio especial · ${rows.length - priced} sin precio especial · ${marked.size} marcada(s)${filter || onlyMissing ? ` · se ven ${shown.length}` : ''}` : '';
      dirty();
    }

    const field = (caption, input) => el('label', { class: 'pfield' }, el('span', { class: 'lang' }, caption), input);

    function row(r) {
      const i = rows.indexOf(r);
      const box = el('input', { type: 'checkbox', checked: marked.has(r.itemId), 'aria-label': `Marcar ${r.label}` });
      box.addEventListener('change', () => { if (box.checked) marked.add(r.itemId); else marked.delete(r.itemId); count.textContent = count.textContent.replace(/\d+ marcada/, `${marked.size} marcada`); });
      // Three labelled fields, left to right: the price today (read-only: what is struck through on the page), the % off, the special price.
      const base = r.wasPriceUsd ?? r.catalogPriceUsd;
      const current = el('input', { type: 'text', readonly: true, tabindex: '-1', class: 'readonly', 'aria-label': `Precio actual de ${r.label}` });
      current.value = base != null ? formatMoney(base) : 'sin precio';
      const price = el('input', { type: 'text', inputmode: 'numeric', placeholder: 'sin descuento', 'aria-label': `Precio especial de ${r.label}` });
      price.value = r.priceUsd ?? '';
      // The discount can be typed either way: the price, or the percentage off the catalog price (Dario decides piece by piece).
      const off = el('input', { type: 'text', inputmode: 'decimal', maxlength: '5', placeholder: '%', 'aria-label': `Porcentaje de descuento de ${r.label}` });
      const showOff = () => { const p = percentOff(r.wasPriceUsd ?? r.catalogPriceUsd, r.priceUsd); off.value = p ? String(p) : ''; };
      const take = () => { r.priceUsd = priceFromText(price.value); showOff(); dirty(); };
      price.addEventListener('input', take);
      off.addEventListener('input', () => {
        const t = off.value.trim();
        if (t === '') { r.priceUsd = null; price.value = ''; dirty(); return; }
        const p = parsePercent(t);
        if (p == null || r.catalogPriceUsd == null) return; // not a usable percentage yet: leave the price as it is
        r.priceUsd = discountedPrice(r.catalogPriceUsd, p);
        price.value = r.priceUsd;
        dirty();
      });
      showOff();
      return el('div', { class: 'prow' },
        el('label', { class: 'check prow-mark' }, box),
        el('div', { class: 'prow-name' },
          el('strong', {}, `${itemNo({ id: r.itemId })} · ${r.label}`),
          el('span', { class: 'muted small' }, ` ${r.status ? STATUS_LABEL[r.status] : ''}${r.onSite === false ? ' · no está en el sitio' : ''}${r.catalogPriceUsd != null ? ` · catálogo ${formatMoney(r.catalogPriceUsd)}` : ''}`)),
        el('div', { class: 'prow-prices' }, field('Precio actual', current), field('% de descuento', off), field('Precio especial', price)),
        el('div', { class: 'prow-actions' },
          el('button', { type: 'button', class: 'link small', disabled: i === 0, onclick: () => { [rows[i - 1], rows[i]] = [rows[i], rows[i - 1]]; draw(); } }, 'Subir'),
          el('button', { type: 'button', class: 'link small', disabled: i === rows.length - 1, onclick: () => { [rows[i + 1], rows[i]] = [rows[i], rows[i + 1]]; draw(); } }, 'Bajar'),
          el('button', { type: 'button', class: 'link small', onclick: () => { marked.delete(r.itemId); rows.splice(i, 1); draw(); } }, 'Quitar')));
    }

    async function search() {
      const q = picker.value.trim().toLowerCase();
      if (!q) { results.replaceChildren(); return; }
      const inv = await loadInventory();
      const have = new Set(rows.map((r) => r.itemId));
      const hits = inv.filter((i) => !have.has(i.id) && i.hay.toLowerCase().includes(q)).slice(0, 8);
      results.replaceChildren(...(hits.length ? hits.map((i) => el('li', {}, el('button', { type: 'button', class: 'record', onclick: () => {
        rows.push({ itemId: i.id, priceUsd: null, wasPriceUsd: null, label: i.label, catalogPriceUsd: i.priceUsd, status: i.status, onSite: i.off ? false : null });
        picker.value = ''; results.replaceChildren(); draw();
      } }, el('span', { class: 'record-label' }, `${itemNo(i)} · ${i.label}`), el('span', { class: 'muted small' }, formatMoney(i.priceUsd))))) : [el('li', { class: 'muted small' }, 'Sin resultados.')]));
    }
    picker.addEventListener('input', () => { search().catch((e) => { err.textContent = e.message; }); });

    // ── Precios en bloque: add the whole inventory, mark pieces, see the preview, then apply. Nothing is saved until "Guardar piezas". ──
    const pct = el('input', { type: 'text', inputmode: 'decimal', maxlength: '5', placeholder: 'por ejemplo 15', 'aria-label': 'Porcentaje de descuento' });
    const filterBox = el('input', { type: 'search', placeholder: 'Filtrar la lista (marca, modelo o N.º)', autocomplete: 'off', 'aria-label': 'Filtrar la lista' });
    filterBox.addEventListener('input', () => { filter = filterBox.value.trim().toLowerCase(); draw(); });
    const bulkNote = el('p', { class: 'hint', 'aria-live': 'polite' });

    async function addAll() {
      bulkNote.textContent = '';
      try {
        const add = inventoryRows(await loadInventory(), rows.map((r) => r.itemId));
        if (rows.length + add.length > MAX_PIECES) { bulkNote.textContent = `Una campaña admite hasta ${MAX_PIECES} piezas.`; return; }
        rows.push(...add);
        bulkNote.textContent = add.length ? `Se añadieron ${add.length} pieza(s) disponibles. Pulse "Guardar piezas" para conservarlas.` : 'No hay más piezas disponibles que añadir.';
        draw();
      } catch (e) { bulkNote.textContent = e.message; }
    }

    function showPreview() {
      preview.hidden = true;
      const p = parsePercent(pct.value);
      if (p == null) { bulkNote.textContent = 'Escriba un porcentaje entre 1 y 90, por ejemplo 15.'; return; }
      if (!marked.size) { bulkNote.textContent = 'Marque primero las piezas a las que se aplica el descuento.'; return; }
      bulkNote.textContent = '';
      const plan = planDiscount(rows, [...marked], p);
      const apply = plan.filter((x) => !x.skipped);
      const big = apply.some((x) => x.big);
      preview.replaceChildren(...[
        el('h4', {}, `Vista previa: ${p}% menos en ${apply.length} pieza(s)`),
        big ? el('p', { class: 'notice error' }, `⚠ Es más de ${BIG_CHANGE_PCT}% de descuento. Revise que no sea un error de dedo antes de aplicar.`) : null,
        el('div', { class: 'prev-table' }, plan.map((x) => el('div', { class: `prev-row${x.big ? ' big' : ''}` },
          el('span', {}, x.label),
          x.skipped
            ? el('span', { class: 'muted small' }, `no se cambia (${x.skipped})`)
            : el('span', {}, `${formatMoney(x.catalogPriceUsd)} → `, el('strong', {}, formatMoney(x.priceUsd)), ` (−${x.offPct}%)`)))),
        el('div', { class: 'row' },
          el('button', { type: 'button', class: 'btn primary', disabled: !apply.length, onclick: () => { rows = applyPlan(rows, plan); preview.hidden = true; draw(); bulkNote.textContent = `Precios puestos en ${apply.length} pieza(s). Pulse "Guardar piezas" para guardarlos.`; } }, 'Poner estos precios'),
          el('button', { type: 'button', class: 'btn', onclick: () => { preview.hidden = true; } }, 'Cancelar')),
      ].filter(Boolean));
      preview.hidden = false;
    }

    const bulk = el('fieldset', { class: 'pair' }, el('legend', {}, 'Precios en bloque'),
      el('p', { class: 'muted small' }, 'Añada todo el inventario disponible, marque las piezas y escriba el porcentaje. El precio original que se muestra tachado al lado del precio de campaña es el del catálogo. Se ve una vista previa antes de aplicar.'),
      el('div', { class: 'row' }, el('button', { type: 'button', class: 'btn', onclick: addAll }, 'Añadir todo el inventario disponible')),
      filterBox,
      el('label', { class: 'check' }, (() => { const b = el('input', { type: 'checkbox' }); b.addEventListener('change', () => { onlyMissing = b.checked; draw(); }); return b; })(), ' Ver solo las que todavía no tienen precio especial'),
      el('div', { class: 'row' },
        el('button', { type: 'button', class: 'btn', onclick: () => { for (const r of visible()) marked.add(r.itemId); draw(); } }, 'Marcar las que se ven'),
        el('button', { type: 'button', class: 'btn', onclick: () => { marked.clear(); draw(); } }, 'Desmarcar todas'),
        el('button', { type: 'button', class: 'btn', onclick: () => {
          if (!marked.size) { bulkNote.textContent = 'Marque primero las piezas que quiere sacar de la campaña.'; return; }
          const n = marked.size;
          rows = rows.filter((r) => !marked.has(r.itemId)); marked.clear(); draw();
          bulkNote.textContent = `Se sacaron ${n} pieza(s) de la campaña. Siguen en el catálogo. Pulse "Guardar piezas" para conservarlo.`;
        } }, 'Sacar las marcadas de la campaña')),
      el('div', { class: 'cols' },
        el('label', { class: 'col' }, el('span', { class: 'lang' }, 'Descuento (%) sobre el catálogo'), pct),
        el('div', { class: 'col' }, el('span', { class: 'lang' }, ' '), el('div', { class: 'row' },
          el('button', { type: 'button', class: 'btn primary', onclick: showPreview }, 'Ver vista previa'),
          el('button', { type: 'button', class: 'btn', onclick: () => { if (!marked.size) { bulkNote.textContent = 'Marque primero las piezas.'; return; } rows = clearPrices(rows, [...marked]); draw(); bulkNote.textContent = 'Se quitó el precio de campaña a las marcadas: usarán el del catálogo.'; } }, 'Quitar precio a las marcadas')))),
      bulkNote, preview);

    async function save() {
      const items = current();
      if (items.some((i) => Number.isNaN(i.priceUsd) || Number.isNaN(i.wasPriceUsd))) { err.textContent = 'Hay un precio que no es un número.'; return; }
      err.textContent = '';
      try {
        await api(`${path(c.id)}/items`, { method: 'PUT', body: { items, expectedUpdatedAt: c.updatedAt } });
        clearTimeout(auto.timer); auto.dead = true; clearPart(store, c.id, 'pieces');
        bar.markChanged();
        toast('Piezas guardadas.');
        showOne(c.id, { keepScroll: true });
      } catch (e) {
        if (e.code === 'conflict') { toast(e.message, { tone: 'error' }); return showOne(c.id); }
        err.textContent = e.data?.fields ? fieldErrors(e.data.fields) : e.message;
      }
    }
    auto.restorePieces = (saved) => { rows = saved.map((r) => ({ ...r })); marked.clear(); draw(); };
    draw();
    return el('section', { class: 'card' }, el('h3', {}, 'Piezas de la campaña'),
      el('p', { class: 'muted small' }, 'Cada pieza muestra su precio actual (el del catálogo). Escriba el porcentaje de descuento o el precio especial: uno calcula el otro. Con un precio especial menor, la página muestra al lado el precio actual tachado. Sin precio especial, la pieza usa el del catálogo.'),
      bulk, count, list, picker, results, err, el('div', { class: 'row' }, saveBtn));
  }

  const warningsCard = (w) => el('section', { class: 'card' }, el('h3', {}, 'Avisos'),
    w.length ? el('ul', { class: 'warns' }, w.map((x) => el('li', { class: 'warn-line' }, `⚠ ${x.message}`))) : el('p', { class: 'muted small' }, 'Sin avisos.'));
  const historyCard = (events) => el('section', { class: 'card' }, el('h3', {}, 'Historial'),
    el('ul', { class: 'history' }, events.length ? events.map((e) => el('li', {}, `${formatWhen(e.at)} · ${e.actor} · ${campaignEventText(e)}`)): [el('li', { class: 'muted' }, 'Sin cambios registrados.')]));

  await showList();
}
