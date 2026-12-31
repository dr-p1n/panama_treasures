// Coleccionables por aprobar: the approval queue for new coins, banknotes and medals, and the file import (Excel or CSV) that feeds it.
// The twin of Joyas por aprobar, kept apart: its own list, its own routes. One queue (no kind). A piece enters the third catalog in
// two steps: it is submitted here (or from "Nuevo coleccionable" by an editor), and an owner approves it. Until then it is not in
// Coleccionables and not in any export. Spanish throughout.
import { api, el, toast, uploadFile } from './dom.js';
import { draftThumb } from './piece-preview.js';
import { DRAFT_STATUS_LABEL, formatMoney, formatWhen } from './format.js';
import { CATEGORY_LABEL, collectibleApprovalFailure, collectibleDetail, collectibleRowProblem, draftTitle } from './collectible-format.js';
import { FIELD_LABEL, TEMPLATE_CSV, importPlan, readTable } from './collectible-import-parse.js';

const CHUNK = 300; // the server's per-request cap
const PHOTO_MAX = 6 * 1024 * 1024;
// replaceChildren(null) would write the text "null", so absent parts are dropped first.
const fill = (node, ...kids) => node.replaceChildren(...kids.flat().filter(Boolean));
const chunks = (list, n) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));

const COPY = {
  title: 'Altas de coleccionables', empty: 'No hay coleccionables esperando aprobación.',
  columns: 'Columnas obligatorias: Título, País (2 letras: PA, US…), Año, Metal, Peso (g) y Precio. Opcionales: Tipo (moneda, billete o medalla), Título (inglés), Denominación, Marca de ceca, N.º de catálogo, Pureza, Diámetro (mm), Quién la graduó, Grado, N.º de certificado, Código interno y Estado. Una fila es una pieza física: si tiene tres iguales, van tres filas. Hasta 5 MB.',
  headerHelp: 'Título, País, Año, Metal, Peso, Precio…',
};
const TYPE_CHOICES = [['coin', 'Monedas'], ['banknote', 'Billetes'], ['medal', 'Medallas']];

