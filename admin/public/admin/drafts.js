// Por aprobar: the approval queue for new catalog pieces, and the file import (Excel or CSV) that feeds it.
// A piece enters the catalog in two steps: it is submitted here (or from "Nueva pieza" by an editor), and an owner approves it.
// Until then it is not in Inventario, not on the site and not in any export. Spanish throughout.
import { api, el, toast, uploadFile } from './dom.js';
import { withWhiteBackground } from './white-bg.js';
import { createPublishBar } from './publish-bar.js';
import { draftThumb } from './piece-preview.js';
import { DRAFT_STATUS_LABEL, MOVEMENT_LABEL, approvalFailure, formatMoney, formatWhen, itemTitle, reasonLabel, rowProblem } from './format.js';
import { FIELD_LABEL, TEMPLATE_CSV, importPlan, readTable } from './import-parse.js';

const CHUNK = 300; // the server's per-request cap
const PHOTO_MAX = 6 * 1024 * 1024;
// replaceChildren(null) would write the text "null", so absent parts are dropped first.
const fill = (node, ...kids) => node.replaceChildren(...kids.flat().filter(Boolean));
const chunks = (list, n) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));

export async function renderDrafts(root, me) {
  const isOwner = me.role === 'owner';
  const bar = createPublishBar({ slim: true });
  const state = { pending: [], decided: [], selected: new Set() };
  const importBox = el('section', { class: 'card' });
  const queueBox = el('div', {});
  const historyBox = el('section', { class: 'card' });

  // ── the queue ──
  const warnText = (w) => reasonLabel(String(w).split(':')[1]);

  async function load() {
    const data = await api('/admin/api/drafts');
    state.pending = data.pending;
    state.decided = data.decided;
    state.selected = new Set([...state.selected].filter((id) => data.pending.some((d) => d.id === id)));
    drawQueue();
    drawHistory();
  }

  async function decide(kind, ids, reason = '') {
    try {
      const out = await api(`/admin/api/drafts/${kind}`, { method: 'POST', body: kind === 'reject' ? { ids, reason } : { ids } });
      const done = (kind === 'approve' ? out.approved : out.rejected).length;
      if (kind === 'approve' && done) {
        bar.markChanged();
        toast(`${done} ${done === 1 ? 'pieza aprobada' : 'piezas aprobadas'} y ya están en Inventario. Pulse Publicar para que salgan en el sitio.`);
      } else if (kind === 'reject' && done) toast(`${done} ${done === 1 ? 'pieza rechazada' : 'piezas rechazadas'}.`);
      for (const f of out.failed) {
        const d = state.pending.find((x) => x.id === f.id);
        toast(`${d ? itemTitle(d) : `Pieza ${f.id}`}: ${approvalFailure(f.code)}.`, { tone: 'warn' });
      }
    } catch (err) {
      toast(err.message, { tone: 'error' });
    }
    await load().catch(() => {});
  }

  async function sendPhoto(draft, file, side = 'front') {
    if (!/^image\/(jpeg|png)$/.test(file.type)) return toast('La foto de un reloj debe ser JPG o PNG.', { tone: 'error' });
    if (file.size > PHOTO_MAX) return toast('La imagen pesa más de 6 MB. Reduzca su tamaño e intente de nuevo.', { tone: 'error' });
    try {
      const chosen = await withWhiteBackground(file);
      if (!chosen) return;
      await uploadFile(`/admin/api/drafts/${draft.id}/photo${side === 'front' ? '' : `?side=${side}`}`, chosen);
      toast(`Foto ${{ front: 'de frente', back: 'de atrás', side: 'lateral', detail: 'de detalle' }[side]} guardada. Se adjunta a la pieza cuando se apruebe.`);
      await load();
    } catch (err) {
      toast(err.message, { tone: 'error' });
    }
  }

  async function withdraw(draft) {
    if (!globalThis.confirm(`¿Retirar ${itemTitle(draft)} de la lista por aprobar? No entra al catálogo.`)) return;
    try { await api(`/admin/api/drafts/${draft.id}`, { method: 'DELETE' }); toast('Pieza retirada.'); } catch (err) { toast(err.message, { tone: 'error' }); }
    await load().catch(() => {});
  }

  const canTouch = (d) => isOwner || d.submittedBy === me.email;

  function draftRow(d) {
    const spec = [d.movement && MOVEMENT_LABEL[d.movement], d.caseSizeMm ? `${d.caseSizeMm} mm` : null, d.material || null, d.hasBox ? 'caja' : null, d.hasPapers ? 'papeles' : null].filter(Boolean).join(' · ');
    const photoInput = el('input', { type: 'file', accept: 'image/jpeg,image/png', 'aria-label': `Foto de frente de ${itemTitle(d)}`, onchange: (e) => { const f = e.target.files?.[0]; if (f) sendPhoto(d, f, 'front'); } });
    const more = [['back', 'de atrás', d.photoBack], ['side', 'lateral (opcional)', d.photoSide], ['detail', 'de detalle (opcional)', d.photoDetail]].map(([side, name, have]) => {
      const input = el('input', { type: 'file', accept: 'image/jpeg,image/png', 'aria-label': `Foto ${name} de ${itemTitle(d)}`, onchange: (e) => { const f = e.target.files?.[0]; if (f) sendPhoto(d, f, side); } });
      return el('label', { class: 'dr-photo' }, el('span', { class: 'btn sm' }, `${have ? 'Cambiar' : 'Agregar'} foto ${name}`), input);
    });
    return el('li', { class: 'dr-row', 'data-id': String(d.id) },
      isOwner ? el('label', { class: 'dr-pick' }, el('input', {
        type: 'checkbox', class: 'dr-check', checked: state.selected.has(d.id), 'aria-label': `Elegir ${itemTitle(d)}`,
        onchange: (e) => { e.target.checked ? state.selected.add(d.id) : state.selected.delete(d.id); drawToolbar(); },
      })) : null,
      el('div', { class: 'dr-main' },
        el('p', { class: 'dr-title' }, itemTitle(d)),
        el('p', { class: 'muted small' }, [formatMoney(d.priceUsd), spec].filter(Boolean).join(' · ')),
        d.warnings.length ? el('p', { class: 'badge off' }, `No saldría en el sitio: ${d.warnings.map(warnText).join(', ')}`) : null,
        draftThumb(d, { title: itemTitle(d), price: formatMoney(d.priceUsd), detail: spec }),
        d.photo ? null : el('p', { class: 'hint' }, 'Sin foto de frente todavía: sin foto no sale en el sitio.'),
        canTouch(d) ? el('div', { class: 'dr-actions' },
          el('label', { class: 'dr-photo' }, el('span', { class: 'btn sm' }, d.photo ? 'Cambiar foto de frente' : 'Agregar foto de frente'), photoInput),
          ...more,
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
      ...(blocks.length ? blocks : [el('section', { class: 'card' }, el('p', { class: 'muted' }, 'No hay piezas esperando aprobación.'))]),
      state.pending.length ? toolbar : null);
  }

  function drawHistory() {
    if (!state.decided.length) return historyBox.replaceChildren();
    historyBox.replaceChildren(
      el('h3', {}, 'Decididas recientemente'),
      el('ul', { class: 'sum-list' }, state.decided.map((d) => el('li', {},
        el('span', {}, itemTitle(d)),
        el('span', { class: 'muted small' }, `${DRAFT_STATUS_LABEL[d.status]} · ${d.decidedBy || '—'} · ${d.decidedAt ? formatWhen(d.decidedAt) : ''}${d.itemId ? ` · ${d.itemId.toUpperCase()}` : ''}${d.rejectReason ? ` · «${d.rejectReason}»` : ''}`),
        el('span', { class: d.status === 'approved' ? 'badge ok' : 'badge' }, DRAFT_STATUS_LABEL[d.status])))));
  }

  // ── the file import ──
  const fileInput = el('input', { type: 'file', accept: '.xlsx,.csv,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'aria-label': 'Elegir un archivo de Excel o CSV' });
  const preview = el('div', { class: 'dr-preview', 'aria-live': 'polite' });
  let current = null; // { fileName, rows: [{ line, piece }] }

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
      const res = await api(`/admin/api/drafts${dry ? '?dry=1' : ''}`, { method: 'POST', body: { source: 'import', batchLabel: fileName, rows: part.map((r) => r.piece), ...(autoApprove ? { autoApprove: true } : {}) } });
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
    preview.replaceChildren(el('p', { class: 'muted' }, 'Leyendo el archivo…'));
    try {
      const plan = importPlan(await readTable(file));
      if (plan.headerRow < 0) return preview.replaceChildren(el('p', { class: 'notice error' }, 'No se encontró la fila de títulos. La primera fila debe llamarse Marca, Modelo, Referencia, Precio… Descargue la plantilla para ver el formato.'));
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
        if (res.approved.length) bar.markChanged();
        toast(res.approved.length
          ? `${res.approved.length} piezas aprobadas y ya están en Inventario. Pulse Publicar para que salgan en el sitio.`
          : `${n} ${n === 1 ? 'pieza enviada' : 'piezas enviadas'} a aprobación${res.skipped.length ? `; ${res.skipped.length} no se pudieron enviar` : ''}.`, { tone: res.skipped.length ? 'warn' : 'ok' });
        for (const f of res.failed) toast(`Pieza ${f.id}: ${approvalFailure(f.code)}.`, { tone: 'warn' });
        current = null;
        fileInput.value = '';
        preview.replaceChildren(res.skipped.length ? skippedList(res.skipped, 'Estas filas no se enviaron:') : el('p', { class: 'muted' }, 'Listo.'));
        await load();
      } catch (err) {
        toast(err.message, { tone: 'error' });
        go.disabled = false;
        go.textContent = 'Reintentar';
      }
    } }, ok ? `Enviar ${ok} ${ok === 1 ? 'pieza' : 'piezas'} a aprobación` : 'No hay piezas que enviar');
    const warned = check.ok.filter((r) => r.warnings.length);
    fill(preview,
      el('p', {}, el('strong', {}, `${plan.rows.length} filas leídas: ${ok} listas`), check.skipped.length ? `, ${check.skipped.length} con problemas.` : '.'),
      plan.ignored.length ? el('p', { class: 'hint' }, `Columnas que no se usan: ${plan.ignored.join(', ')}.`) : null,
      warned.length ? el('p', { class: 'hint' }, `${warned.length} ${warned.length === 1 ? 'pieza no saldría' : 'piezas no saldrían'} en el sitio (precio menor a $50 o marca desactivada); el propietario lo verá al aprobar.`) : null,
      check.skipped.length ? skippedList(check.skipped, 'Estas filas se dejarán fuera:') : null,
      autoApprove ? el('label', { class: 'check' }, autoApprove, el('span', {}, 'Aprobar al importar (pasan directo a Inventario)')) : null,
      el('div', { class: 'row' }, go));
  }

  function skippedList(rows, title) {
    return el('div', { class: 'dr-skipped' }, el('h4', {}, title),
      el('ul', { class: 'sum-list' }, rows.slice(0, 50).map((r) => el('li', {}, el('span', {}, `Fila ${r.line}`), el('span', { class: 'muted small' }, rowProblem(r))))),
      rows.length > 50 ? el('p', { class: 'hint' }, `… y ${rows.length - 50} más.`) : null);
  }

  fileInput.addEventListener('change', () => { const f = fileInput.files?.[0]; if (f) onFile(f); else { current = null; preview.replaceChildren(); } });
  importBox.replaceChildren(
    el('h2', {}, 'Importar archivo'),
    el('p', { class: 'muted' }, isOwner
      ? 'Suba una hoja de Excel (.xlsx) o un CSV con una pieza por fila. Primero se revisa; luego las piezas esperan aquí hasta que usted las apruebe.'
      : 'Suba una hoja de Excel (.xlsx) o un CSV con una pieza por fila. Primero se revisa; luego las piezas esperan aquí hasta que un propietario las apruebe.'),
    el('p', { class: 'hint' }, 'Columnas: Marca, Modelo, Referencia, Precio (obligatorias: marca, modelo y precio), y opcionales Movimiento, Tamaño (mm), Metal, Caja, Papeles, Estado. Hasta 5 MB.'),
    el('div', { class: 'row' }, fileInput,
      el('button', { type: 'button', class: 'btn', onclick: () => download('plantilla-catalogo.csv', TEMPLATE_CSV, 'text/csv;charset=utf-8') }, 'Descargar plantilla (CSV)')),
    preview);

  root.replaceChildren(
    el('section', { class: 'card' },
      el('h2', {}, 'Altas de catálogo'),
      el('p', { class: 'muted' }, 'Las piezas nuevas (una por una desde Inventario, o por archivo) esperan aquí. Solo un propietario las aprueba. Mientras esperan, no están en el catálogo ni en el sitio.')),
    bar.node, importBox, queueBox, historyBox);
  try {
    const [pub] = await Promise.all([api('/admin/api/publish').catch(() => null), load()]);
    if (pub) bar.set(pub);
  } catch (err) {
    root.replaceChildren(el('p', { class: 'notice error' }, err.message));
  }
}
