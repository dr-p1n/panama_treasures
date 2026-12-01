// "Por aprobar > Todas": the watch queue (catalog_drafts) and the jewelry / gem queue (jewelry_drafts) shown as one list.
// The two tables number their ids separately (watch 5 and jewel 5 are two different pieces), so every merged row carries a `key`
// ("w:5" / "j:5") and the selection is a set of keys. Pure, no DOM: node --test imports it. Texts are Spanish DRAFTS.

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
