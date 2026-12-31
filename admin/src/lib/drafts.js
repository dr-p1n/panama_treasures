// The approval queue for new catalog pieces (table catalog_drafts, migration 0011). Pure rules, no SQL, no I/O.
// A piece enters the catalog in two steps: it is SUBMITTED (a manual "Nueva pieza" from an editor, or a CSV / Excel import from
// anyone who may add pieces) and an owner APPROVES it. Only approval writes `items`, so nothing pending can reach the site.
import { cleanText } from './validate.js';
import { localReasons, parseNewItem } from './inventory.js';
import { MEDIA_BASE } from './uploads.js';

export const MAX_ROWS = 300;               // rows per request; an import bigger than this is sent in parts
export const MAX_APPROVE = 100;            // drafts decided in one call
export const MAX_DRAFT_BODY = 512 * 1024;  // JSON body cap for the batch route (the shared cap is 16 KB)
export const DRAFT_STATUSES = ['pending', 'approved', 'rejected', 'withdrawn'];
export const SOURCES = ['manual', 'import'];

/** Roles that may put a piece in the queue. Sales never adds pieces. */
export const canSubmit = (role) => role === 'owner' || role === 'editor';
/** Roles that may approve or reject. */
export const canDecide = (role) => role === 'owner';

/**
 * Validate the body of POST /admin/api/drafts.
 *   { source: 'manual' | 'import', batchLabel?: file name, autoApprove?: boolean (owner only), rows: [ <Nueva pieza fields> ] }
 * Returns { source, label, autoApprove, rows: [{ index, d } | { index, error: { code, fields } }] } or { err: { status, code, fields } }.
 * `index` is the 1-based position in the request, so a file row can be named in the answer. Rows are validated one by one: a bad row
 * never blocks the good ones, and a slug repeated inside the same request is reported (`duplicate_in_file`), never silently merged.
 */
export function parseDraftBatch(body, role) {
  if (!canSubmit(role)) return { err: { status: 403, code: 'forbidden_role', fields: {} } };
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { err: { status: 400, code: 'invalid', fields: { body: 'object' } } };
  const unknown = Object.keys(body).filter((k) => !['source', 'batchLabel', 'autoApprove', 'rows'].includes(k));
  if (unknown.length) return { err: { status: 400, code: 'invalid', fields: Object.fromEntries(unknown.map((k) => [k, 'unknown'])) } };
  const source = SOURCES.includes(body.source) ? body.source : null;
  if (!source) return { err: { status: 400, code: 'invalid', fields: { source: 'invalid' } } };
  if (!Array.isArray(body.rows) || !body.rows.length) return { err: { status: 400, code: 'invalid', fields: { rows: 'empty' } } };
  if (body.rows.length > MAX_ROWS) return { err: { status: 413, code: 'too_many_rows', fields: { rows: String(MAX_ROWS) } } };
  if (source === 'manual' && body.rows.length !== 1) return { err: { status: 400, code: 'invalid', fields: { rows: 'one' } } };
  const autoApprove = body.autoApprove === true;
  if (autoApprove && !canDecide(role)) return { err: { status: 403, code: 'forbidden_role', fields: { autoApprove: 'owner' } } };
  if ('autoApprove' in body && typeof body.autoApprove !== 'boolean') return { err: { status: 400, code: 'invalid', fields: { autoApprove: 'invalid' } } };

  const seen = new Set();
  const rows = body.rows.map((raw, i) => {
    const index = i + 1;
    const p = parseNewItem(raw, 'editor'); // the same rules as "Nueva pieza"; `editor` only passes the role gate, the real role was checked above
    if (p.err) return { index, error: { code: p.err.code, fields: p.err.fields } };
    if (seen.has(p.d.slug)) return { index, error: { code: 'duplicate_in_file', fields: { reference: 'duplicate' } } };
    seen.add(p.d.slug);
    return { index, d: p.d };
  });
  return { source, label: cleanText(body.batchLabel, 120), autoApprove, rows };
}

/** One draft in API shape (camelCase) from a catalog_drafts row. */
export const presentDraft = (r, excluded) => {
  const piece = { brand: r.brand, model: r.model, priceUsd: r.price_usd };
  return {
    id: r.id, status: r.status, source: r.source, batch: r.batch, batchLabel: r.batch_label, slug: r.slug,
    brand: r.brand, model: r.model, reference: r.reference || '', movement: r.movement, caseSizeMm: r.case_size_mm,
    hasBox: Boolean(r.has_box), hasPapers: Boolean(r.has_papers), material: r.material || '', priceUsd: r.price_usd, itemStatus: r.item_status,
    photo: r.photo_key ? { key: r.photo_key, url: `${MEDIA_BASE}/${r.photo_key}` } : null,
    photoBack: r.photo_back_key ? { key: r.photo_back_key, url: `${MEDIA_BASE}/${r.photo_back_key}` } : null,
    photoSide: r.photo_side_key ? { key: r.photo_side_key, url: `${MEDIA_BASE}/${r.photo_side_key}` } : null,
    photoDetail: r.photo_detail_key ? { key: r.photo_detail_key, url: `${MEDIA_BASE}/${r.photo_detail_key}` } : null,
    submittedBy: r.submitted_by, submittedAt: r.submitted_at, decidedBy: r.decided_by ?? null, decidedAt: r.decided_at ?? null,
    rejectReason: r.reject_reason || '', itemId: r.item_id ?? null,
    // The same hard rules as a saved piece: shown, never blocking (the owner decides).
    warnings: localReasons(piece, excluded).map((w) => `off_site:${w}`),
  };
};

/** A draft row as the validated piece fields `createWatch` takes. */
export const draftToPiece = (r) => ({
  slug: r.slug, brand: r.brand, model: r.model, reference: r.reference || '', movement: r.movement, caseSizeMm: r.case_size_mm,
  hasBox: Boolean(r.has_box), hasPapers: Boolean(r.has_papers), material: r.material || '', priceUsd: r.price_usd, status: r.item_status,
});

/** The ids of a decide request ({ ids: [1, 2] }), or null when it is not a list of 1..MAX_APPROVE positive integers. */
export function parseIds(body) {
  const ids = body && Array.isArray(body.ids) ? body.ids : null;
  if (!ids || !ids.length || ids.length > MAX_APPROVE) return null;
  const out = [];
  for (const v of ids) {
    if (!Number.isInteger(v) || v < 1 || v > 1e12) return null;
    if (!out.includes(v)) out.push(v);
  }
  return out;
}
