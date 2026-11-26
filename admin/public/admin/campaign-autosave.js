// Campañas: emergency copy of what is being typed. Every few seconds the editor leaves a copy of the unsaved form and of the
// unsaved piece prices in this browser's storage, so a power cut, a crashed tab or a closed laptop does not lose an afternoon of
// prices. It is a recovery copy only: nothing reaches the server or the site until "Guardar campaña" / "Guardar piezas".
// Pure and DOM-free (the storage is passed in) so the node tests can drive it. Every call is wrapped: storage can be blocked
// or full, and the editor must work the same without it.

const PREFIX = 'pt-admin:campaign-draft:';
export const DRAFT_TTL_MS = 14 * 24 * 60 * 60 * 1000; // an old copy is more likely to be wrong than useful
const MAX_BYTES = 400_000;

/** localStorage when it works, else null (private window, blocked site data). */
export function browserStore() {
  try {
    const s = globalThis.localStorage;
    if (!s) return null;
    s.setItem(`${PREFIX}probe`, '1');
    s.removeItem(`${PREFIX}probe`);
    return s;
  } catch { return null; }
}

const keyOf = (id) => `${PREFIX}${id}`;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function readRaw(store, id, now) {
  try {
    const raw = store?.getItem(keyOf(id));
    if (!raw) return null;
    const d = JSON.parse(raw);
    if (!isObj(d) || d.v !== 1 || !Number.isFinite(d.savedAt)) return null;
    if (now - d.savedAt > DRAFT_TTL_MS) { store.removeItem(keyOf(id)); return null; }
    const form = isObj(d.form) ? d.form : null;
    const pieces = Array.isArray(d.pieces) && d.pieces.every((r) => isObj(r) && typeof r.itemId === 'string') ? d.pieces : null;
    if (!form && !pieces) return null;
    return { savedAt: d.savedAt, baseUpdatedAt: Number.isFinite(d.baseUpdatedAt) ? d.baseUpdatedAt : null, form, pieces };
  } catch { return null; }
}

/** The copy left for one campaign, or null. */
export const loadDraft = (store, id, now = Date.now()) => readRaw(store, String(id), now);

/**
 * Leave a copy. `parts` = { form, pieces } where a part that is `null` (or absent) means "nothing unsaved there". When neither
 * part has anything, the copy is removed. Returns true when something is stored.
 */
export function saveDraft(store, id, { baseUpdatedAt, form = null, pieces = null }, now = Date.now()) {
  try {
    if (!store) return false;
    if (!isObj(form) && !Array.isArray(pieces)) { store.removeItem(keyOf(id)); return false; } // an empty list of pieces is a real change (all removed)
    const text = JSON.stringify({ v: 1, savedAt: now, baseUpdatedAt: baseUpdatedAt ?? null, form: form ?? null, pieces: pieces ?? null });
    if (text.length > MAX_BYTES) return false;
    store.setItem(keyOf(id), text);
    return true;
  } catch { return false; }
}

export function clearDraft(store, id) {
  try { store?.removeItem(keyOf(id)); } catch { /* nothing to clear */ }
}

/** Drop one part after it was saved on the server; the other part (if any) stays. */
export function clearPart(store, id, part, now = Date.now()) {
  const d = loadDraft(store, id, now);
  if (!d) return;
  const next = { baseUpdatedAt: d.baseUpdatedAt, form: d.form, pieces: d.pieces, [part]: null };
  if (!next.form && !next.pieces) clearDraft(store, id);
  else saveDraft(store, id, next, d.savedAt);
}

/** Every campaign that has an unsaved copy in this browser: [{ id, savedAt }], newest first. */
export function listDrafts(store, now = Date.now()) {
  const out = [];
  try {
    if (!store) return out;
    const ids = [];
    for (let i = 0; i < store.length; i += 1) {
      const k = store.key(i);
      if (k && k.startsWith(PREFIX) && k !== `${PREFIX}probe`) ids.push(k.slice(PREFIX.length));
    }
    for (const id of ids) {
      const d = readRaw(store, id, now);
      if (d) out.push({ id, savedAt: d.savedAt });
    }
  } catch { /* an unreadable store lists nothing */ }
  return out.sort((a, b) => b.savedAt - a.savedAt);
}

/** True when two JSON-able values hold the same data (key order does not matter). */
export function sameData(a, b) {
  const norm = (v) => (Array.isArray(v) ? v.map(norm) : isObj(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, norm(v[k])])) : v);
  return JSON.stringify(norm(a)) === JSON.stringify(norm(b));
}

/**
 * What the copy still has to offer against what the server holds now: a part identical to the saved one is dropped, so the
 * person is never asked to restore something that is already saved.
 */
export function usefulDraft(draft, savedForm, savedPieces) {
  if (!draft) return null;
  const form = draft.form && !sameData(draft.form, savedForm) ? draft.form : null;
  const keep = (r) => ({ itemId: r.itemId, priceUsd: r.priceUsd ?? null, wasPriceUsd: r.wasPriceUsd ?? null });
  const pieces = draft.pieces && !sameData(draft.pieces.map(keep), savedPieces.map(keep)) ? draft.pieces : null;
  return form || pieces ? { ...draft, form, pieces } : null;
}
