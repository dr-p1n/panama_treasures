// Inventory rules, pure (no SQL, no I/O): what a patch may change, who may change it, and whether a
// piece will actually be on the public site. SQL lives in admin-db.js.
import { cleanText, intIn, oneOf, toBool } from './validate.js';
import { MEDIA_BASE } from './uploads.js';
import { brandKey } from './brands.js';

export const STATUSES = ['Available', 'Reserved', 'Sold'];
export const MOVEMENTS = ['Automatic', 'Quartz', 'Mechanic'];

// The importer (scripts/import-catalog-csv.py) silently drops a piece in these cases. The admin shows
// why a saved piece is not on the site instead of leaving it a mystery. test/inventory.test.mjs fails
// if these constants drift from the importer's.
// There is no price ceiling: only a price under PRICE_MIN is dropped (it is almost always a typo).
// Which brands are off the site is no longer a constant: it is the list in D1 (brand_names.enabled = 0, Relojes > Nombres de marcas),
// passed in as `excluded`. DEFAULT_EXCLUDED_BRANDS is only what the list started with, used when D1 cannot be read.
export const PRICE_MIN = 50;
export const DEFAULT_EXCLUDED_BRANDS = ['BULOVA', 'CITIZEN', 'EDOX', 'TISSOT', 'VICTORINOX'];

/** Fields each role may change. Sales marks Sold/Reserved and prices from a phone; the rest is for editors. */
export const SALES_FIELDS = ['status', 'priceUsd', 'hasBox', 'hasPapers'];
export const SPEC_FIELDS = ['brand', 'model', 'reference', 'movement', 'caseSizeMm', 'material'];
export const EDITOR_FIELDS = [...SALES_FIELDS, ...SPEC_FIELDS];
export const fieldsFor = (role) => (role === 'owner' || role === 'editor' ? EDITOR_FIELDS : role === 'sales' ? SALES_FIELDS : []);

// Request field -> D1 column, the name written to item_events.field.
export const COLUMN = {
  status: 'status', priceUsd: 'price_usd', hasBox: 'has_box', hasPapers: 'has_papers',
  brand: 'brand', model: 'model', reference: 'reference', movement: 'movement', caseSizeMm: 'case_size_mm', material: 'material',
};


