// Search and filter helpers for the lists (Citas, Consultas, VIP). Pure (no DOM), so node --test can import it.
// The lists are small and already in the browser, so the filtering is done here, not in the API.

/** Lower case, no accents, single spaces: "Pérez" and "perez" are the same word. */
export const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

const digitsOf = (s) => String(s ?? '').replace(/\D/g, '');

/** Every word of the query must appear somewhere in the fields. A word made of digits (and + - spaces) also matches a phone number
 *  however it was written: "6000-0000" finds "+507 6000 0000" and "50760000000". An empty query matches everything. */
export function textMatch(fields, query) {
  const words = norm(query).split(' ').filter(Boolean);
  if (!words.length) return true;
  const joined = fields.filter((f) => f != null && f !== '').join(' ');
  const hay = norm(joined);
  const hayDigits = digitsOf(joined);
  return words.every((w) => {
    if (hay.includes(w)) return true;
    return /^[\d+().-]+$/.test(w) && digitsOf(w).length >= 3 && hayDigits.includes(digitsOf(w));
  });
}

/** `text(item)` lists the fields the search looks in; each of `checks` is a (item) => boolean from a chip. */
export const filterItems = (items, { query = '', text, checks = [] }) => items.filter((it) => checks.every((f) => f(it)) && textMatch(text(it), query));

/** How many items each chip of a group would show: { value: n }, plus '' for all. `valueOf(item)` is the item's value (a string, or an array for many). */
export function countBy(items, valueOf) {
  const out = { '': items.length };
  for (const it of items) for (const v of [].concat(valueOf(it) ?? [])) out[v] = (out[v] || 0) + 1;
  return out;
}

/** "Mostrando 2 de 5" while something is filtered; the empty-result sentence when nothing matches; nothing when the whole list is shown
 *  (the screen's own summary already says the total). */
export function shownLine(shown, total, filtered) {
  if (!total || !filtered) return '';
  if (!shown) return 'Ninguno coincide con la búsqueda. Quite el filtro o pruebe otra palabra.';
  return `Mostrando ${shown} de ${total}.`;
}

/** The phone's "Filtros" button says what is chosen, so a folded filter is never forgotten: "Filtros · Por confirmar". */
export function filtersLabel(groups, picks) {
  const chosen = groups.map((g) => g.options.find((o) => o.value === picks[g.id])?.label).filter(Boolean);
  return chosen.length ? `Filtros · ${chosen.join(', ')}` : 'Filtros';
}
