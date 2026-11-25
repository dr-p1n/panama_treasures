// The approval queue for new jewelry and gems (table jewelry_drafts, migration 0014). Pure rules, no SQL, no I/O.
// The twin of drafts.js (watches), kept apart on purpose: its own table, its own routes, its own screen. A piece enters the second
// catalog in two steps: it is SUBMITTED (a manual "Nueva joya" from an editor, or a CSV / Excel import from anyone who may add pieces)
// and an owner APPROVES it. Only approval writes `items` and `jewelry_specs`, so nothing pending can reach the site.
import { cleanText } from './validate.js';
import { kindOf, parseNewJewel } from './jewelry.js';
import { MEDIA_BASE } from './uploads.js';
import { MAX_ROWS, MAX_APPROVE, MAX_DRAFT_BODY, DRAFT_STATUSES, SOURCES, canSubmit, canDecide, parseIds } from './drafts.js';

// The limits, the roles and the id-list rule are the same as the watch queue's: one definition, not two that can drift apart.
export { MAX_ROWS, MAX_APPROVE, MAX_DRAFT_BODY, DRAFT_STATUSES, SOURCES, canSubmit, canDecide, parseIds };

/** The two queues: jewelry (every category but gem) and gems. Same table, two screens. */
export const QUEUES = ['jewelry', 'gem'];

/**
 * Validate the body of POST /admin/api/jewelry-drafts.
 *   { source: 'manual' | 'import', batchLabel?: file name, autoApprove?: boolean (owner only), kind?: 'jewelry' | 'gem', rows: [ <Nueva joya fields> ] }
 * `kind` names the screen the rows come from (Joyas por aprobar or Gemas por aprobar): a row of the other kind is reported (`wrong_kind`) and left out.
 * Returns { source, label, autoApprove, rows: [{ index, d } | { index, error: { code, fields } }] } or { err: { status, code, fields } }.
 * `index` is the 1-based position in the request, so a file row can be named in the answer. Rows are validated one by one: a bad row
 * never blocks the good ones, and a slug repeated inside the same request is reported (`duplicate_in_file`), never silently merged.
 */
export function parseJewelryBatch(body, role) {
  if (!canSubmit(role)) return { err: { status: 403, code: 'forbidden_role', fields: {} } };
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { err: { status: 400, code: 'invalid', fields: { body: 'object' } } };
  const unknown = Object.keys(body).filter((k) => !['source', 'batchLabel', 'autoApprove', 'rows', 'kind'].includes(k));
  if (unknown.length) return { err: { status: 400, code: 'invalid', fields: Object.fromEntries(unknown.map((k) => [k, 'unknown'])) } };
  const source = SOURCES.includes(body.source) ? body.source : null;
  if (!source) return { err: { status: 400, code: 'invalid', fields: { source: 'invalid' } } };
  if (!Array.isArray(body.rows) || !body.rows.length) return { err: { status: 400, code: 'invalid', fields: { rows: 'empty' } } };
  if (body.rows.length > MAX_ROWS) return { err: { status: 413, code: 'too_many_rows', fields: { rows: String(MAX_ROWS) } } };
  if (source === 'manual' && body.rows.length !== 1) return { err: { status: 400, code: 'invalid', fields: { rows: 'one' } } };
  if ('kind' in body && !QUEUES.includes(body.kind)) return { err: { status: 400, code: 'invalid', fields: { kind: 'invalid' } } };
  const autoApprove = body.autoApprove === true;
  if (autoApprove && !canDecide(role)) return { err: { status: 403, code: 'forbidden_role', fields: { autoApprove: 'owner' } } };
  if ('autoApprove' in body && typeof body.autoApprove !== 'boolean') return { err: { status: 400, code: 'invalid', fields: { autoApprove: 'invalid' } } };

  const seen = new Set();
  const rows = body.rows.map((raw, i) => {
    const index = i + 1;
    const p = parseNewJewel(raw, 'editor'); // the same rules as "Nueva joya"; the role was checked above
    if (p.err) return { index, error: { code: p.err.code, fields: p.err.fields } };
    if (seen.has(p.d.slug)) return { index, error: { code: 'duplicate_in_file', fields: { reference: 'duplicate' } } };
    if (body.kind && kindOf(p.d.category) !== body.kind) return { index, error: { code: 'invalid', fields: { category: `wrong_kind_${body.kind}` } } };
    seen.add(p.d.slug);
    return { index, d: p.d };
  });
  return { source, label: cleanText(body.batchLabel, 120), autoApprove, rows };
}

/** One draft in API shape (camelCase) from a jewelry_drafts row. */
export const presentJewelDraft = (r) => ({
  id: r.id, status: r.status, source: r.source, batch: r.batch, batchLabel: r.batch_label, slug: r.slug,
  category: r.category, titleEs: r.title_es, titleEn: r.title_en || '', reference: r.reference || '', material: r.material || '',
  weightG: r.weight_g, stones: r.stones || '', hasCertificate: Boolean(r.has_certificate), hasBox: Boolean(r.has_box),
  priceUsd: r.price_usd, itemStatus: r.item_status,
  photo: r.photo_key ? { key: r.photo_key, url: `${MEDIA_BASE}/${r.photo_key}` } : null,
  submittedBy: r.submitted_by, submittedAt: r.submitted_at, decidedBy: r.decided_by ?? null, decidedAt: r.decided_at ?? null,
  rejectReason: r.reject_reason || '', itemId: r.item_id ?? null,
});

/** A draft row as the validated piece fields `createJewel` takes. */
export const draftToJewel = (r) => ({
  slug: r.slug, category: r.category, titleEs: r.title_es, titleEn: r.title_en || '', reference: r.reference || '', material: r.material || '',
  weightG: r.weight_g, stones: r.stones || '', hasCertificate: Boolean(r.has_certificate), hasBox: Boolean(r.has_box), priceUsd: r.price_usd, status: r.item_status,
});
