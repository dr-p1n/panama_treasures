// The approval queue for new collectibles (table collectible_drafts, migration 0035). Pure rules, no SQL, no I/O.
// The twin of jewelry-drafts.js, kept apart on purpose: its own table, its own routes, its own screen. A piece enters the third
// catalog in two steps: it is SUBMITTED (a manual "Nuevo coleccionable" from an editor, or a CSV / Excel import from anyone who may add
// pieces) and an owner APPROVES it. Only approval writes `items` and `collectible_specs`, so nothing pending can reach the site.
import { cleanText } from './validate.js';
import { parseNewCollectible } from './collectibles.js';
import { MEDIA_BASE } from './uploads.js';
import { MAX_ROWS, MAX_APPROVE, MAX_DRAFT_BODY, DRAFT_STATUSES, SOURCES, canSubmit, canDecide, parseIds } from './drafts.js';

// The limits, the roles and the id-list rule are the same as the watch queue's: one definition, not two that can drift apart.
export { MAX_ROWS, MAX_APPROVE, MAX_DRAFT_BODY, DRAFT_STATUSES, SOURCES, canSubmit, canDecide, parseIds };

/**
 * Validate the body of POST /admin/api/collectible-drafts.
 *   { source: 'manual' | 'import', batchLabel?: file name, autoApprove?: boolean (owner only), rows: [ <Nuevo coleccionable fields> ] }
 * Returns { source, label, autoApprove, rows: [{ index, d } | { index, error: { code, fields } }] } or { err: { status, code, fields } }.
 * `index` is the 1-based position in the request, so a file row can be named in the answer. Rows are validated one by one: a bad row
 * never blocks the good ones. Several units of one coin are normal (the slug gets -2, -3 later), but the same certificate or the same
 * internal code twice inside the request is reported (`duplicate_in_file`), never silently merged.
 */
export function parseCollectibleBatch(body, role) {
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

  const certs = new Set();
  const codes = new Set();
  const rows = body.rows.map((raw, i) => {
    const index = i + 1;
    const p = parseNewCollectible(raw, 'editor'); // the same rules as "Nuevo coleccionable"; the role was checked above
    if (p.err) return { index, error: { code: p.err.code, fields: p.err.fields } };
    const cert = p.d.certNumber ? `${p.d.grader}|${p.d.certNumber}` : null;
    if (cert && certs.has(cert)) return { index, error: { code: 'duplicate_in_file', fields: { certNumber: 'duplicate' } } };
    if (p.d.internalCode && codes.has(p.d.internalCode)) return { index, error: { code: 'duplicate_in_file', fields: { internalCode: 'duplicate' } } };
    if (cert) certs.add(cert);
    if (p.d.internalCode) codes.add(p.d.internalCode);
    return { index, d: p.d };
  });
  return { source, label: cleanText(body.batchLabel, 120), autoApprove, rows };
}

/** One draft in API shape (camelCase) from a collectible_drafts row; the piece's data comes out of its JSON payload. */
export function presentCollectibleDraft(r) {
  let p = {};
  try { p = JSON.parse(r.payload || '{}'); } catch { p = {}; }
  return {
    id: r.id, status: r.status, source: r.source, batch: r.batch, batchLabel: r.batch_label, slug: r.slug,
    category: r.category, titleEs: r.title_es, titleEn: p.titleEn || '', issuerCountry: p.issuerCountry || '', denomination: p.denomination || '',
    year: p.year || '', mintMark: p.mintMark || '', catalogRef: p.catalogRef || '', material: p.material || '', fineness: p.fineness ?? null,
    weightG: p.weightG || 0, diameterMm: p.diameterMm || 0, grader: p.grader || 'none', grade: p.grade || '', certNumber: p.certNumber || '', internalCode: p.internalCode ?? null,
    priceUsd: r.price_usd, itemStatus: r.item_status,
    photo: r.photo_key ? { key: r.photo_key, url: `${MEDIA_BASE}/${r.photo_key}` } : null,
    submittedBy: r.submitted_by, submittedAt: r.submitted_at, decidedBy: r.decided_by ?? null, decidedAt: r.decided_at ?? null,
    rejectReason: r.reject_reason || '', itemId: r.item_id ?? null,
  };
}
