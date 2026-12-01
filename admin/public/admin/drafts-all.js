// Por aprobar > Todas: everything that waits for approval, watches, jewelry and gems, in one list with one Aprobar bar.
// Nothing new is stored: it reads the two queues that already exist (/admin/api/drafts and /admin/api/jewelry-drafts) and sends the
// decision to each one with its own ids. Importing a file stays in Relojes / Joyas / Gemas, where the template for each kind is.
// Texts are Spanish DRAFTS until approved.
import { api, el, toast, uploadFile } from './dom.js';
import { createPublishBar } from './publish-bar.js';
import { DRAFT_STATUS_LABEL, MOVEMENT_LABEL, approvalFailure, formatMoney, formatWhen, itemTitle, reasonLabel } from './format.js';
import { CATEGORY_LABEL, draftTitle, jewelApprovalFailure, jewelDetail } from './jewelry-format.js';
import { approvedMessage, groupBatches, kindLabel, mergeDecided, mergePending, splitSelection } from './drafts-all-format.js';

const PHOTO_MAX = 6 * 1024 * 1024;
const BASE = { watch: '/admin/api/drafts', jewel: '/admin/api/jewelry-drafts' };
const fill = (node, ...kids) => node.replaceChildren(...kids.flat().filter(Boolean)); // replaceChildren(null) would write the text "null"
const title = (d) => (d.type === 'watch' ? itemTitle(d) : draftTitle(d));
const failureText = (d, code) => (d?.type === 'jewel' ? jewelApprovalFailure(code) : approvalFailure(code));

