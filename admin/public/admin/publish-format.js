// Pure helpers for the "Revisar y publicar" dialog (no DOM, so node --test can import them).
// All texts are Spanish, "usted". They are DRAFTS until the shop owner approves them.
import { STATUS_LABEL, formatMoney, reasonLabel } from './format.js';

const yesNo = (v) => (v ? 'sí' : 'no');

/** One line for a change of a live piece: "Precio: $9,000 → $8,500". */
export function changeLine(c) {
  if (c.field === 'priceUsd') return `Precio: ${formatMoney(c.from)} → ${formatMoney(c.to)}`;
  if (c.field === 'status') return `Estado: ${STATUS_LABEL[c.from] || c.from} → ${STATUS_LABEL[c.to] || c.to}`;
  if (c.field === 'hasBox') return `Caja: ${yesNo(c.from)} → ${yesNo(c.to)}`;
  if (c.field === 'hasPapers') return `Papeles: ${yesNo(c.from)} → ${yesNo(c.to)}`;
  return String(c.field);
}

/**
 * Groups the API's preview into the sections the dialog draws, in reading order. Empty sections are dropped.
 * Each section: { key, title, rows: [{ id, title, detail }] }. A piece can appear in two sections (sold and with a new price).
 */
export function previewSections(pv) {
  if (!pv?.known) return [];
  const sold = pv.changed.filter((c) => c.changes.some((x) => x.field === 'status' && x.to === 'Sold'));
  const price = pv.changed.filter((c) => c.changes.some((x) => x.field === 'priceUsd'));
  const other = pv.changed.filter((c) => !sold.includes(c) && !price.includes(c));
  const lines = (list, only) => list.map((c) => ({ id: c.id, title: c.title, detail: c.changes.filter(only).map(changeLine).join(' · ') }));
  const sections = [
    { key: 'new', title: 'Piezas nuevas', rows: pv.newPieces.map((p) => ({ id: p.id, title: p.title, detail: formatMoney(p.priceUsd) })) },
    { key: 'sold', title: 'Piezas vendidas', rows: lines(sold, (x) => x.field === 'status') },
    { key: 'price', title: 'Cambios de precio', rows: lines(price, (x) => x.field === 'priceUsd') },
    { key: 'other', title: 'Otros cambios', rows: lines(other, () => true) },
    { key: 'removed', title: 'Salen del sitio', rows: pv.removed.map((p) => ({ id: p.id, title: p.title, detail: p.reasons.map(reasonLabel).join(', ') })) },
    { key: 'leftOut', title: 'Quedan fuera del sitio', rows: pv.leftOut.map((p) => ({ id: p.id, title: p.title, detail: p.reasons.map(reasonLabel).join(', ') })) },
  ];
  return sections.filter((s) => s.rows.length).map((s) => ({ ...s, title: `${s.title} (${s.rows.length})` }));
}

export const PUBLISH_TEXT = {
  title: 'Qué saldrá en el sitio',
  open: 'Revisar y publicar',
  confirm: 'Publicar ahora',
  cancel: 'Cancelar',
  loading: 'Revisando los cambios…',
  unknown: 'Todavía no hay registro de la última publicación, así que no se puede listar qué cambia.',
  none: 'No hay cambios de relojes para listar.',
  footnote: 'También se publican los cambios de joyas y gemas, coleccionables, contenido y campañas; aquí no se listan.',
  failed: 'No se pudo revisar los cambios. Puede publicar igual o intentar de nuevo.',
  again: 'Publicar de nuevo',
  againNote: 'No hay cambios sin publicar. Publicar de nuevo vuelve a generar el sitio con lo que hay ahora; sirve, por ejemplo, después de una mejora del sistema.',
};

/**
 * The button the banner draws, or null for none. With changes waiting it is the main action; with the site up to date it stays
 * available as a quiet "Publicar de nuevo" (a new rule in the publish job only takes effect on the next publish, and nothing
 * changes in D1 to bring the old button back). Not configured: the main button is drawn disabled, the quiet one is not drawn.
 */
export function publishButton(state) {
  if (!state) return null;
  if (state.unpublished) return { label: PUBLISH_TEXT.open, primary: true, disabled: !state.configured };
  if (state.configured) return { label: PUBLISH_TEXT.again, primary: false, disabled: false };
  return null;
}
