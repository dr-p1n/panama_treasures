// Pure helpers for the Campañas tab (no DOM): Spanish labels and the text <-> paragraphs conversion. Tested with node --test.
export const CAMPAIGN_STATUS_LABEL = { draft: 'Borrador', ready: 'Lista para publicar', archived: 'Archivada' };
export const PHASE_LABEL = { draft: 'Borrador', upcoming: 'Próxima', live: 'En curso', ended: 'Finalizada', archived: 'Archivada' };
export const PHASE_TONE = { draft: 'muted', upcoming: 'warn', live: 'ok', ended: 'muted', archived: 'muted' };

/**
 * The three steps of a campaign (Borrador, Lista, En vivo) and one line saying what to do next. Texts are DRAFTS until Julio approves them.
 * `current` is the step index (0 to 2); `done` is true when nothing is left to do (finished or archived).
 * `c` is the saved campaign, `pieces` how many it lists, `phase` the one the API computed.
 */
export const STEP_LABELS = ['Borrador', 'Lista', 'En vivo'];
export function nextStep(c, pieces, phase) {
  if (phase === 'archived') return { current: -1, done: true, text: 'Archivada: ya no sale en el sitio después de publicar. Si la necesita otra vez, cambie el estado a «Borrador».' };
  if (phase === 'ended') return { current: 2, done: true, text: 'Terminó. Cuando quiera, archívela para que salga del sitio en la próxima publicación.' };
  if (phase === 'draft') {
    let text = 'Siguiente: pulse «Publicar campaña».';
    if (!pieces) text = 'Siguiente: añada las piezas de la campaña.';
    else if (c.startsAt == null || c.endsAt == null) text = 'Siguiente: ponga la fecha de inicio y de cierre.';
    return { current: 0, done: false, text };
  }
  if (phase === 'upcoming') return { current: 1, done: false, text: 'Siguiente: pulse «Revisar y publicar». La página se abre sola en la fecha de inicio.' };
  return { current: 2, done: false, text: 'En vivo. Si cambió algo, pulse «Revisar y publicar» para que llegue al sitio.' };
}

/**
 * Why a campaign cannot go to production yet, or null. `startsAt` / `endsAt` are unix ms or null, `pieces` how many it lists.
 */
export function publishBlocker({ startsAt, endsAt }, pieces, now = Date.now()) {
  if (!pieces) return 'Añada las piezas de la campaña y guárdelas.';
  if (startsAt == null || endsAt == null) return 'Ponga la fecha de inicio y de cierre.';
  if (endsAt <= startsAt) return 'La fecha de cierre debe ser posterior al inicio.';
  if (endsAt <= now) return 'La fecha de cierre ya pasó.';
  return null;
}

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

export const REG_STATUS_LABEL = { new: 'Nuevo', contacted: 'Contactado', closed: 'Cerrado' };

const CAMPAIGN_FIELD = {
  status: 'el estado', heroImage: 'la imagen principal', startsAt: 'la fecha de inicio', endsAt: 'la fecha de cierre',
  title: 'el título', subtitle: 'el subtítulo', intro: 'la introducción', terms: 'los términos', ctaLabel: 'el texto del botón', ctaMessage: 'el mensaje de WhatsApp',
  formEnabled: 'el formulario de registro', formAskEmail: 'pedir correo en el formulario', formAskMessage: 'pedir mensaje en el formulario',
  formHeading: 'el título del formulario', formButton: 'el botón del formulario', formThanks: 'el mensaje de gracias del formulario',
};

/** A history line for a campaign event, in words: "cambió el título (ES)". No names or numbers from a registration ever appear here. */
export function campaignEventText(e) {
  const f = String(e.field || '');
  if (f === 'pieces') return 'cambió las piezas';
  if (f === 'created') return 'creó la campaña';
  if (f === 'registration_status') return `pasó un registro de ${REG_STATUS_LABEL[e.old?.status] || '?'} a ${REG_STATUS_LABEL[e.new?.status] || '?'}`;
  if (f === 'registration_deleted') return 'eliminó un registro';
  if (f === 'image_uploaded') return 'subió una imagen';
  if (f === 'registrations_exported') return `descargó los registros (${e.new?.count ?? 0})`;
  const m = f.match(/^(.*?)(Es|En)$/);
  const base = m && CAMPAIGN_FIELD[m[1]] ? m[1] : f;
  const name = CAMPAIGN_FIELD[base] || f;
  const flag = f === 'formEnabled' ? (e.new ? ': activado' : ': desactivado') : '';
  return `cambió ${name}${m && CAMPAIGN_FIELD[m[1]] ? ` (${m[2] === 'Es' ? 'ES' : 'EN'})` : ''}${flag}`;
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