export async function renderDraftsAll(root, me) {
  const isOwner = me.role === 'owner';
  const has = { watch: me.tabs.includes('drafts'), jewel: me.tabs.includes('jewelry-drafts') };
  const bar = createPublishBar();
  const state = { pending: [], decided: [], selected: new Set() };
  const queueBox = el('div', {});
  const historyBox = el('section', { class: 'card' });
  const toolbar = el('div', { class: 'banner dr-toolbar' });
  const reason = el('input', { type: 'text', maxlength: '200', placeholder: 'Motivo del rechazo (opcional)', 'aria-label': 'Motivo del rechazo' });

  async function load() {
    const [w, j] = await Promise.all([has.watch ? api(BASE.watch) : { pending: [], decided: [] }, has.jewel ? api(BASE.jewel) : { pending: [], decided: [] }]);
    state.pending = mergePending(w.pending, j.pending);
    state.decided = mergeDecided(w.decided, j.decided);
    state.selected = new Set([...state.selected].filter((k) => state.pending.some((d) => d.key === k)));
    drawQueue();
    drawHistory();
  }

  /** One decision, up to two requests: the watches go to their queue and the jewelry and gems to theirs. A failure in one never hides the other. */
  async function decide(kind, ids = splitSelection(state.selected, state.pending)) {
    const done = { watch: 0, jewel: 0 };
    const failed = [];
    for (const type of ['watch', 'jewel']) {
      if (!ids[type].length) continue;
      try {
        const out = await api(`${BASE[type]}/${kind}`, { method: 'POST', body: kind === 'reject' ? { ids: ids[type], reason: reason.value } : { ids: ids[type] } });
        done[type] = (kind === 'approve' ? out.approved : out.rejected).length;
        failed.push(...out.failed.map((f) => ({ ...f, type })));
      } catch (err) {
        toast(`${type === 'watch' ? 'Relojes' : 'Joyas y gemas'}: ${err.message}`, { tone: 'error' });
      }
    }
    const n = done.watch + done.jewel;
    if (kind === 'approve' && n) {
      if (done.watch) bar.markChanged();
      toast(approvedMessage(done));
    } else if (kind === 'reject' && n) toast(`${n} ${n === 1 ? 'pieza rechazada' : 'piezas rechazadas'}.`);
    for (const f of failed) {
      const d = state.pending.find((x) => x.type === f.type && x.id === f.id);
      toast(`${d ? title(d) : `Pieza ${f.id}`}: ${failureText(d ?? { type: f.type }, f.code)}.`, { tone: 'warn' });
    }
    await load().catch(() => {});
  }

  async function sendPhoto(d, file) {
    if (!/^image\/(jpeg|png)$/.test(file.type)) return toast('La foto debe ser JPG o PNG.', { tone: 'error' });
    if (file.size > PHOTO_MAX) return toast('La imagen pesa más de 6 MB. Reduzca su tamaño e intente de nuevo.', { tone: 'error' });
    try {
      await uploadFile(`${BASE[d.type]}/${d.id}/photo`, file);
      toast('Foto guardada. Se adjunta a la pieza cuando se apruebe.');
      await load();
    } catch (err) { toast(err.message, { tone: 'error' }); }
  }

  async function withdraw(d) {
    if (!globalThis.confirm(`¿Retirar ${title(d)} de la lista por aprobar? No entra al catálogo.`)) return;
    try { await api(`${BASE[d.type]}/${d.id}`, { method: 'DELETE' }); toast('Pieza retirada.'); } catch (err) { toast(err.message, { tone: 'error' }); }
    await load().catch(() => {});
  }

  const canTouch = (d) => isOwner || d.submittedBy === me.email;

  function row(d) {
    const detail = d.type === 'watch'
      ? [d.movement && MOVEMENT_LABEL[d.movement], d.caseSizeMm ? `${d.caseSizeMm} mm` : null, d.hasBox ? 'caja' : null, d.hasPapers ? 'papeles' : null].filter(Boolean).join(' · ')
      : jewelDetail(d);
    const photoInput = el('input', { type: 'file', accept: 'image/jpeg,image/png', 'aria-label': `Foto de ${title(d)}`, onchange: (e) => { const f = e.target.files?.[0]; if (f) sendPhoto(d, f); } });
    return el('li', { class: 'dr-row', 'data-key': d.key },
      isOwner ? el('label', { class: 'dr-pick' }, el('input', {
        type: 'checkbox', class: 'dr-check', checked: state.selected.has(d.key), 'aria-label': `Elegir ${title(d)}`,
        onchange: (e) => { e.target.checked ? state.selected.add(d.key) : state.selected.delete(d.key); drawToolbar(); },
      })) : null,
      el('div', { class: 'dr-main' },
        el('p', { class: 'dr-title' }, title(d), ' ', el('span', { class: 'badge' }, kindLabel(d, CATEGORY_LABEL))),
        el('p', { class: 'muted small' }, [formatMoney(d.priceUsd), detail].filter(Boolean).join(' · ')),
        d.warnings?.length ? el('p', { class: 'badge off' }, `No saldría en el sitio: ${d.warnings.map((w) => reasonLabel(String(w).split(':')[1])).join(', ')}`) : null,
        d.photo ? el('img', { class: 'dr-thumb', src: d.photo.url, alt: `Foto de ${title(d)}`, loading: 'lazy' }) : el('p', { class: 'hint' }, 'Sin foto todavía: sin foto no sale en el sitio.'),
        canTouch(d) ? el('div', { class: 'dr-actions' },
          el('label', { class: 'dr-photo' }, el('span', { class: 'btn sm' }, d.photo ? 'Cambiar foto' : 'Agregar foto'), photoInput),
          el('button', { type: 'button', class: 'btn sm', onclick: () => withdraw(d) }, 'Retirar')) : null));
  }

  function drawToolbar() {
    if (!isOwner || !state.pending.length) return toolbar.replaceChildren();
    const n = state.selected.size;
    const all = n === state.pending.length;
    toolbar.replaceChildren(
      el('button', { type: 'button', class: 'btn sm', onclick: () => { state.selected = new Set(all ? [] : state.pending.map((d) => d.key)); drawQueue(); } }, all ? 'Quitar la selección' : 'Elegir todas'),
      el('span', { class: 'muted small' }, `${n} elegidas de ${state.pending.length}`),
      reason,
      el('button', { type: 'button', class: 'btn danger', disabled: n === 0, onclick: () => decide('reject') }, 'Rechazar'),
      el('button', { type: 'button', class: 'btn primary', disabled: n === 0, onclick: () => decide('approve') }, `Aprobar${n ? ` (${n})` : ''}`));
  }

  function drawQueue() {
    const blocks = groupBatches(state.pending).map((rows) => {
      const first = rows[0];
      const heading = first.source === 'import' ? `${first.batchLabel || 'Archivo importado'} · ${rows.length} ${rows.length === 1 ? 'pieza' : 'piezas'}` : 'Pieza nueva';
      return el('section', { class: 'card dr-batch' },
        el('h3', {}, heading),
        el('p', { class: 'muted small' }, `${first.submittedBy} · ${formatWhen(first.submittedAt)}`),
        el('ul', { class: 'dr-list' }, rows.map(row)));
    });
    drawToolbar();
    fill(queueBox,
      el('h2', { class: 'dr-h' }, `Por aprobar (${state.pending.length})`),
      ...(blocks.length ? blocks : [el('section', { class: 'card' }, el('p', { class: 'muted' }, 'No hay piezas esperando aprobación.'))]),
      state.pending.length ? toolbar : null);
  }

  function drawHistory() {
    historyBox.hidden = !state.decided.length;
    if (!state.decided.length) return historyBox.replaceChildren();
    historyBox.replaceChildren(
      el('h3', {}, 'Decididas recientemente'),
      el('ul', { class: 'sum-list' }, state.decided.map((d) => el('li', {},
        el('span', {}, title(d), ' ', el('span', { class: 'muted small' }, kindLabel(d, CATEGORY_LABEL))),
        el('span', { class: 'muted small' }, `${DRAFT_STATUS_LABEL[d.status]} · ${d.decidedBy || '—'} · ${d.decidedAt ? formatWhen(d.decidedAt) : ''}${d.itemId ? ` · ${String(d.itemId).toUpperCase()}` : ''}${d.rejectReason ? ` · «${d.rejectReason}»` : ''}`),
        el('span', { class: d.status === 'approved' ? 'badge ok' : 'badge' }, DRAFT_STATUS_LABEL[d.status])))));
  }

  root.replaceChildren(
    el('section', { class: 'card' },
      el('p', { class: 'muted' }, isOwner
        ? 'Todo lo que espera su aprobación: relojes, joyas y gemas juntos. Elija las piezas y apruébelas o recházelas de una vez. Para subir un archivo, elija Relojes, Joyas o Gemas arriba.'
        : 'Todo lo que espera aprobación: relojes, joyas y gemas juntos. Solo un propietario las aprueba. Para subir un archivo, elija Relojes, Joyas o Gemas arriba.')),
    bar.node, queueBox, historyBox);
  try {
    const [pub] = await Promise.all([api('/admin/api/publish').catch(() => null), load()]);
    if (pub) bar.set(pub);
  } catch (err) {
    root.replaceChildren(el('p', { class: 'notice error' }, err.message));
  }
}
