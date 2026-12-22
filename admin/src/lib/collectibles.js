// Collectibles rules, pure (no SQL, no I/O): the fixed lists, what a patch may change, who may change it, how a new piece is validated.
// The third catalog (watches: inventory.js, jewelry and gems: jewelry.js); nothing here touches them. SQL lives in admin-db.js.
// A piece is an `items` row with kind 'jewelry', line 'collectible' and an id `pc-NNN`, plus its collectible_specs row (migration 0035).
// One row = one physical piece (a coin in its slab, with its certificate). Grader, grade and fineness are FIXED LISTS checked here, not by a
// CHECK in D1 (the grader CHECK went away in migration 0036), so a list can change without a migration.
import { cleanText, intIn, oneOf, toBool } from './validate.js';
import { MEDIA_BASE } from './uploads.js';
import { STATUSES } from './inventory.js';

export const CATEGORIES = ['coin', 'banknote', 'medal'];
export const CATEGORY_LABEL = { coin: 'Moneda', banknote: 'Billete', medal: 'Medalla' };
export const CATEGORY_PLURAL = { coin: 'Monedas', banknote: 'Billetes', medal: 'Medallas' };
export const GRADERS = ['none', 'PCGS', 'NGC', 'PMG', 'other'];
export const GRADER_LABEL = { none: 'Sin certificado', PCGS: 'PCGS', NGC: 'NGC', PMG: 'PMG', other: 'Otro' };
export const PREFIX = 'pc';
export const ID_RE = /^pc-\d{3,}$/;

const CIRCULATED = ['AG 3', 'G 4', 'G 6', 'VG 8', 'VG 10', 'F 12', 'F 15', 'VF 20', 'VF 25', 'VF 30', 'VF 35', 'XF 40', 'XF 45', 'AU 50', 'AU 53', 'AU 55', 'AU 58'];
const UNCIRCULATED = [60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70];
/** Endings as the labels print them, by grade prefix: copper colour (RD, RB, BN), prooflike (PL), cameo on proofs. */
export const GRADE_ENDINGS = { MS: ['RD', 'RB', 'BN', 'PL'], PF: ['RD', 'RB', 'BN', 'CAMEO', 'ULTRA CAMEO'], other: ['BN'] };
/** Grades without ending (the screen offers the ending apart): Sheldon scale for coins ("MS 63"), the number alone for banknotes (PMG). */
export const BASE_GRADES = [
  ...CIRCULATED, ...UNCIRCULATED.map((n) => `MS ${n}`), ...UNCIRCULATED.map((n) => `PF ${n}`),
  ...[4, 6, 8, 10, 12, 15, 20, 25, 30, 35, 40, 45, 50, 53, 55, 58, ...UNCIRCULATED].map(String),
];
/** Every grade the server accepts: each base grade, plus its coin endings ("MS 65 RD"). */
export const GRADES = BASE_GRADES.flatMap((g) => (/^\d+$/.test(g) ? [g] : [g, ...(GRADE_ENDINGS[g.split(' ')[0]] || GRADE_ENDINGS.other).map((e) => `${g} ${e}`)]));
/** Fixed fineness list, in thousandths (900 = .900). */
export const FINENESSES = [375, 400, 500, 585, 720, 750, 800, 835, 900, 916, 925, 950, 958, 999];
export const finenessLabel = (n) => `.${String(n).padStart(3, '0')}`;

export const SALES_FIELDS = ['status', 'priceUsd'];
export const SPEC_FIELDS = [
  'category', 'titleEs', 'titleEn', 'issuerCountry', 'denomination', 'year', 'mintMark', 'catalogRef', 'material', 'fineness', 'weightG', 'diameterMm',
  'grader', 'grade', 'certNumber', 'internalCode',
];
export const EDITOR_FIELDS = [...SALES_FIELDS, ...SPEC_FIELDS];
export const fieldsFor = (role) => (role === 'owner' || role === 'editor' ? EDITOR_FIELDS : role === 'sales' ? SALES_FIELDS : []);

// Request field -> D1 column, the name written to item_events.field.
export const COLUMN = {
  status: 'status', priceUsd: 'price_usd', category: 'category', titleEs: 'title_es', titleEn: 'title_en', issuerCountry: 'issuer_country',
  denomination: 'denomination', year: 'year_text', mintMark: 'mint_mark', catalogRef: 'catalog_ref', material: 'material', fineness: 'fineness',
  weightG: 'weight_g', diameterMm: 'diameter_mm', grader: 'grader', grade: 'grade', certNumber: 'cert_number', internalCode: 'internal_code',
};

