// "Por aprobar > Todas": the watch queue (catalog_drafts) and the jewelry / gem queue (jewelry_drafts) shown as one list.
// The two tables number their ids separately (watch 5 and jewel 5 are two different pieces), so every merged row carries a `key`
// ("w:5" / "j:5") and the selection is a set of keys. Pure, no DOM: node --test imports it. Texts are Spanish DRAFTS.

import { photoSources } from './piece-preview-format.js';

export const keyOf = (type, id) => `${type === 'watch' ? 'w' : 'j'}:${id}`;

/** One list from two answers. Each row gets `type` ('watch' | 'jewel') and `key`; order is oldest first, like each queue on its own. */
export function mergePending(watchRows = [], jewelRows = []) {
  const tag = (type) => (d) => ({ ...d, type, key: keyOf(type, d.id) });
  return [...watchRows.map(tag('watch')), ...jewelRows.map(tag('jewel'))].sort((a, b) => (a.submittedAt - b.submittedAt) || a.key.localeCompare(b.key));
}

/** The decided rows of both queues, newest decision first. */
export function mergeDecided(watchRows = [], jewelRows = []) {
  const tag = (type) => (d) => ({ ...d, type, key: keyOf(type, d.id) });
  return [...watchRows.map(tag('watch')), ...jewelRows.map(tag('jewel'))].sort((a, b) => ((b.decidedAt ?? b.submittedAt) - (a.decidedAt ?? a.submittedAt)) || b.key.localeCompare(a.key));
}

