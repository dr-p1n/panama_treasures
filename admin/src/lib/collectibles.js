// Collectibles rules, pure (no SQL, no I/O): what a patch may change, who may change it, how a new piece is validated.
// The third catalog (watches: inventory.js, jewelry and gems: jewelry.js); nothing here touches them. SQL lives in admin-db.js.
// A piece is an `items` row with kind 'jewelry' and an id `pc-NNN`, told apart by its collectible_specs row (migration 0018).
import { cleanText, intIn, oneOf, toBool } from './validate.js';
import { MEDIA_BASE } from './uploads.js';
import { STATUSES } from './inventory.js';

export const CATEGORIES = ['coin', 'card', 'figure', 'art'];
/** Spanish label of each category, as the panel words it. */
export const CATEGORY_LABEL = { coin: 'Monedas y billetes', card: 'Cartas y tarjetas', figure: 'Figuras y juguetes', art: 'Arte y memorabilia' };
export const CONDITIONS = ['new', 'excellent', 'good', 'fair'];
export const CONDITION_LABEL = { new: 'Nuevo', excellent: 'Excelente', good: 'Buen estado', fair: 'Regular' };
export const PREFIX = 'pc';
export const ID_RE = /^pc-\d{3,}$/;

export const SALES_FIELDS = ['status', 'priceUsd', 'hasBox', 'hasCertificate'];
export const SPEC_FIELDS = ['category', 'titleEs', 'titleEn', 'reference', 'material', 'weightG', 'yearText', 'condition'];
export const EDITOR_FIELDS = [...SALES_FIELDS, ...SPEC_FIELDS];
export const fieldsFor = (role) => (role === 'owner' || role === 'editor' ? EDITOR_FIELDS : role === 'sales' ? SALES_FIELDS : []);

// Request field -> D1 column, the name written to item_events.field.
export const COLUMN = {
  status: 'status', priceUsd: 'price_usd', hasBox: 'has_box', hasCertificate: 'has_certificate',
  category: 'category', titleEs: 'title_es', titleEn: 'title_en', reference: 'reference', material: 'material', weightG: 'weight_g',
  yearText: 'year_text', condition: 'condition',
};

const weight = (v) => {
  const n = typeof v === 'string' ? Number(v.replace(',', '.')) : v;
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 100000 ? Math.round(n * 100) / 100 : null;
};

/**
 * Validate a PATCH body for a role. Returns { d, expectedUpdatedAt } or { err: { status, code, fields } }.
 * Same shape as jewelry.js parsePatch: sales may change status, price, box and certificate; owner and editor the rest.
 */
export function parsePatch(body, role) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { err: { status: 400, code: 'invalid', fields: { body: 'object' } } };
  const allowed = fieldsFor(role);
  const unknown = Object.keys(body).filter((k) => k !== 'expectedUpdatedAt' && !EDITOR_FIELDS.includes(k));
  if (unknown.length) return { err: { status: 400, code: 'invalid', fields: Object.fromEntries(unknown.map((k) => [k, 'unknown'])) } };
  const denied = Object.keys(body).filter((k) => EDITOR_FIELDS.includes(k) && !allowed.includes(k));
  if (denied.length) return { err: { status: 403, code: 'forbidden_field', fields: Object.fromEntries(denied.map((k) => [k, 'forbidden'])) } };

  const d = {};
  const f = {};
  if ('status' in body) { const v = oneOf(body.status, STATUSES); if (v) d.status = v; else f.status = 'invalid'; }
  if ('priceUsd' in body) { const v = intIn(body.priceUsd, 0, 10_000_000); if (v !== null) d.priceUsd = v; else f.priceUsd = 'invalid'; }
  for (const k of ['hasBox', 'hasCertificate']) {
    if (k in body) { const v = toBool(body[k]); if (v === undefined) f[k] = 'invalid'; else d[k] = v; }
  }
  if ('category' in body) { const v = oneOf(body.category, CATEGORIES); if (v) d.category = v; else f.category = 'invalid'; }
  if ('condition' in body) { const v = oneOf(body.condition, CONDITIONS); if (v) d.condition = v; else f.condition = 'invalid'; }
  if ('titleEs' in body) { const v = cleanText(body.titleEs, 100); if (v) d.titleEs = v; else f.titleEs = 'required'; }
  if ('titleEn' in body) d.titleEn = cleanText(body.titleEn, 100);
  if ('reference' in body) d.reference = cleanText(body.reference, 40);
  if ('material' in body) d.material = cleanText(body.material, 80);
  if ('yearText' in body) d.yearText = cleanText(body.yearText, 40);
  if ('weightG' in body) { const v = weight(body.weightG); if (v !== null) d.weightG = v; else f.weightG = 'invalid'; }
  if ('expectedUpdatedAt' in body && intIn(body.expectedUpdatedAt, 0, 1e15) === null) f.expectedUpdatedAt = 'invalid';
  if (Object.keys(f).length) return { err: { status: 400, code: 'invalid', fields: f } };
  if (!Object.keys(d).length) return { err: { status: 400, code: 'invalid', fields: { body: 'empty' } } };
  return { d, expectedUpdatedAt: 'expectedUpdatedAt' in body ? intIn(body.expectedUpdatedAt, 0, 1e15) : null };
}

