// Pure helpers for the Campañas tab (no DOM): Spanish labels and the text <-> paragraphs conversion. Tested with node --test.
export const CAMPAIGN_STATUS_LABEL = { draft: 'Borrador', ready: 'Lista para publicar', archived: 'Archivada' };
export const PHASE_LABEL = { draft: 'Borrador', upcoming: 'Próxima', live: 'En curso', ended: 'Finalizada', archived: 'Archivada' };
export const PHASE_TONE = { draft: 'muted', upcoming: 'warn', live: 'ok', ended: 'muted', archived: 'muted' };

/** One textarea holds the paragraphs, separated by a blank line. */
export const paragraphsToText = (list) => (Array.isArray(list) ? list.join('\n\n') : '');
export const textToParagraphs = (text) => String(text ?? '').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);

/** The public address a campaign will have once it is published (not live until a publish has run). */
export const campaignPath = (slug) => `/campaigns/${slug}`;

/** "27 nov 2026, 00:00" in Panama time from unix ms, or "sin fecha". Day first: the es-PA locale prints month/day/year. */
export function whenPanama(ms) {
  if (ms == null) return 'sin fecha';
  return new Intl.DateTimeFormat('es', { timeZone: 'America/Panama', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(ms));
}

/** The same moment spelled out for under a date field: "viernes, 27 de noviembre de 2026, 00:00 (hora de Panamá)". */
export function longWhenPanama(ms) {
  if (ms == null) return 'Sin fecha';
  const t = new Intl.DateTimeFormat('es', { timeZone: 'America/Panama', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(ms));
  return `${t} (hora de Panamá)`;
}

/** Piece rows that changed against the saved list, for "Guardar piezas" enable/disable. */
export const sameItems = (a, b) => JSON.stringify(a.map(rowKey)) === JSON.stringify(b.map(rowKey));
const rowKey = (i) => [i.itemId, i.priceUsd ?? null, i.wasPriceUsd ?? null];

/** A price field's text -> number, null (empty = catalog price) or NaN (invalid). */
export function priceFromText(text) {
  const t = String(text ?? '').trim();
  if (t === '') return null;
  return /^\d{1,9}$/.test(t.replace(/[,$\s]/g, '')) ? Number(t.replace(/[,$\s]/g, '')) : NaN;
}
