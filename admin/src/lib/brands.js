// Brand names: how the public site writes each watch brand (table brand_names, migration 0020). Pure rules, no SQL, no I/O.
// The importer (scripts/import-catalog-csv.py) looks a piece's brand up by `brandKey`: it shows the `display` of the match, and drops the
// piece when the brand is switched off (`enabled` = 0). A brand with no row is sold, in title case ("Breguet"): nothing has to be
// registered before a new brand can be added, and the list only exists to fix a spelling or to switch a brand off.

export const BRAND_MAX = 60;
// Letters (any language), digits, spaces and the few marks brand names use: Baume & Mercier, Jaeger-LeCoultre, A. Lange & Söhne, Girard-Perregaux, Cyma's.
const NAME_RE = /^[\p{L}\p{N}][\p{L}\p{N} &.'’\-]*$/u;

/** The key the importer uses: spaces collapsed, UPPER CASE. Mirrors `' '.join(raw.split()).upper()` in the importer. */
export const brandKey = (v) => String(v ?? '').normalize('NFC').split(/\s+/).filter(Boolean).join(' ').toUpperCase();

/** The countries of the menu (admin only; the code is what is stored). Order = order in the menu. Add one here and it appears everywhere. */
export const COUNTRIES = [
  ['CH', 'Suiza'], ['FR', 'Francia'], ['DE', 'Alemania'], ['IT', 'Italia'], ['GB', 'Reino Unido'], ['US', 'Estados Unidos'],
  ['JP', 'Japón'], ['CN', 'China'], ['HK', 'Hong Kong'], ['SE', 'Suecia'], ['DK', 'Dinamarca'], ['AT', 'Austria'], ['OT', 'Otro'],
];
const COUNTRY_CODES = new Set(COUNTRIES.map(([c]) => c));
const clean = (v) => String(v ?? '').normalize('NFC').split(/\s+/).filter(Boolean).join(' ');

/** The importer's fallback spelling for a brand nobody listed: Python's str.title() on the collapsed name ("jaeger-lecoultre" -> "Jaeger-Lecoultre"). */
export const titleCase = (v) => clean(v).toLowerCase().replace(/(^|[^\p{L}])(\p{L})/gu, (_, a, c) => a + c.toUpperCase());

/** Validate { name, display, enabled?, country? }: the brand as typed in a piece, how the site writes it, whether it is sold (omitted = keep it as it is) and its country code ('' = none, omitted = keep). { key, display, enabled, country } or { err: { fields } }. `country` is undefined to keep, null to clear. */
export function parseBrandName(body) {
  const f = {};
  const name = clean(body?.name);
  const display = clean(body?.display);
  if (!name) f.name = 'required'; else if (name.length > BRAND_MAX || !NAME_RE.test(name)) f.name = 'invalid';
  if (!display) f.display = 'required'; else if (display.length > BRAND_MAX || !NAME_RE.test(display)) f.display = 'invalid';
  const enabled = body?.enabled === undefined ? null : body.enabled;
  if (enabled !== null && typeof enabled !== 'boolean') f.enabled = 'invalid';
  let country;
  if (body?.country !== undefined) {
    if (body.country === '' || body.country === null) country = null;
    else if (typeof body.country === 'string' && COUNTRY_CODES.has(body.country)) country = body.country;
    else f.country = 'invalid';
  }
  if (Object.keys(f).length) return { err: { fields: f } };
  return { key: brandKey(name), display, enabled, country };
}

/** A brand_names row in API shape. `custom` is false for the built-in rows of the migration. */
export const presentBrand = (r) => ({ key: r.key, display: r.display, enabled: r.enabled === undefined ? true : Boolean(r.enabled), country: r.country ?? null, updatedAt: r.updated_at, updatedBy: r.updated_by, custom: r.updated_by !== 'seed', registered: true });

/**
 * The whole list for the screen: every saved brand, plus every brand that is in use (a piece in the inventory, or a row waiting in Por aprobar)
 * and has no row yet, so a brand that arrives in an inventory file shows up here by itself, ready to be renamed or switched off.
 * `uses` are the brand names as typed: [{ brand, pending }]. Each entry carries how many pieces and waiting rows it has.
 */
export function brandList(rows, uses) {
  const count = new Map();
  for (const u of uses) {
    const key = brandKey(u.brand);
    if (!key) continue;
    const c = count.get(key) ?? { pieces: 0, waiting: 0, typed: clean(u.brand) };
    if (u.pending) c.waiting++; else c.pieces++;
    count.set(key, c);
  }
  const out = rows.map((r) => ({ ...presentBrand(r), pieces: count.get(r.key)?.pieces ?? 0, waiting: count.get(r.key)?.waiting ?? 0 }));
  const known = new Set(rows.map((r) => r.key));
  for (const [key, c] of count) {
    if (!known.has(key)) out.push({ key, display: titleCase(c.typed), enabled: true, country: null, updatedAt: null, updatedBy: null, custom: false, registered: false, pieces: c.pieces, waiting: c.waiting });
  }
  return out.sort((a, b) => a.key.localeCompare(b.key));
}
