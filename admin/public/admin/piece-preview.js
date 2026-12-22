// Per-piece preview: a small photo on every inventory card, and a window with the big photo and the main facts.
// Used by Inventario (watches) and Joyas y gemas. Spanish, "usted". DOM built with createElement only (CSP).
import { el } from './dom.js';
import { photoSources, previewLines } from './piece-preview-format.js';

/** An <img> that walks through `urls` until one loads; calls `onNone` when none does. */
export function photoImg(urls, { alt, cls, onNone }) {
  const img = el('img', { class: cls, alt, loading: 'lazy' });
  let i = 0;
  const next = () => {
    if (i < urls.length) { img.src = urls[i++]; return; }
    onNone();
  };
  img.addEventListener('error', next);
  if (urls.length) next(); else queueMicrotask(onNone);
  return img;
}

/** The square photo on a card: a button that opens the preview. Shows "Sin foto" when no source loads. */
export function thumb(item, title, onOpen) {
  const btn = el('button', { type: 'button', class: 'item-thumb', 'aria-label': `Vista previa de ${title}`, onclick: onOpen });
  const none = () => { img.remove(); btn.replaceChildren(el('span', { class: 'cg-none' }, 'Sin foto')); };
  const img = photoImg(photoSources(item), { alt: '', cls: '', onNone: none });
  btn.append(img);
  return btn;
}

/**
 * Open the preview window.
 * `info`: { no, title, price, statusLabel, detail, badge: {tone, text}|null }; `onEdit` opens the card's edit panel.
 */
export function openPreview(item, info, onEdit) {
  const lines = previewLines(info);
  const close = () => dlg.close();
  const media = el('div', { class: 'pv-media' });
  const showNone = () => media.replaceChildren(el('p', { class: 'cg-none cg-pv-none' }, 'Esta pieza todavía no tiene foto.'));
  const urls = photoSources(item);
  if (urls.length) media.append(photoImg(urls, { alt: `Foto de ${info.title}`, cls: 'cg-pv-img', onNone: showNone }));
  else showNone();
  const dlg = el('dialog', { class: 'dlg cg-dlg', 'aria-labelledby': 'pv-title' },
    el('p', { class: 'item-no' }, info.no ? `N.º ${info.no}` : 'Sin número todavía'),
    el('h2', { id: 'pv-title' }, info.title),
    media,
    el('p', { class: 'pv-head' }, lines.headline),
    lines.detail ? el('p', { class: 'muted small' }, lines.detail) : null,
    lines.badge ? el('p', {}, el('span', { class: `badge ${lines.badge.tone}` }, lines.badge.text)) : null,
    el('div', { class: 'dlg-actions' },
      el('button', { type: 'button', class: 'btn', onclick: close }, 'Cerrar'),
      onEdit ? el('button', { type: 'button', class: 'btn primary', onclick: () => { close(); onEdit(); } }, 'Editar') : null));
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
}

/** The small photo on a "Por aprobar" row: opens the same window, read-only (a draft has no number yet and is edited by sending a new photo). */
export function draftThumb(d, { title, price, detail }) {
  return thumb(d, title, () => openPreview(d, { no: '', title, price, statusLabel: 'Por aprobar', detail, badge: null }, null));
}