/** Rows that came in together (one file, or one piece typed by hand) form a block. A file may hold jewelry and gems: they stay together. */
export function groupBatches(rows) {
  const groups = new Map();
  for (const d of rows) {
    const key = d.batch ? `${d.type}:${d.batch}` : `manual:${d.key}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(d);
  }
  return [...groups.values()];
}

/** The selection as the two lists the two endpoints take: { watch: [ids], jewel: [ids] }. Keys not in `rows` are dropped. */
export function splitSelection(selected, rows) {
  const out = { watch: [], jewel: [] };
  for (const d of rows) if (selected.has(d.key)) out[d.type].push(d.id);
  return out;
}

/** What kind of piece a row is, in words: "Reloj", "Gema", or the jewelry category. `categories` is CATEGORY_LABEL of jewelry-format.js. */
export const kindLabel = (d, categories = {}) => (d.type === 'watch' ? 'Reloj' : d.category === 'gem' ? 'Gema' : categories[d.category] || 'Joya');

/** The sentence after an approval. `done` = { watch: n, jewel: n }. Watches need Publicar; jewelry has no publication on the site yet. */
export function approvedMessage(done) {
  const n = done.watch + done.jewel;
  if (!n) return '';
  const where = done.watch && done.jewel ? 'en Inventario y en Joyas y gemas' : done.watch ? 'en Inventario' : 'en Joyas y gemas';
  const tail = done.watch ? ' Pulse Publicar para que los relojes salgan en el sitio.' : ' Todavía no hay publicación de joyas en el sitio.';
  return `${n} ${n === 1 ? 'pieza aprobada' : 'piezas aprobadas'} y ya ${n === 1 ? 'está' : 'están'} ${where}.${tail}`;
}

// ── Catálogo view: the same pieces as cards, three to a row, like the public catalog, to see them (and their photo) before Publicar. ──

/** The current pieces (watches and jewelry) by `w:<id>` / `j:<id>`, to find the photo an approved piece has now (the draft's photo was only its first one). */
export function indexItems(watchItems = [], jewelItems = []) {
  const map = new Map();
  for (const i of watchItems) map.set(keyOf('watch', i.id), i);
  for (const i of jewelItems) map.set(keyOf('jewel', i.id), i);
  return map;
}

/**
 * The cards: what waits for approval first (oldest first, as in the list), then the approved pieces (newest first) with the photo
 * they have now. An approved piece whose item is gone (deleted) or already Sold is left out: nobody needs a photo for it.
 * Each card: { key, type, id, state: 'pending' | 'approved', draft, itemId, photoUrl, missingPhoto }.
 */
export function catalogCards(pending = [], decided = [], items = new Map()) {
  const cards = pending.map((d) => ({ key: d.key, type: d.type, id: d.id, state: 'pending', draft: d, itemId: null, photoUrl: d.photo?.url ?? null }));
  for (const d of decided) {
    if (d.status !== 'approved' || !d.itemId) continue;
    const item = items.get(keyOf(d.type, d.itemId));
    if (!item || item.status === 'Sold') continue;
    // An old watch has no photo uploaded from the admin but the public site serves one (.png or .jpg): that is not "sin foto".
    // It is missing only if the piece has no upload and the publish check says it is off the site for want of one.
    const urls = photoSources(item);
    const missing = item.photo ? false : item.siteImages ? item.onSite?.state === 'off' && (item.onSite.reasons || []).includes('no_photo') : true;
    cards.push({ key: d.key, type: d.type, id: d.id, state: 'approved', draft: d, itemId: item.id, photoUrl: urls[0] ?? null, photoUrls: urls, missingPhoto: missing });
  }
  return cards.map((c) => ({ ...c, photoUrls: c.photoUrls || (c.photoUrl ? [c.photoUrl] : []), missingPhoto: c.missingPhoto ?? !c.photoUrl }));
}

/** Cards, or only the ones with no photo. */
export const onlyMissing = (cards, on) => (on ? cards.filter((c) => c.missingPhoto) : cards);

/** How many cards lack a photo, for the "Sin foto" chip. */
export const missingCount = (cards) => cards.filter((c) => c.missingPhoto).length;

/** Where a card's photo goes: a pending draft has its own endpoint, an approved piece the item's. `side` 'back' | 'side' | 'detail' are the other photos of a WATCH (jewelry has one photo). */
export function photoPath(card, side = 'front') {
  const q = side !== 'front' && card.type === 'watch' ? `?side=${side}` : '';
  if (card.state === 'pending') return `${card.type === 'watch' ? '/admin/api/drafts' : '/admin/api/jewelry-drafts'}/${card.id}/photo${q}`;
  return `${card.type === 'watch' ? '/admin/api/photos' : '/admin/api/photos/jewelry'}/${encodeURIComponent(card.itemId)}${q}`;
}

// ── Menú privado: jewelry and gems that are approved can be copied into the invite-only VIP menu. Texts are Spanish DRAFTS. ──

/** The code the menu knows a piece by ("pj-001" -> "PJ-001"); it matches vipRef() of the server. */
export const vipCode = (itemId) => String(itemId).toUpperCase();

/** Approved jewelry and gem cards (watches never go to this menu). */
export const vipCandidates = (cards = []) => cards.filter((c) => c.state === 'approved' && c.type === 'jewel' && c.itemId);

/** The candidates that are not in the menu yet. `refs` = piece codes already there. */
export const vipMissing = (cards = [], refs = new Set()) => vipCandidates(cards).filter((c) => !refs.has(vipCode(c.itemId)));

/** The inventory pieces (API shape of /admin/api/jewelry) that the "Agregar todas" button would copy: not Sold, not in the menu yet. Same rule as the server. */
export const vipMissingItems = (jewelItems = [], refs = new Set()) => jewelItems.filter((i) => i.status !== 'Sold' && !refs.has(vipCode(i.id)));

/** The words of the bar under "Aprobadas recientemente". `total` = pieces that could be in the menu, `missing` = how many are not. */
export function vipBarText(total, missing) {
  if (!total) return '';
  if (!missing) return 'Menú privado: todas las joyas y gemas ya están.';
  return `Menú privado: ${missing} ${missing === 1 ? 'pieza todavía no está' : 'piezas todavía no están'} (de ${total}).`;
}

/** The sentence after copying pieces. `out` = { added: [codes], existing: [codes], skipped: [codes] } as the server sends it. */
export function vipAddedMessage(out = {}) {
  const added = out.added?.length ?? 0;
  const existing = out.existing?.length ?? 0;
  const skipped = out.skipped?.length ?? 0;
  const parts = [];
  if (added) parts.push(`${added} ${added === 1 ? 'pieza agregada' : 'piezas agregadas'} al menú privado`);
  if (existing) parts.push(`${existing} ${existing === 1 ? 'ya estaba' : 'ya estaban'}`);
  if (skipped) parts.push(`${skipped} no se ${skipped === 1 ? 'pudo agregar' : 'pudieron agregar'}`);
  return parts.length ? `${parts.join('; ')}.` : 'No había nada que agregar.';
}
