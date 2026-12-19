// Brand names: how the public site writes each watch brand (table brand_names, migration 0020). Pure rules, no SQL, no I/O.
// The importer (scripts/import-catalog-csv.py) looks a piece's brand up by `brandKey` and shows the `display` of the match; a brand
// that is not listed still imports, in title case. So this list never decides WHETHER a brand is sold, only how its name is spelled.

export const BRAND_MAX = 60;
// Letters (any language), digits, spaces and the few marks brand names use: Baume & Mercier, Jaeger-LeCoultre, A. Lange & Söhne, Girard-Perregaux, Cyma's.
const NAME_RE = /^[\p{L}\p{N}][\p{L}\p{N} &.'’\-]*$/u;

/** The key the importer uses: spaces collapsed, UPPER CASE. Mirrors `' '.join(raw.split()).upper()` in the importer. */
export const brandKey = (v) => String(v ?? '').normalize('NFC').split(/\s+/).filter(Boolean).join(' ').toUpperCase();
const clean = (v) => String(v ?? '').normalize('NFC').split(/\s+/).filter(Boolean).join(' ');

/** Validate { name, display }: the brand as it is typed in a piece, and how the site should write it. { key, display } or { err: { fields } }. */
export function parseBrandName(body) {
  const f = {};
  const name = clean(body?.name);
  const display = clean(body?.display);
  if (!name) f.name = 'required'; else if (name.length > BRAND_MAX || !NAME_RE.test(name)) f.name = 'invalid';
  if (!display) f.display = 'required'; else if (display.length > BRAND_MAX || !NAME_RE.test(display)) f.display = 'invalid';
  if (Object.keys(f).length) return { err: { fields: f } };
  return { key: brandKey(name), display };
}

/** A brand_names row in API shape. `custom` is false for the built-in rows of the migration. */
export const presentBrand = (r) => ({ key: r.key, display: r.display, updatedAt: r.updated_at, updatedBy: r.updated_by, custom: r.updated_by !== 'seed' });
