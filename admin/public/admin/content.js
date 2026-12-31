// Contenido: the site's copy, Spanish and English side by side. Saving never blocks on a warning.
import { api, el, toast } from './dom.js';
import { contentEventLine, contentFieldLabel, contentPairs, fieldErrors, structureLine } from './format.js';
import { lintPair } from './lint.js';
import { createPublishBar } from './publish-bar.js';
import { confirmLeave, setDirty, trackForm } from './guard.js';
import { subClosed, subOpened } from './back.js';

const refPath = (r) => `/admin/api/content/${encodeURIComponent(r.file)}/${encodeURIComponent(r.name)}/${encodeURIComponent(r.key)}`;

export async function renderContent(root) {
  subClosed(); // the list, also when drawn again after "← Volver a la lista"
  const bar = createPublishBar({ slim: true });
  const list = el('div', { class: 'collections' });
  root.replaceChildren(bar.node, list);

  async function load() {
    try {
      const data = await api('/admin/api/content');
      bar.set(data.publish);
      list.replaceChildren(...data.collections.map(collection));
    } catch (err) {
      list.replaceChildren(el('p', { class: 'notice error' }, err.message));
    }
  }

  function collection(c) {
    const warn = c.records.reduce((n, r) => n + (r.warnings ? 1 : 0), 0);
    return el('details', { class: 'collection', open: c.records.length > 0 && c.records.length <= 6 },
      el('summary', {}, el('span', {}, c.label), el('span', { class: 'muted small' }, ` · ${c.records.length}`), warn ? el('span', { class: 'badge warn' }, `${warn} con avisos`) : null),
      c.records.length
        ? el('ul', { class: 'records' }, c.records.map((r) => el('li', {},
          el('button', { type: 'button', class: 'record', onclick: () => edit({ file: c.file, name: c.name, key: r.key }, c) },
            el('span', { class: 'record-label' }, r.label), r.warnings ? el('span', { class: 'badge warn' }, `⚠ ${r.warnings}`) : null))))
        : el('p', { class: 'muted small' }, 'Sin registros todavía.'));
  }

  async function edit(ref, c) {
    subOpened(() => renderContent(root));
    root.replaceChildren(el('p', { class: 'muted' }, 'Cargando…'));
    try {
      const { record, events } = await api(refPath(ref));
      drawEditor(record, events, c);
    } catch (err) {
      root.replaceChildren(el('p', { class: 'notice error' }, err.message), back());
    }
  }

  const leave = () => { if (confirmLeave()) renderContent(root); };
  const back = () => el('button', { type: 'button', class: 'link', onclick: leave }, '← Volver a la lista');

  function drawEditor(record, events, c) {
    setDirty(false);
    const pairs = contentPairs(record.data);
    const inputs = {}; // field name -> () => current value
    const blocks = pairs.map((p) => pairBlock(p, inputs));
    const errors = el('p', { class: 'field-error', role: 'alert' });
    const structure = structureLine(record.data);

    const form = el('form', { class: 'editor', novalidate: true, onsubmit: async (ev) => {
      ev.preventDefault();
      const data = {};
      for (const [field, read] of Object.entries(inputs)) {
        const value = read();
        if (JSON.stringify(value) !== JSON.stringify(record.data[field])) data[field] = value;
      }
      if (!Object.keys(data).length) { errors.textContent = 'No hay cambios que guardar.'; return; }
      errors.textContent = '';
      try {
        const out = await api(refPath(record), { method: 'PATCH', body: { data, expectedUpdatedAt: record.updatedAt } });
        bar.markChanged();
        toast(out.record.warnings.length ? `Guardado, con ${out.record.warnings.length} aviso(s).` : 'Guardado.', { tone: out.record.warnings.length ? 'warn' : 'ok' });
        const fresh = await api(refPath(record));
        const y = window.scrollY; // the screen is drawn again after a save: keep the person where they were
        drawEditor(fresh.record, fresh.events, c);
        window.scrollTo(0, y);
      } catch (err) {
        if (err.code === 'conflict' && err.data?.record) {
          toast(err.message, { tone: 'error' });
          const fresh = await api(refPath(record));
          return drawEditor(fresh.record, fresh.events, c);
        }
        errors.textContent = err.data?.fields ? fieldErrors(err.data.fields) : err.message;
      }
    } },
      el('h2', {}, c.label),
      structure ? el('p', { class: 'muted small' }, structure) : null,
      blocks,
      errors,
      el('div', { class: 'row' },
        el('button', { type: 'submit', class: 'btn primary' }, 'Guardar'),
        el('button', { type: 'button', class: 'btn', onclick: leave }, 'Cancelar')),
      el('h4', {}, 'Historial'),
      el('ul', { class: 'history' }, events.length ? events.map((e) => el('li', {}, contentEventLine(e))) : [el('li', { class: 'muted' }, 'Sin cambios registrados.')]));

    trackForm(form);
    root.replaceChildren(bar.node, back(), form);
  }

  /** One ES|EN pair: a single text, or paragraphs in rows. Warnings update as the person types. */
  function pairBlock(p, inputs) {
    const label = contentFieldLabel(p.base);
    const warnBox = el('ul', { class: 'warns', 'aria-live': 'polite' });
    const esField = `${p.base}Es`;
    const enField = `${p.base}En`;

    if (!p.paragraphs) {
      const es = textarea(p.es);
      const en = textarea(p.en);
      inputs[esField] = () => es.value;
      inputs[enField] = () => en.value;
      const check = () => warn(warnBox, lintPair(es.value, en.value));
      es.addEventListener('input', check);
      en.addEventListener('input', check);
      check();
      return el('fieldset', { class: 'pair' }, el('legend', {}, label),
        el('div', { class: 'cols' }, col('Español', es), col('English', en)), warnBox);
    }

    // Paragraph arrays: one row per paragraph, both languages aligned by position.
    const rows = el('div', { class: 'paras' });
    const count = Math.max(p.es?.length || 0, p.en?.length || 0);
    const make = (i, es = '', en = '') => {
      const a = textarea(es); const b = textarea(en);
      const row = el('div', { class: 'para' }, el('span', { class: 'para-n muted small' }, `Párrafo ${i}`),
        el('div', { class: 'cols' }, col('Español', a), col('English', b)),
        el('button', { type: 'button', class: 'link small', onclick: () => { if (confirm('¿Quitar este párrafo en ambos idiomas?')) { row.remove(); renumber(); check(); } } }, 'Quitar párrafo'));
      row._a = a; row._b = b;
      a.addEventListener('input', check); b.addEventListener('input', check);
      return row;
    };
    const renumber = () => [...rows.children].forEach((r, i) => { r.querySelector('.para-n').textContent = `Párrafo ${i + 1}`; });
    for (let i = 0; i < count; i++) rows.append(make(i + 1, p.es?.[i] ?? '', p.en?.[i] ?? ''));
    const read = (k) => () => [...rows.children].map((r) => r[k].value);
    inputs[esField] = read('_a');
    inputs[enField] = read('_b');
    function check() {
      const es = read('_a')(); const en = read('_b')();
      const w = lintPair(es.join('\n\n'), en.join('\n\n'));
      const blankHalf = es.some((t, i) => !t.trim() !== !(en[i] || '').trim());
      if (blankHalf) w.push({ code: 'missing_half', message: 'Hay un párrafo con una sola versión. Ambos idiomas cambian juntos.' });
      warn(warnBox, w);
    }
    check();
    return el('fieldset', { class: 'pair' }, el('legend', {}, label), rows,
      el('button', { type: 'button', class: 'btn', onclick: () => { rows.append(make(rows.children.length + 1)); } }, 'Añadir párrafo'),
      warnBox);
  }

  function textarea(value) {
    const t = el('textarea', { rows: String(Math.min(12, Math.max(2, Math.ceil(String(value || '').length / 45)))), maxlength: '8000' });
    t.value = value ?? '';
    return t;
  }
  const col = (lang, input) => el('label', { class: 'col' }, el('span', { class: 'lang' }, lang), input);
  const warn = (box, list) => box.replaceChildren(...list.map((w) => el('li', { class: 'warn-line' }, `⚠ ${w.message}`)));

  await load();
}
