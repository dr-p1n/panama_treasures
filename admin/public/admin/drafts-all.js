// Por aprobar > Todas: everything that waits for approval, watches, jewelry and gems, in one list with one Aprobar bar.
// Nothing new is stored: it reads the two queues that already exist (/admin/api/drafts and /admin/api/jewelry-drafts) and sends the
// decision to each one with its own ids. Importing a file stays in Relojes / Joyas / Gemas, where the template for each kind is.
// Texts are Spanish DRAFTS until approved.
import { api, el, toast, uploadFile } from './dom.js';
import { withWhiteBackground } from './white-bg.js';
import { createPublishBar } from './publish-bar.js';
import { draftThumb } from './piece-preview.js';
import { photoImg } from './piece-preview.js';
import { DRAFT_STATUS_LABEL, MOVEMENT_LABEL, approvalFailure, formatMoney, formatWhen, itemTitle, reasonLabel } from './format.js';
import { CATEGORY_LABEL, draftTitle, jewelApprovalFailure, jewelDetail } from './jewelry-format.js';
import { approvedMessage, catalogCards, groupBatches, indexItems, kindLabel, mergeDecided, mergePending, missingCount, onlyMissing, photoPath, splitSelection, vipAddedMessage, vipBarText, vipCandidates, vipCode, vipMissingItems } from './drafts-all-format.js';
import { askConfirm } from './confirm-dialog.js';

const PHOTO_MAX = 6 * 1024 * 1024;
const BASE = { watch: '/admin/api/drafts', jewel: '/admin/api/jewelry-drafts' };
const fill = (node, ...kids) => node.replaceChildren(...kids.flat().filter(Boolean)); // replaceChildren(null) would write the text "null"
const title = (d) => (d.type === 'watch' ? itemTitle(d) : draftTitle(d));
const VIEW_KEY = 'pt-admin-todas-view';
const readView = () => { try { return globalThis.localStorage?.getItem(VIEW_KEY) === 'list' ? 'list' : 'grid'; } catch { return 'grid'; } };
const saveView = (v) => { try { globalThis.localStorage?.setItem(VIEW_KEY, v); } catch { /* a private window: the choice just is not remembered */ } };
const failureText = (d, code) => (d?.type === 'jewel' ? jewelApprovalFailure(code) : approvalFailure(code));