export async function renderCollectibleDrafts(root, me) {
  const isOwner = me.role === 'owner';
  const copy = COPY;
  const state = { pending: [], decided: [], selected: new Set() };
  const importBox = el('section', { class: 'card' });
  const queueBox = el('div', {});
  const historyBox = el('section', { class: 'card' });

  // ── the queue ──
  async function load() {
    const data = await api(`/admin/api/collectible-drafts`);
    state.pending = data.pending;
    state.decided = data.decided;
    state.selected = new Set([...state.selected].filter((id) => data.pending.some((d) => d.id === id)));
    drawQueue();
    drawHistory();
  }

  async function decide(verb, ids, reason = '') {
    try {
      const out = await api(`/admin/api/collectible-drafts/${verb}`, { method: 'POST', body: verb === 'reject' ? { ids, reason } : { ids } });
      const done = (verb === 'approve' ? out.approved : out.rejected).length;
      if (verb === 'approve' && done) toast(`${done} ${done === 1 ? 'pieza aprobada' : 'piezas aprobadas'} y ya están en Coleccionables. Todavía no hay publicación de coleccionables en el sitio.`);
      else if (verb === 'reject' && done) toast(`${done} ${done === 1 ? 'pieza rechazada' : 'piezas rechazadas'}.`);
      for (const f of out.failed) {
        const d = state.pending.find((x) => x.id === f.id);
        toast(`${d ? draftTitle(d) : `Pieza ${f.id}`}: ${collectibleApprovalFailure(f.code)}.`, { tone: 'warn' });
      }
    } catch (err) {
      toast(err.message, { tone: 'error' });
    }
    await load().catch(() => {});
  }

  async function sendPhoto(draft, file) {
    if (!/^image\/(jpeg|png)$/.test(file.type)) return toast('La foto debe ser JPG o PNG.', { tone: 'error' });
    if (file.size > PHOTO_MAX) return toast('La imagen pesa más de 6 MB. Reduzca su tamaño e intente de nuevo.', { tone: 'error' });
    try {
      await uploadFile(`/admin/api/collectible-drafts/${draft.id}/photo`, file);
      toast('Foto guardada. Se adjunta a la pieza cuando se apruebe.');
      await load();
    } catch (err) {
      toast(err.message, { tone: 'error' });
    }
  }

  async function withdraw(draft) {
    if (!globalThis.confirm(`¿Retirar ${draftTitle(draft)} de la lista por aprobar? No entra al catálogo.`)) return;
    try { await api(`/admin/api/collectible-drafts/${draft.id}`, { method: 'DELETE' }); toast('Pieza retirada.'); } catch (err) { toast(err.message, { tone: 'error' }); }
    await load().catch(() => {});
  }

  const canTouch = (d) => isOwner || d.submittedBy === me.email;

  function draftRow(d) {
    const photoInput = el('input', { type: 'file', accept: 'image/jpeg,image/png', 'aria-label': `Foto de ${draftTitle(d)}`, onchange: (e) => { const f = e.target.files?.[0]; if (f) sendPhoto(d, f); } });
    return el('li', { class: 'dr-row', 'data-id': String(d.id) },
      isOwner ? el('label', { class: 'dr-pick' }, el('input', {
        type: 'checkbox', class: 'dr-check', checked: state.selected.has(d.id), 'aria-label': `Elegir ${draftTitle(d)}`,
        onchange: (e) => { e.target.checked ? state.selected.add(d.id) : state.selected.delete(d.id); drawToolbar(); },
      })) : null,
      el('div', { class: 'dr-main' },
        el('p', { class: 'dr-title' }, draftTitle(d)),
        el('p', { class: 'muted small' }, [CATEGORY_LABEL[d.category] || d.category, formatMoney(d.priceUsd), collectibleDetail(d)].filter(Boolean).join(' · ')),
        draftThumb(d, { title: draftTitle(d), price: formatMoney(d.priceUsd), detail: [CATEGORY_LABEL[d.category] || d.category, collectibleDetail(d)].filter(Boolean).join(' · ') }),
        d.photo ? null : el('p', { class: 'hint' }, 'Sin foto todavía.'),
        canTouch(d) ? el('div', { class: 'dr-actions' },
          el('label', { class: 'dr-photo' }, el('span', { class: 'btn sm' }, d.photo ? 'Cambiar foto' : 'Agregar foto'), photoInput),
          el('button', { type: 'button', class: 'btn sm', onclick: () => withdraw(d) }, 'Retirar')) : null));
  }

  const toolbar = el('div', { class: 'banner dr-toolbar' });
  const reason = el('input', { type: 'text', maxlength: '200', placeholder: 'Motivo del rechazo (opcional)', 'aria-label': 'Motivo del rechazo' });
  function drawToolbar() {
    if (!isOwner || !state.pending.length) return toolbar.replaceChildren();
    const n = state.selected.size;
    const all = state.selected.size === state.pending.length;
    toolbar.replaceChildren(
      el('button', { type: 'button', class: 'btn sm', onclick: () => { state.selected = new Set(all ? [] : state.pending.map((d) => d.id)); drawQueue(); } }, all ? 'Quitar la selección' : 'Elegir todas'),
      el('span', { class: 'muted small' }, `${n} elegidas de ${state.pending.length}`),
      reason,
      el('button', { type: 'button', class: 'btn danger', disabled: n === 0, onclick: () => decide('reject', [...state.selected], reason.value) }, 'Rechazar'),
      el('button', { type: 'button', class: 'btn primary', disabled: n === 0, onclick: () => decide('approve', [...state.selected]) }, `Aprobar${n ? ` (${n})` : ''}`));
  }

  function drawQueue() {
    const groups = new Map();
    for (const d of state.pending) {
      const key = d.batch || `manual-${d.id}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(d);
    }
    const blocks = [...groups.values()].map((rows) => {
      const first = rows[0];
      const title = first.source === 'import' ? `${first.batchLabel || 'Archivo importado'} · ${rows.length} ${rows.length === 1 ? 'pieza' : 'piezas'}` : 'Pieza nueva';
      return el('section', { class: 'card dr-batch' },
        el('h3', {}, title),
        el('p', { class: 'muted small' }, `${first.submittedBy} · ${formatWhen(first.submittedAt)}`),
        el('ul', { class: 'dr-list' }, rows.map(draftRow)));
    });
    drawToolbar();
    fill(queueBox,
      el('h2', { class: 'dr-h' }, `Por aprobar (${state.pending.length})`),
      ...(blocks.length ? blocks : [el('section', { class: 'card' }, el('p', { class: 'muted' }, copy.empty))]),
      state.pending.length ? toolbar : null);
  }

  function drawHistory() {
    historyBox.hidden = !state.decided.length; // no empty card when nothing was decided yet
    if (!state.decided.length) return historyBox.replaceChildren();
    historyBox.replaceChildren(
      el('h3', {}, 'Decididas recientemente'),
      el('ul', { class: 'sum-list' }, state.decided.map((d) => el('li', {},
        el('span', {}, draftTitle(d)),
        el('span', { class: 'muted small' }, `${DRAFT_STATUS_LABEL[d.status]} · ${d.decidedBy || '—'} · ${d.decidedAt ? formatWhen(d.decidedAt) : ''}${d.itemId ? ` · ${d.itemId.toUpperCase()}` : ''}${d.rejectReason ? ` · «${d.rejectReason}»` : ''}`),
        el('span', { class: d.status === 'approved' ? 'badge ok' : 'badge' }, DRAFT_STATUS_LABEL[d.status])))));
  }

  // ── the file import ──
  const fileInput = el('input', { type: 'file', accept: '.xlsx,.csv,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'aria-label': 'Elegir un archivo de Excel o CSV' });
  const preview = el('div', { class: 'dr-preview', 'aria-live': 'polite' });
  let current = null; // { fileName, rows: [{ line, piece }] }
  let lastFile = null;
  // The Tipo of rows whose sheet has no Tipo column (or an empty cell). Changing it re-reads the same file.
  const typeSelect = el('select', { id: 'cd-type', 'aria-label': 'Tipo de las filas sin columna Tipo', onchange: () => { if (lastFile) onFile(lastFile); } }, TYPE_CHOICES.map(([v, l]) => el('option', { value: v }, l)));

  function download(name, text, type) {
    const a = el('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name });
    document.body.append(a);
    a.click();
    a.remove();
  }

  /** Send rows in parts of CHUNK. `index` in each answer is the position inside its part; this maps it back to the file's own row number. */
  async function send(rows, { dry, autoApprove, fileName }) {
    const out = { ok: [], skipped: [], created: [], approved: [], failed: [] };
    for (const part of chunks(rows, CHUNK)) {
      const res = await api(`/admin/api/collectible-drafts${dry ? '?dry=1' : ''}`, { method: 'POST', body: { source: 'import', batchLabel: fileName, rows: part.map((r) => r.piece), ...(autoApprove ? { autoApprove: true } : {}) } });
      const line = (i) => part[i - 1].line;
      for (const r of res.ok || []) out.ok.push({ ...r, line: line(r.index) });
      for (const r of res.skipped) out.skipped.push({ ...r, line: line(r.index) });
      for (const r of res.created || []) out.created.push(r);
      out.approved.push(...(res.approved || []));
      out.failed.push(...(res.failed || []));
    }
    return out;
  }

  async function onFile(file) {
    current = null;
    lastFile = file;
    preview.replaceChildren(el('p', { class: 'muted' }, 'Leyendo el archivo…'));
    try {
      const plan = importPlan(await readTable(file), typeSelect.value);
      if (plan.headerRow < 0) return preview.replaceChildren(el('p', { class: 'notice error' }, `No se encontró la fila de títulos. La primera fila debe llamarse ${copy.headerHelp} Descargue la plantilla para ver el formato.`));
      if (plan.missing.length) return preview.replaceChildren(el('p', { class: 'notice error' }, `Falta la columna ${plan.missing.map((f) => FIELD_LABEL[f]).join(', ')}. Descargue la plantilla para ver el formato.`));
      if (!plan.rows.length) return preview.replaceChildren(el('p', { class: 'notice error' }, 'El archivo no trae ninguna pieza debajo de los títulos.'));
      current = { fileName: file.name, rows: plan.rows };
      const check = await send(plan.rows, { dry: true, fileName: file.name });
      drawPreview(plan, check);
    } catch (err) {
      preview.replaceChildren(el('p', { class: 'notice error' }, err.message));
    }
  }

  function drawPreview(plan, check) {
    const ok = check.ok.length;
    const autoApprove = isOwner ? el('input', { type: 'checkbox' }) : null;
    const go = el('button', { type: 'button', class: 'btn primary', disabled: ok === 0, onclick: async () => {
      go.disabled = true;
      go.textContent = 'Enviando…';
      try {
        const res = await send(current.rows, { dry: false, autoApprove: Boolean(autoApprove?.checked), fileName: current.fileName });
        const n = res.created.length;
        toast(res.approved.length
          ? `${res.approved.length} ${res.approved.length === 1 ? 'pieza aprobada' : 'piezas aprobadas'} y ya están en Coleccionables.`
          : `${n} ${n === 1 ? 'pieza enviada' : 'piezas enviadas'} a aprobación${res.skipped.length ? `; ${res.skipped.length} no se pudieron enviar` : ''}.`, { tone: res.skipped.length ? 'warn' : 'ok' });
        for (const f of res.failed) toast(`Pieza ${f.id}: ${collectibleApprovalFailure(f.code)}.`, { tone: 'warn' });
        current = null;
        fileInput.value = '';
        lastFile = null;
        preview.replaceChildren(res.skipped.length ? skippedList(res.skipped, 'Estas filas no se enviaron:') : el('p', { class: 'muted' }, 'Listo.'));
        await load();
      } catch (err) {
        toast(err.message, { tone: 'error' });
        go.disabled = false;
        go.textContent = 'Reintentar';
      }
    } }, ok ? `Enviar ${ok} ${ok === 1 ? 'pieza' : 'piezas'} a aprobación` : 'No hay piezas que enviar');
    fill(preview,
      el('p', {}, el('strong', {}, `${plan.rows.length} filas leídas: ${ok} listas`), check.skipped.length ? `, ${check.skipped.length} con problemas.` : '.'),
      plan.ignored.length ? el('p', { class: 'hint' }, `Columnas que no se usan: ${plan.ignored.join(', ')}.`) : null,
      check.skipped.length ? skippedList(check.skipped, 'Estas filas se dejarán fuera:') : null,
      autoApprove ? el('label', { class: 'check' }, autoApprove, el('span', {}, 'Aprobar al importar (pasan directo a Coleccionables)')) : null,
      el('div', { class: 'row' }, go));
  }

  function skippedList(rows, title) {
    return el('div', { class: 'dr-skipped' }, el('h4', {}, title),
      el('ul', { class: 'sum-list' }, rows.slice(0, 50).map((r) => el('li', {}, el('span', {}, `Fila ${r.line}`), el('span', { class: 'muted small' }, collectibleRowProblem(r))))),
      rows.length > 50 ? el('p', { class: 'hint' }, `… y ${rows.length - 50} más.`) : null);
  }

  fileInput.addEventListener('change', () => { const f = fileInput.files?.[0]; if (f) onFile(f); else { current = null; lastFile = null; preview.replaceChildren(); } });
  importBox.replaceChildren(
    el('h2', {}, 'Importar archivo'),
    el('p', { class: 'muted' }, isOwner
      ? 'Suba una hoja de Excel (.xlsx) o un CSV con una pieza por fila. Primero se revisa; luego las piezas esperan aquí hasta que usted las apruebe.'
      : 'Suba una hoja de Excel (.xlsx) o un CSV con una pieza por fila. Primero se revisa; luego las piezas esperan aquí hasta que un propietario las apruebe.'),
    el('p', { class: 'hint' }, copy.columns),
    el('div', { class: 'row' }, el('label', { class: 'check', for: 'cd-type' }, el('span', {}, 'Tipo de las filas sin columna Tipo'), typeSelect)),
    el('div', { class: 'row' }, fileInput,
      el('button', { type: 'button', class: 'btn', onclick: () => download('plantilla-coleccionables.csv', TEMPLATE_CSV, 'text/csv;charset=utf-8') }, 'Descargar plantilla (CSV)')),
    preview);

  root.replaceChildren(
    el('section', { class: 'card' },
      el('h2', {}, copy.title),
      el('p', { class: 'muted' }, 'Las monedas, billetes y medallas nuevas (una por una desde Coleccionables, o por archivo) esperan aquí. Solo un propietario las aprueba. Mientras esperan, no están en el catálogo ni en el sitio.')),
    importBox, queueBox, historyBox);
  try {
    await load();
  } catch (err) {
    root.replaceChildren(el('p', { class: 'notice error' }, err.message));
  }
}