const measure = (max) => (v) => {
  const n = typeof v === 'string' ? Number(v.replace(',', '.')) : v;
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= max ? Math.round(n * 100) / 100 : null;
};
const weight = measure(100000);
const diameter = measure(1000);
/** Year as a person writes it ("1931", "circa 1950"); year_num (for sorting) is its first 4-digit run, or null. */
export const yearNum = (text) => { const m = /(?<!\d)(\d{4})(?!\d)/.exec(String(text || '')); return m ? Number(m[1]) : null; };
const country = (v) => { const s = String(v ?? '').trim().toUpperCase(); return /^[A-Z]{2}$/.test(s) ? s : null; };

/** The certificate number only applies to a piece a grader certified: with grader 'none' it must be empty. Returns an error code or null. */
export const certProblem = ({ grader, certNumber }) => (grader === 'none' && certNumber ? 'not_applicable' : null);

/** "ms63" / "MS-63" / "ms65rd" -> "MS 63" / "MS 65 RD", "65.0" -> "65", the way the list spells them; anything else is just upper-cased (the list then refuses it). */
export const gradeText = (v) => {
  const t = String(v).trim().toUpperCase().replace(/[-_\s]+/g, ' ');
  if (/^\d{1,2}(\.0+)?$/.test(t)) return String(Number(t));
  const m = /^([A-Z]{1,2}) ?(\d{1,2})(?: ?([A-Z][A-Z ]*))?$/.exec(t);
  return m ? [m[1], m[2], m[3]].filter(Boolean).join(' ') : t;
};

/** Parse the optional text/number fields shared by "patch" and "new". `present(k)` says whether the body carries the key. */
function parseSpecs(body, f, d, present, isNew) {
  if (present('category')) { const v = oneOf(body.category, CATEGORIES); if (v) d.category = v; else f.category = 'invalid'; }
  if (present('titleEs')) { const v = cleanText(body.titleEs, 100); if (v) d.titleEs = v; else f.titleEs = 'required'; }
  if (present('titleEn')) d.titleEn = cleanText(body.titleEn, 100);
  if (present('issuerCountry')) { const v = country(body.issuerCountry); if (v) d.issuerCountry = v; else f.issuerCountry = 'invalid'; }
  if (present('denomination')) d.denomination = cleanText(body.denomination, 60);
  if (present('year')) { const v = cleanText(body.year, 40); if (v) d.year = v; else f.year = 'required'; }
  if (present('mintMark')) d.mintMark = cleanText(body.mintMark, 20);
  if (present('catalogRef')) d.catalogRef = cleanText(body.catalogRef, 40);
  if (present('material')) { const v = cleanText(body.material, 80); if (v) d.material = v; else f.material = 'required'; }
  if (present('fineness')) {
    if (body.fineness === '' || body.fineness == null) d.fineness = null;
    else { const v = intIn(body.fineness, 1, 1000); if (v !== null && FINENESSES.includes(v)) d.fineness = v; else f.fineness = 'invalid'; }
  }
  if (present('weightG')) { const v = weight(body.weightG); if (v !== null && v > 0) d.weightG = v; else f.weightG = 'invalid'; }
  if (present('diameterMm')) {
    if (body.diameterMm === '' || body.diameterMm == null) d.diameterMm = 0;
    else { const v = diameter(body.diameterMm); if (v !== null) d.diameterMm = v; else f.diameterMm = 'invalid'; }
  }
  if (present('grader')) { const v = oneOf(body.grader, GRADERS); if (v) d.grader = v; else f.grader = 'invalid'; }
  if (present('grade')) {
    if (body.grade === '' || body.grade == null) d.grade = '';
    else { const v = oneOf(gradeText(body.grade), GRADES); if (v) d.grade = v; else f.grade = 'invalid'; }
  }
  if (present('certNumber')) d.certNumber = cleanText(body.certNumber, 40);
  if (present('internalCode')) { const v = cleanText(body.internalCode, 40); d.internalCode = v || null; }
  // A certificate number needs a grader. A patch that turns the grader off also clears the number (the panel hides the field).
  if (d.grader === 'none' && !('certNumber' in body)) d.certNumber = '';
  if (isNew) {
    const defaults = { grader: 'none', grade: '', certNumber: '', titleEn: '', denomination: '', mintMark: '', catalogRef: '', fineness: null, diameterMm: 0, internalCode: null };
    for (const [k, v] of Object.entries(defaults)) if (d[k] === undefined) d[k] = v;
  }
}

/**
 * Validate a PATCH body for a role. Returns { d, expectedUpdatedAt } or { err: { status, code, fields } }.
 * `current` (the piece as it is now, API shape) lets the certificate rule see the grader the patch leaves in place.
 * Sales may change status and price; owner and editor the rest.
 */