export async function renderDraftsAll(root, me) {
  const isOwner = me.role === 'owner';
  const canVip = me.tabs.includes('vip'); // the private (invite-only) menu: owner and editor
  const has = { watch: me.tabs.includes('drafts'), jewel: me.tabs.includes('jewelry-drafts') };
  const bar = createPublishBar({ slim: true });
  const state = { pending: [], decided: [], selected: new Set(), items: new Map(), view: readView(), missingOnly: false,
    jewelItems: [], vipRefs: new Set(), vipKnown: false, vipSel: new Set(), addToVip: true };
  const queueBox = el('div', {});
  const historyBox = el('section', { class: 'card' });
  const toolbar = el('div', { class: 'banner dr-toolbar' });
  const viewBar = el('div', { class: 'cg-bar' });
  const reason = el('input', { type: 'text', maxlength: '200', placeholder: 'Motivo del rechazo (opcional)', 'aria-label': 'Motivo del rechazo' });

  async function load() {
    const none = { pending: [], decided: [] };
    // The current pieces too (best effort): an approved piece shows the photo it has now, not the one its draft came with.
    const [w, j, wi, ji, vr] = await Promise.all([has.watch ? api(BASE.watch) : none, has.jewel ? api(BASE.jewel) : none,
      api('/admin/api/inventory').catch(() => ({ items: [] })), api('/admin/api/jewelry').catch(() => ({ items: [] })),
      canVip ? api('/admin/api/vip/from-jewelry').catch(() => null) : null]);
    state.items = indexItems(wi.items, ji.items);
    state.jewelItems = ji.items;
    // If the menu's list cannot be read, nothing about the menu is drawn: every piece would look as if it were missing.
    state.vipKnown = Boolean(vr);
    state.vipRefs = new Set(vr?.refs ?? []);
    state.vipSel = new Set([...state.vipSel].filter((id) => !state.vipRefs.has(vipCode(id))));
    state.pending = mergePending(w.pending, j.pending);
    state.decided = mergeDecided(w.decided, j.decided);
    state.selected = new Set([...state.selected].filter((k) => state.pending.some((d) => d.key === k)));
    drawViewBar();
    drawQueue();
    drawHistory();
  }

  /** One decision, up to two requests: the watches go to their queue and the jewelry and gems to theirs. A failure in one never hides the other. */
  async function decide(kind, ids = splitSelection(state.selected, state.pending)) {
    const done = { watch: 0, jewel: 0 };
    const failed = [];
    let vip = null;
    for (const type of ['watch', 'jewel']) {
      if (!ids[type].length) continue;
      try {
        const wantVip = kind === 'approve' && type === 'jewel' && canVip && state.addToVip;
        const out = await api(`${BASE[type]}/${kind}`, { method: 'POST', body: kind === 'reject' ? { ids: ids[type], reason: reason.value } : { ids: ids[type], ...(wantVip ? { addToVip: true } : {}) } });
        done[type] = (kind === 'approve' ? out.approved : out.rejected).length;
        if (out.vip) vip = out.vip;
        failed.push(...out.failed.map((f) => ({ ...f, type })));
      } catch (err) {
        toast(`${type === 'watch' ? 'Relojes' : 'Joyas y gemas'}: ${err.message}`, { tone: 'error' });
      }
    }
    const n = done.watch + done.jewel;
    if (kind === 'approve' && n) {
      if (done.watch) bar.markChanged();
      toast(`${approvedMessage(done)}${vip ? ` ${vipAddedMessage(vip)}` : ''}`);
    } else if (kind === 'reject' && n) toast(`${n} ${n === 1 ? 'pieza rechazada' : 'piezas rechazadas'}.`);
    for (const f of failed) {
      const d = state.pending.find((x) => x.type === f.type && x.id === f.id);
      toast(`${d ? title(d) : `Pieza ${f.id}`}: ${failureText(d ?? { type: f.type }, f.code)}.`, { tone: 'warn' });
    }
    await load().catch(() => {});
  }

  async function sendPhoto(d, file, card = { state: 'pending', type: d.type, id: d.id }, side = 'front') {
    if (!/^image\/(jpeg|png)$/.test(file.type)) return toast('La foto debe ser JPG o PNG.', { tone: 'error' });
    if (file.size > PHOTO_MAX) return toast('La imagen pesa más de 6 MB. Reduzca su tamaño e intente de nuevo.', { tone: 'error' });
    try {
      // Watches only: jewelry and gems keep the photo as it was taken.
      const chosen = d.type === 'watch' ? await withWhiteBackground(file) : file;
      if (!chosen) return;
      await uploadFile(photoPath(card, side), chosen);
      const which = { back: 'Foto de atrás', side: 'Foto lateral', detail: 'Foto de detalle' }[side] ?? (d.type === 'watch' ? 'Foto de frente' : 'Foto');
      toast(card.state === 'pending' ? `${which} guardada. Se adjunta a la pieza cuando se apruebe.` : `${which} guardada. Saldrá en el sitio con el próximo Publicar.`);
      await load();
    } catch (err) { toast(err.message, { tone: 'error' }); }
  }

  async function withdraw(d) {
    if (!globalThis.confirm(`¿Retirar ${title(d)} de la lista por aprobar? No entra al catálogo.`)) return;
    try { await api(`${BASE[d.type]}/${d.id}`, { method: 'DELETE' }); toast('Pieza retirada.'); } catch (err) { toast(err.message, { tone: 'error' }); }
    await load().catch(() => {});
  }

  /** Copy pieces into the private menu: `ids` = item ids ('pj-001'), or null for every piece that is not there yet. A copy: the piece stays in the inventory. */
  async function addToMenu(ids) {
    try {
      const out = await api('/admin/api/vip/from-jewelry', { method: 'POST', body: ids ? { ids } : { all: true } });
      toast(vipAddedMessage(out), { tone: out.skipped?.length && !out.added?.length ? 'warn' : undefined });
      state.vipSel = new Set();
    } catch (err) { toast(err.message, { tone: 'error' }); }
    await load().catch(() => {});
  }

  async function addAllToMenu() {
    const n = vipMissingItems(state.jewelItems, state.vipRefs).length;
    if (!n) return;
    const ok = await askConfirm({
      title: 'Agregar al menú privado',
      message: [`Se copiarán ${n} ${n === 1 ? 'pieza' : 'piezas'} al menú privado.`, 'Lo verán los clientes invitados, con el precio en «Consultar». La pieza sigue en el inventario.'],
      confirmLabel: `Agregar ${n}`,
    });
    if (ok) await addToMenu(null);
  }

  const canTouch = (d) => isOwner || d.submittedBy === me.email;

  function row(d) {
    const detail = d.type === 'watch'
      ? [d.movement && MOVEMENT_LABEL[d.movement], d.caseSizeMm ? `${d.caseSizeMm} mm` : null, d.material || null, d.hasBox ? 'caja' : null, d.hasPapers ? 'papeles' : null].filter(Boolean).join(' · ')
      : jewelDetail(d);
    const isWatch = d.type === 'watch'; // a watch has a front and a back; jewelry and gems keep their single photo
    const photoInput = el('input', { type: 'file', accept: 'image/jpeg,image/png', 'aria-label': `${isWatch ? 'Foto de frente' : 'Foto'} de ${title(d)}`, onchange: (e) => { const f = e.target.files?.[0]; if (f) sendPhoto(d, f); } });
    // A watch has up to four photos (front and back required, side and detail optional); the buttons after the front are only for watches.
    const more = isWatch ? [['back', 'atrás', d.photoBack], ['side', 'lateral', d.photoSide], ['detail', 'de detalle', d.photoDetail]].map(([side, name, have]) => {
      const input = el('input', { type: 'file', accept: 'image/jpeg,image/png', 'aria-label': `Foto ${name} de ${title(d)}`, onchange: (e) => { const f = e.target.files?.[0]; if (f) sendPhoto(d, f, undefined, side); } });
      return el('label', { class: 'dr-photo' }, el('span', { class: 'btn sm' }, `${have ? 'Cambiar' : 'Agregar'} foto ${side === 'back' ? 'de ' : ''}${name}${side === 'side' || side === 'detail' ? ' (opcional)' : ''}`), input);
    }) : [];
    return el('li', { class: 'dr-row', 'data-key': d.key },
      isOwner ? el('label', { class: 'dr-pick' }, el('input', {
        type: 'checkbox', class: 'dr-check', checked: state.selected.has(d.key), 'aria-label': `Elegir ${title(d)}`,
        onchange: (e) => { e.target.checked ? state.selected.add(d.key) : state.selected.delete(d.key); drawToolbar(); },
      })) : null,
      el('div', { class: 'dr-main' },
        el('p', { class: 'dr-title' }, title(d), ' ', el('span', { class: 'badge' }, kindLabel(d, CATEGORY_LABEL))),
        el('p', { class: 'muted small' }, [formatMoney(d.priceUsd), detail].filter(Boolean).join(' · ')),
        d.warnings?.length ? el('p', { class: 'badge off' }, `No saldría en el sitio: ${d.warnings.map((w) => reasonLabel(String(w).split(':')[1])).join(', ')}`) : null,
        draftThumb(d, { title: title(d), price: formatMoney(d.priceUsd), detail }),
        d.photo ? null : el('p', { class: 'hint' }, `Sin foto${isWatch ? ' de frente' : ''} todavía: sin foto no sale en el sitio.`),
        canTouch(d) ? el('div', { class: 'dr-actions' },
          el('label', { class: 'dr-photo' }, el('span', { class: 'btn sm' }, `${d.photo ? 'Cambiar foto' : 'Agregar foto'}${isWatch ? ' de frente' : ''}`), photoInput),
          ...more,
          el('button', { type: 'button', class: 'btn sm', onclick: () => withdraw(d) }, 'Retirar')) : null));
  }

  function drawToolbar() {
    if (!isOwner || !state.pending.length) return toolbar.replaceChildren();
    const n = state.selected.size;
    const all = n === state.pending.length;
    const hasJewel = canVip && state.pending.some((d) => d.type === 'jewel');
    toolbar.replaceChildren(
      el('button', { type: 'button', class: 'btn sm', onclick: () => { state.selected = new Set(all ? [] : state.pending.map((d) => d.key)); drawQueue(); } }, all ? 'Quitar la selección' : 'Elegir todas'),
      el('span', { class: 'muted small' }, `${n} elegidas de ${state.pending.length}`),
      reason,
      hasJewel ? el('label', { class: 'check dr-vipcheck' },
        el('input', { type: 'checkbox', checked: state.addToVip, onchange: (e) => { state.addToVip = e.target.checked; } }),
        'Agregar las joyas y gemas al menú privado al aprobar') : null,
      el('button', { type: 'button', class: 'btn danger', disabled: n === 0, onclick: () => decide('reject') }, 'Rechazar'),
      el('button', { type: 'button', class: 'btn primary', disabled: n === 0, onclick: () => decide('approve') }, `Aprobar${n ? ` (${n})` : ''}`));
  }

  // ── Catálogo view: cards three to a row, like the public catalog ──
  const cardDetail = (d) => (d.type === 'watch'
    ? [d.movement && MOVEMENT_LABEL[d.movement], d.caseSizeMm ? `${d.caseSizeMm} mm` : null, d.material || null, d.hasBox ? 'caja' : null, d.hasPapers ? 'papeles' : null]
    : [jewelDetail(d)]).filter(Boolean).join(' · ');
  const cardFile = (c, label, after) => {
    const input = el('input', { type: 'file', accept: 'image/jpeg,image/png', 'aria-label': `${label} de ${title(c.draft)}`, onchange: (e) => { const f = e.target.files?.[0]; if (f) { after?.(); sendPhoto(c.draft, f, c); } } });
    return el('label', { class: 'dr-photo' }, el('span', { class: 'btn sm' }, label), input);
  };
  const canPhoto = (c) => (c.state === 'pending' ? canTouch(c.draft) : isOwner || me.role === 'editor');

  function gridCard(c) {
    const d = c.draft;
    const t = title(d);
    const media = el('button', { type: 'button', class: 'cg-media', 'aria-label': `Vista previa de ${t}`, onclick: () => preview(c) },
      c.photoUrls?.length ? photoImg(c.photoUrls, { alt: '', cls: '', onNone: () => media.replaceChildren(el('span', { class: 'cg-none' }, 'Sin foto')) }) : el('span', { class: 'cg-none' }, 'Sin foto'));
    const pick = c.state === 'pending' && isOwner ? el('label', { class: 'dr-pick cg-pick' }, el('input', {
      type: 'checkbox', class: 'dr-check', checked: state.selected.has(c.key), 'aria-label': `Elegir ${t}`,
      onchange: (e) => { e.target.checked ? state.selected.add(c.key) : state.selected.delete(c.key); drawToolbar(); },
    })) : null;
    const menu = vipControls(c);
    return el('li', { class: 'cg-card', 'data-key': c.key },
      el('div', { class: 'cg-top' }, media, pick, menu.pick),
      el('div', { class: 'cg-body' },
        el('p', { class: 'dr-title' }, t),
        el('p', { class: 'muted small' }, [kindLabel(d, CATEGORY_LABEL), formatMoney(d.priceUsd)].join(' · ')),
        el('p', { class: 'cg-state small' },
          c.state === 'pending' ? 'Espera aprobación' : `Aprobada · ${String(c.itemId).toUpperCase()}`,
          c.missingPhoto ? el('span', { class: 'badge off' }, 'Sin foto') : null,
          menu.badge),
        el('div', { class: 'dr-actions' },
          el('button', { type: 'button', class: 'btn sm', onclick: () => preview(c) }, 'Vista previa'),
          canPhoto(c) ? cardFile(c, c.photoUrl ? 'Cambiar foto' : 'Agregar foto') : null,
          menu.button)));
  }

  /** The private-menu parts of an approved jewelry or gem card: a badge if it is there, else a tick box and a button. Nothing for watches or pending pieces. */
  function vipControls(c, afterClick) {
    const none = { badge: null, pick: null, button: null };
    if (!canVip || !state.vipKnown || c.state !== 'approved' || c.type !== 'jewel' || !c.itemId) return none;
    if (state.vipRefs.has(vipCode(c.itemId))) return { ...none, badge: el('span', { class: 'badge ok cg-vip' }, 'En el menú privado') };
    return {
      ...none,
      pick: el('label', { class: 'dr-pick cg-pick' }, el('input', {
        type: 'checkbox', class: 'dr-check', checked: state.vipSel.has(c.itemId), 'aria-label': `Elegir ${title(c.draft)} para el menú privado`,
        onchange: (e) => { e.target.checked ? state.vipSel.add(c.itemId) : state.vipSel.delete(c.itemId); drawVipBar(); },
      })),
      button: el('button', { type: 'button', class: 'btn sm', onclick: () => { afterClick?.(); addToMenu([c.itemId]); } }, 'Agregar al menú privado'),
    };
  }

  const vipBox = el('div', { class: 'banner vip-bar' });
  function drawVipBar() {
    const cards = catalogCards(state.pending, state.decided, state.items);
    const total = vipCandidates(cards).length;
    if (!canVip || !state.vipKnown || !total) return vipBox.replaceChildren();
    const missing = vipMissingItems(state.jewelItems, state.vipRefs).length;
    const n = state.vipSel.size;
    vipBox.replaceChildren(
      el('span', {}, vipBarText(total, missing)),
      el('button', { type: 'button', class: 'btn sm', disabled: n === 0, onclick: () => addToMenu([...state.vipSel]) }, `Agregar las elegidas${n ? ` (${n})` : ''}`),
      el('button', { type: 'button', class: 'btn sm', disabled: missing === 0, onclick: addAllToMenu }, `Agregar todas${missing ? ` (${missing})` : ''}`));
  }

  function preview(c) {
    const d = c.draft;
    const t = title(d);
    const decideBtns = c.state === 'pending' && isOwner ? [
      el('button', { type: 'button', class: 'btn danger', onclick: () => { dlg.close(); decide('reject', { ...splitSelection(new Set([c.key]), state.pending) }); } }, 'Rechazar'),
      el('button', { type: 'button', class: 'btn primary', onclick: () => { dlg.close(); decide('approve', { ...splitSelection(new Set([c.key]), state.pending) }); } }, 'Aprobar'),
    ] : [];
    const menu = vipControls(c, () => dlg.close());
    const dlg = el('dialog', { class: 'dlg cg-dlg', 'aria-labelledby': 'cg-title' },
      el('h2', { id: 'cg-title' }, t),
      c.photoUrls?.length ? photoImg(c.photoUrls, { alt: `Foto de ${t}`, cls: 'cg-pv-img', onNone: () => dlg.querySelector('.cg-pv-img')?.replaceWith(el('p', { class: 'cg-none cg-pv-none' }, 'No se pudo mostrar la foto aquí.')) }) : el('p', { class: 'cg-none cg-pv-none' }, 'Sin foto: esta pieza no saldría en el sitio hasta que tenga una.'),
      el('p', {}, [kindLabel(d, CATEGORY_LABEL), formatMoney(d.priceUsd)].join(' · ')),
      cardDetail(d) ? el('p', { class: 'muted small' }, cardDetail(d)) : null,
      d.warnings?.length ? el('p', { class: 'badge off' }, `No saldría en el sitio: ${d.warnings.map((w) => reasonLabel(String(w).split(':')[1])).join(', ')}`) : null,
      el('p', { class: 'muted small' }, c.state === 'pending' ? `Enviada por ${d.submittedBy} · ${formatWhen(d.submittedAt)}` : `Aprobada por ${d.decidedBy || '—'} · ${d.decidedAt ? formatWhen(d.decidedAt) : ''}`),
      menu.badge ? el('p', {}, menu.badge) : null,
      el('div', { class: 'dlg-actions' },
        canPhoto(c) ? cardFile(c, c.photoUrl ? 'Cambiar foto' : 'Agregar foto', () => dlg.close()) : null,
        menu.button,
        el('button', { type: 'button', class: 'btn', onclick: () => dlg.close() }, 'Cerrar'), ...decideBtns));
    dlg.addEventListener('close', () => dlg.remove());
    document.body.append(dlg);
    dlg.showModal();
  }

  function drawGrid() {
    const all = catalogCards(state.pending, state.decided, state.items);
    const cards = onlyMissing(all, state.missingOnly);
    const pend = cards.filter((c) => c.state === 'pending');
    const appr = cards.filter((c) => c.state === 'approved');
    const group = (heading, hint, list, extra) => el('section', { class: 'cg-group' },
      el('h2', { class: 'dr-h' }, `${heading} (${list.length})`), hint ? el('p', { class: 'muted small' }, hint) : null, extra,
      list.length ? el('ul', { class: 'cg' }, list.map(gridCard)) : el('p', { class: 'muted' }, state.missingOnly ? 'Ninguna sin foto.' : 'Ninguna por ahora.'));
    drawToolbar();
    drawVipBar();
    fill(queueBox,
      group('Esperan aprobación', null, pend),
      group('Aprobadas recientemente', 'Con la foto que tiene cada pieza ahora. Si falta una o hace falta otra, cámbiela aquí antes de Publicar.', appr, vipBox),
      state.pending.length ? toolbar : null);
  }

  function drawViewBar() {
    const all = catalogCards(state.pending, state.decided, state.items);
    const seg = (v, label) => el('button', { type: 'button', class: 'seg-btn', 'aria-pressed': String(state.view === v), onclick: () => { state.view = v; saveView(v); drawViewBar(); drawQueue(); drawHistory(); } }, label);
    viewBar.replaceChildren(
      el('div', { class: 'seg seg2', role: 'group', 'aria-label': 'Cómo ver las piezas' }, seg('grid', 'Catálogo'), seg('list', 'Lista')),
      state.view === 'grid' ? el('button', { type: 'button', class: 'chip', 'aria-pressed': String(state.missingOnly), onclick: () => { state.missingOnly = !state.missingOnly; drawViewBar(); drawQueue(); } },
        'Sin foto', el('span', { class: 'chip-c' }, ` ${missingCount(all)}`)) : null);
  }

  function drawQueue() {
    if (state.view === 'grid') return drawGrid();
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
    historyBox.hidden = !state.decided.length || state.view === 'grid'; // the catalog view already shows the approved ones
    if (historyBox.hidden) return historyBox.replaceChildren();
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
    bar.node, viewBar, queueBox, historyBox);
  try {
    const [pub] = await Promise.all([api('/admin/api/publish').catch(() => null), load()]);
    if (pub) bar.set(pub);
  } catch (err) {
    root.replaceChildren(el('p', { class: 'notice error' }, err.message));
  }
}