/**
 * Validate a PATCH body for a role.
 * Returns { d } (clean values for the fields present) or { err: { status, code, fields } }.
 * Unknown fields are a 400; a known field the role may not touch is a 403.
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
  for (const k of ['hasBox', 'hasPapers']) {
    if (k in body) { const v = toBool(body[k]); if (v === undefined) f[k] = 'invalid'; else d[k] = v; }
  }
  if ('brand' in body) { const v = cleanText(body.brand, 60); if (v) d.brand = v; else f.brand = 'required'; }
  if ('model' in body) { const v = cleanText(body.model, 80); if (v) d.model = v; else f.model = 'required'; }
  if ('reference' in body) d.reference = cleanText(body.reference, 40);
  if ('material' in body) d.material = cleanText(body.material, 80);
  if ('movement' in body) { const v = oneOf(body.movement, MOVEMENTS); if (v) d.movement = v; else f.movement = 'invalid'; }
  if ('caseSizeMm' in body) {
    const n = typeof body.caseSizeMm === 'string' ? Number(body.caseSizeMm.replace(',', '.')) : body.caseSizeMm;
    if (typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 100) d.caseSizeMm = Math.round(n * 10) / 10; else f.caseSizeMm = 'invalid';
  }
  if ('expectedUpdatedAt' in body && intIn(body.expectedUpdatedAt, 0, 1e15) === null) f.expectedUpdatedAt = 'invalid';
  if (Object.keys(f).length) return { err: { status: 400, code: 'invalid', fields: f } };
  if (!Object.keys(d).length) return { err: { status: 400, code: 'invalid', fields: { body: 'empty' } } };
  return { d, expectedUpdatedAt: 'expectedUpdatedAt' in body ? intIn(body.expectedUpdatedAt, 0, 1e15) : null };
}

const SITE_IMAGE_EXTS = ['png', 'jpg'];
// Cambie este número si cambian las cabeceras de las fotos del sitio: el navegador y Cloudflare guardan las copias viejas.
const V = '?v=2';

/** Current piece in API shape (camelCase) from a joined D1 row. */
export const toItem = (r) => ({
  id: r.id, slug: r.slug, kind: r.kind, status: r.status, priceUsd: r.price_usd, sortOrder: r.sort_order,
  updatedAt: r.updated_at, createdAt: r.created_at ?? null, soldAt: r.sold_at ?? null,
  brand: r.brand, model: r.model, reference: r.reference || '', movement: r.movement,
  caseSizeMm: r.case_size_mm, hasBox: Boolean(r.has_box), hasPapers: Boolean(r.has_papers), material: r.material || '',
  locationId: r.location_id ?? null, shopCode: r.shop_code || '',   // where it is kept and the shop's own code (storage.js)
  // The photo uploaded from the admin (null until there is one). Pieces imported before the admin existed keep their
  // photo in the site's own files; `siteImage` is where the public site serves it, for a preview only.
  photo: r.photo_key ? { key: r.photo_key, url: `${MEDIA_BASE}/${r.photo_key}`, uploadedAt: r.photo_at } : null,
  // The back of the watch (optional): the second picture of its page. Never needed for the piece to be on the site.
  photoBack: r.photo_back_key ? { key: r.photo_back_key, url: `${MEDIA_BASE}/${r.photo_back_key}`, uploadedAt: r.photo_back_at } : null,
  // The side view and the detail (optional too): shown after the back in the gallery of the piece's page.
  photoSide: r.photo_side_key ? { key: r.photo_side_key, url: `${MEDIA_BASE}/${r.photo_side_key}`, uploadedAt: r.photo_side_at } : null,
  photoDetail: r.photo_detail_key ? { key: r.photo_detail_key, url: `${MEDIA_BASE}/${r.photo_detail_key}`, uploadedAt: r.photo_detail_at } : null,
  siteImage: `https://panamatreasures.com/images/watches/catalog/${r.slug}.png${V}`,
  // The importer keeps a site photo as .png or .jpg (16 old pieces are .jpg), so a preview has to try both, for each side.
  siteImages: SITE_IMAGE_EXTS.map((e) => `https://panamatreasures.com/images/watches/catalog/${r.slug}.${e}${V}`),
  siteImageBack: `https://panamatreasures.com/images/watches/catalog/${r.slug}.back.png${V}`,
  siteImagesBack: SITE_IMAGE_EXTS.map((e) => `https://panamatreasures.com/images/watches/catalog/${r.slug}.back.${e}${V}`),
  siteImagesSide: SITE_IMAGE_EXTS.map((e) => `https://panamatreasures.com/images/watches/catalog/${r.slug}.side.${e}${V}`),
  siteImagesDetail: SITE_IMAGE_EXTS.map((e) => `https://panamatreasures.com/images/watches/catalog/${r.slug}.detail.${e}${V}`),
});

/** The importer's slug for a piece: kebab(brand)-kebab(model)-kebab(reference), empty parts dropped. */
export const kebab = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
export const slugFor = ({ brand, model, reference }) => [kebab(brand), kebab(model), kebab(reference)].filter(Boolean).join('-');

/**
 * Validate the body of "Nueva pieza". Owner and editor only (sales never adds pieces).
 * Returns { d } (clean values, slug included) or { err: { status, code, fields } }.
 * Price, brand and model are required; everything else has the importer's own defaults.
 */
