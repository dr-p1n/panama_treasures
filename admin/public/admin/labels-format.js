// Labels and their QR links, for the three inventories. Pure (no DOM), so node --test can import it.
import { itemTitle } from './format.js';
import { jewelTitle } from './jewelry-format.js';
import { collectibleTitle } from './collectible-format.js';
import { textMatch } from './filter-format.js';

export const KINDS = [['all', 'Los tres'], ['watch', 'Relojes'], ['jewel', 'Joyas y gemas'], ['collectible', 'Coleccionables']];
const TITLE = { watch: itemTitle, jewel: jewelTitle, collectible: collectibleTitle };
const ID_RE = /^p[tjgc]-\d{3,}$/;

/** One piece of any inventory, as a label and a row of the list need it. */
export const labelOf = (kind, item) => ({
  id: item.id, kind, no: item.id.toUpperCase(), title: TITLE[kind](item), code: item.shopCode || '', locationId: item.locationId ?? null, sold: item.status === 'Sold',
});

/** What a label's QR says: the panel, opened on that piece. */
export const pieceUrl = (origin, id) => `${origin}/admin/?p=${encodeURIComponent(id)}`;

/** The piece a scanned link asks for ("?p=pc-012"), or ''. */
export function pieceFromQuery(search) {
  let p = '';
  try { p = (new URLSearchParams(String(search ?? '')).get('p') ?? '').trim().toLowerCase(); } catch { return ''; }
  return ID_RE.test(p) ? p : '';
}

/** The screen of the panel that holds a piece. */
export const tabOfPiece = (id) => (!id ? '' : id.startsWith('pt-') ? 'inventory' : id.startsWith('pc-') ? 'collectibles' : 'jewelry');

/** The rows the list shows. `place` is '' (any), 'none' (no location) or a location id as text. Sold pieces only when asked. */
export function filterLabels(rows, { q = '', kind = 'all', place = '', sold = false }) {
  return rows.filter((r) => (sold || !r.sold)
    && (kind === 'all' || r.kind === kind)
    && (!place || (place === 'none' ? r.locationId == null : String(r.locationId) === place))
    && textMatch([r.id, r.title, r.code], q));
}