/** Current piece in API shape (camelCase) from a joined D1 row. */
export const toCollectible = (r) => ({
  id: r.id, slug: r.slug, kind: r.kind, status: r.status, priceUsd: r.price_usd, sortOrder: r.sort_order,
  updatedAt: r.updated_at, createdAt: r.created_at ?? null, soldAt: r.sold_at ?? null,
  category: r.category, titleEs: r.title_es, titleEn: r.title_en || '', reference: r.reference || '', material: r.material || '',
  weightG: r.weight_g, yearText: r.year_text || '', condition: r.condition || 'good', hasCertificate: Boolean(r.has_certificate), hasBox: Boolean(r.has_box),
  photo: r.photo_key ? { key: r.photo_key, url: `${MEDIA_BASE}/${r.photo_key}`, uploadedAt: r.photo_at } : null,
});

const kebab = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
/** The piece's slug: category, Spanish title, reference; empty parts dropped. Unique across the whole catalog (items.slug). */
export const slugFor = ({ category, titleEs, reference }) => [kebab(category), kebab(titleEs), kebab(reference)].filter(Boolean).join('-');

/**
 * Validate the body of "Nuevo coleccionable". Owner and editor may add; the route decides where it lands (an owner's goes straight into
 * the catalog, an editor's waits in the approval queue, table collectible_drafts). Sales never adds pieces.
 * Category, Spanish title and price are required; the rest has defaults. Returns { d } (slug included) or { err }.
 */
export function parseNewCollectible(body, role) {
  if (role !== 'owner' && role !== 'editor') return { err: { status: 403, code: 'forbidden_role', fields: {} } };
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { err: { status: 400, code: 'invalid', fields: { body: 'object' } } };
  const known = ['category', 'titleEs', 'titleEn', 'reference', 'material', 'weightG', 'yearText', 'condition', 'hasBox', 'hasCertificate', 'priceUsd', 'status'];
  const unknown = Object.keys(body).filter((k) => !known.includes(k));
  if (unknown.length) return { err: { status: 400, code: 'invalid', fields: Object.fromEntries(unknown.map((k) => [k, 'unknown'])) } };
  const d = {};
  const f = {};
  const category = oneOf(body.category, CATEGORIES); if (category) d.category = category; else f.category = 'invalid';
  const titleEs = cleanText(body.titleEs, 100); if (titleEs) d.titleEs = titleEs; else f.titleEs = 'required';
  d.titleEn = cleanText(body.titleEn, 100);
  d.reference = cleanText(body.reference, 40);
  d.material = cleanText(body.material, 80);
  d.yearText = cleanText(body.yearText, 40);
  d.condition = 'good';
  if ('condition' in body && body.condition != null && body.condition !== '') { const v = oneOf(body.condition, CONDITIONS); if (v) d.condition = v; else f.condition = 'invalid'; }
  const price = intIn(body.priceUsd, 0, 10_000_000); if (price !== null) d.priceUsd = price; else f.priceUsd = 'invalid';
  if ('status' in body && body.status != null && body.status !== '') {
    const v = oneOf(body.status, STATUSES); if (v) d.status = v; else f.status = 'invalid';
  } else d.status = 'Available';
  d.weightG = 0;
  if ('weightG' in body && body.weightG !== '' && body.weightG != null) { const v = weight(body.weightG); if (v !== null) d.weightG = v; else f.weightG = 'invalid'; }
  for (const k of ['hasBox', 'hasCertificate']) {
    if (k in body) { const v = toBool(body[k]); if (v === undefined) f[k] = 'invalid'; else d[k] = v; } else d[k] = false;
  }
  if (Object.keys(f).length) return { err: { status: 400, code: 'invalid', fields: f } };
  d.slug = slugFor(d);
  if (!d.slug) return { err: { status: 400, code: 'invalid', fields: { titleEs: 'required' } } };
  return { d };
}

/** Changes a validated patch makes to `item`: [{ field, column, old, new }]. No-ops are dropped. */
export function diff(item, d) {
  const out = [];
  for (const [field, value] of Object.entries(d)) {
    if (item[field] !== value) out.push({ field, column: COLUMN[field], old: item[field], new: value });
  }
  return out;
}

/** Warnings shown after saving, never blocking. None: collectibles have no public site yet, so no rule can keep a piece off it. */
export const warningsFor = () => [];