export function parseNewItem(body, role) {
  if (role !== 'owner' && role !== 'editor') return { err: { status: 403, code: 'forbidden_role', fields: {} } };
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { err: { status: 400, code: 'invalid', fields: { body: 'object' } } };
  const known = ['brand', 'model', 'reference', 'movement', 'caseSizeMm', 'hasBox', 'hasPapers', 'priceUsd', 'status', 'material'];
  const unknown = Object.keys(body).filter((k) => !known.includes(k));
  if (unknown.length) return { err: { status: 400, code: 'invalid', fields: Object.fromEntries(unknown.map((k) => [k, 'unknown'])) } };
  const d = {};
  const f = {};
  const brand = cleanText(body.brand, 60); if (brand) d.brand = brand; else f.brand = 'required';
  const model = cleanText(body.model, 80); if (model) d.model = model; else f.model = 'required';
  d.reference = cleanText(body.reference, 40);
  d.material = cleanText(body.material, 80);
  const price = intIn(body.priceUsd, 0, 10_000_000); if (price !== null) d.priceUsd = price; else f.priceUsd = 'invalid';
  if ('movement' in body && body.movement !== '' && body.movement != null) {
    const v = oneOf(body.movement, MOVEMENTS); if (v) d.movement = v; else f.movement = 'invalid';
  } else d.movement = 'Automatic';
  if ('status' in body && body.status != null && body.status !== '') {
    const v = oneOf(body.status, STATUSES); if (v) d.status = v; else f.status = 'invalid';
  } else d.status = 'Available';
  d.caseSizeMm = 0;
  if ('caseSizeMm' in body && body.caseSizeMm !== '' && body.caseSizeMm != null) {
    const n = typeof body.caseSizeMm === 'string' ? Number(body.caseSizeMm.replace(',', '.')) : body.caseSizeMm;
    if (typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 100) d.caseSizeMm = Math.round(n * 10) / 10; else f.caseSizeMm = 'invalid';
  }
  for (const k of ['hasBox', 'hasPapers']) {
    if (k in body) { const v = toBool(body[k]); if (v === undefined) f[k] = 'invalid'; else d[k] = v; } else d[k] = false;
  }
  if (Object.keys(f).length) return { err: { status: 400, code: 'invalid', fields: f } };
  d.slug = slugFor(d);
  if (!d.slug) return { err: { status: 400, code: 'invalid', fields: { model: 'required' } } };
  return { d };
}

/** Changes a validated patch makes to `item`: [{ field (request name), column, old, new }]. No-ops are dropped. */
export function diff(item, d) {
  const out = [];
  for (const [field, value] of Object.entries(d)) {
    if (item[field] !== value) out.push({ field, column: COLUMN[field], old: item[field], new: value });
  }
  return out;
}

/** What goes into item_events.old_value / new_value: text, booleans as 1/0. */
export const eventValue = (v) => (v === true ? '1' : v === false ? '0' : v == null ? null : String(v));

/**
 * Hard-rule warnings for a piece (shown after saving, never blocking). Codes; the client words them in Spanish.
 */
export function warningsFor(item, excluded) {
  return localReasons(item, excluded).map((r) => `off_site:${r}`);
}

/** Why the importer would drop this piece, from what the Worker can see. `excluded` is the Set of switched-off brand keys (see brandKey). */
export function localReasons(item, excluded = new Set(DEFAULT_EXCLUDED_BRANDS)) {
  const r = [];
  if (!String(item.model || '').trim()) r.push('no_model');
  if (excluded.has(brandKey(item.brand))) r.push('excluded_brand');
  if (item.priceUsd < PRICE_MIN) r.push('price_out_of_range');
  return r;
}

/**
 * Is the piece on the public site?
 *   live     in the published snapshot, identical to D1
 *   pending  D1 differs from what was published (or the piece is new): the next publish will carry it
 *   off      the importer will not publish it; `reasons` says why (no_photo is inferred: the piece is
 *            old, passes every other rule, and is missing from the snapshot)
 *   unknown  no publish has been recorded yet, so nothing can be said
 * `published` is meta.published_state (slug -> {s,p,b,a}) or null; `lastPublishedAt` is unix ms or null.
 */
export function onSite(item, published, lastPublishedAt, excluded) {
  const reasons = localReasons(item, excluded);
  if (reasons.length) return { state: 'off', reasons };
  if (!published) return { state: 'unknown' };
  const p = published[item.slug];
  if (p) {
    const same = p.s === item.status && p.p === item.priceUsd && p.b === item.hasBox && p.a === item.hasPapers;
    return { state: same ? 'live' : 'pending' };
  }
  // New and not on the site yet: it goes live with the next publish only if it has a real photo (the importer drops a piece without one).
  if (item.photo === null && item.createdAt != null && lastPublishedAt != null && item.createdAt > lastPublishedAt) return { state: 'off', reasons: ['no_photo'] };
  if (lastPublishedAt == null || item.updatedAt > lastPublishedAt) return { state: 'pending', isNew: true };
  return { state: 'off', reasons: [item.status === 'Available' ? 'no_photo' : 'not_published'] };
}