export function parsePatch(body, role, current = null) {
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
  parseSpecs(body, f, d, (k) => k in body, false);
  if ('expectedUpdatedAt' in body && intIn(body.expectedUpdatedAt, 0, 1e15) === null) f.expectedUpdatedAt = 'invalid';
  const grader = d.grader ?? current?.grader;
  const certNumber = d.certNumber ?? current?.certNumber ?? '';
  if (grader != null && !f.grader && !f.certNumber) { const p = certProblem({ grader, certNumber }); if (p) f.certNumber = p; }
  if (Object.keys(f).length) return { err: { status: 400, code: 'invalid', fields: f } };
  if (!Object.keys(d).length) return { err: { status: 400, code: 'invalid', fields: { body: 'empty' } } };
  return { d, expectedUpdatedAt: 'expectedUpdatedAt' in body ? intIn(body.expectedUpdatedAt, 0, 1e15) : null };
}

/** Current piece in API shape (camelCase) from a joined D1 row. */
export const toCollectible = (r) => ({
  id: r.id, slug: r.slug, kind: r.kind, status: r.status, priceUsd: r.price_usd, sortOrder: r.sort_order,
  updatedAt: r.updated_at, createdAt: r.created_at ?? null, soldAt: r.sold_at ?? null,
  category: r.category, titleEs: r.title_es, titleEn: r.title_en || '', issuerCountry: r.issuer_country || '', denomination: r.denomination || '',
  year: r.year_text || '', yearNum: r.year_num ?? null, mintMark: r.mint_mark || '', catalogRef: r.catalog_ref || '', material: r.material || '',
  fineness: r.fineness ?? null, weightG: r.weight_g, diameterMm: r.diameter_mm || 0, grader: r.grader || 'none', grade: r.grade || '',
  certNumber: r.cert_number || '', internalCode: r.internal_code ?? null,
  locationId: r.location_id ?? null, shopCode: r.internal_code || '',   // a collectible's shop code is its internal code
  photo: r.photo_key ? { key: r.photo_key, url: `${MEDIA_BASE}/${r.photo_key}`, uploadedAt: r.photo_at } : null,
});

const kebab = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
/**
 * The piece's base slug: category, Spanish title, year, grade. Several units of one coin and grade are normal, so the base is NOT unique:
 * the route adds -2, -3... until it is free (items.slug is unique across the whole catalog).
 */
export const slugFor = ({ category, titleEs, year, grade }) => [kebab(category), kebab(titleEs), kebab(year), kebab(grade)].filter(Boolean).join('-');

/**
 * Validate the body of "Nuevo coleccionable". Owner and editor may add; the route decides where it lands (an owner's goes straight into
 * the catalog, an editor's waits in the approval queue, table collectible_drafts). Sales never adds pieces.
 * Required: category, Spanish title, price, country of origin, year, material, weight. Everything else is optional.
 * Returns { d } (slug base included) or { err }.
 */
export function parseNewCollectible(body, role) {
  if (role !== 'owner' && role !== 'editor') return { err: { status: 403, code: 'forbidden_role', fields: {} } };
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { err: { status: 400, code: 'invalid', fields: { body: 'object' } } };
  const known = [...SPEC_FIELDS, 'priceUsd', 'status'];
  const unknown = Object.keys(body).filter((k) => !known.includes(k));
  if (unknown.length) return { err: { status: 400, code: 'invalid', fields: Object.fromEntries(unknown.map((k) => [k, 'unknown'])) } };
  const d = {};
  const f = {};
  for (const k of ['category', 'titleEs', 'issuerCountry', 'year', 'material', 'weightG']) if (body[k] == null || body[k] === '') f[k] = 'required';
  const present = (k) => !(k in f) && k in body && !(body[k] === '' && !['fineness', 'diameterMm', 'grade', 'titleEn', 'denomination', 'mintMark', 'catalogRef', 'certNumber', 'internalCode'].includes(k));
  parseSpecs(body, f, d, present, true);
  const price = intIn(body.priceUsd, 0, 10_000_000); if (price !== null) d.priceUsd = price; else f.priceUsd = 'invalid';
  if ('status' in body && body.status != null && body.status !== '') {
    const v = oneOf(body.status, STATUSES); if (v) d.status = v; else f.status = 'invalid';
  } else d.status = 'Available';
  if (!f.grader && !f.certNumber) { const p = certProblem(d); if (p) f.certNumber = p; }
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

/** Warnings returned after saving, never blocking. The public site only takes a piece with a photo (scripts/export-collectibles-from-d1.mjs). */
export const warningsFor = (item) => (item.status === 'Available' && !item.photo ? ['off_site:no_photo'] : []);
