// Campaign (seasonal landing page) rules, pure: validation of a create/patch body, the warnings shown after a
// save, the live/upcoming/ended phase, and the record the publish job exports. SQL lives in admin-db.js.
// Nothing here invents an offer: every price, date and sentence is what the shop typed.
import { msToPanama, panamaToMs } from '../../public/admin/dates.js';
import { lintRecord } from '../../public/admin/lint.js';
import { cleanText, intIn, oneOf } from './validate.js';

export const STATUSES = ['draft', 'ready', 'archived'];
export const SLUG_RE = /^[a-z0-9][a-z0-9-]{2,60}$/;
export const ID_RE = /^cmp-\d{3,}$/;
/** Slugs that would collide with real routes or read as something else. */
export const RESERVED_SLUGS = ['admin', 'api', 'new', 'index', 'collection', 'resources'];
export const HERO_RE = /^\/images\/campaigns\/[a-z0-9][a-z0-9._-]{0,80}\.(png|jpe?g|webp|avif)$/i;

export const LINE_FIELDS = ['titleEs', 'titleEn', 'subtitleEs', 'subtitleEn', 'ctaLabelEs', 'ctaLabelEn', 'ctaMessageEs', 'ctaMessageEn'];
export const PARA_FIELDS = ['introEs', 'introEn', 'termsEs', 'termsEn'];
const MAX_LINE = 300;
const MAX_PARA = 2000;
const MAX_PARAS = 20;
const MAX_ITEMS = 60;

export { msToPanama, panamaToMs };

const toTime = (v) => (v === null || v === '' ? null : typeof v === 'number' ? (Number.isInteger(v) && v > 0 ? v : undefined) : (panamaToMs(v) ?? undefined));

/**
 * Validate a campaign body. `creating` needs a slug and a title; a patch needs at least one known field.
 * Returns { d } (clean values, camelCase) or { err: { status, code, fields } }.
 */
export function parseCampaign(body, { creating = false } = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { err: { status: 400, code: 'invalid', fields: { body: 'object' } } };
  const known = new Set(['slug', 'status', 'heroImage', 'startsAt', 'endsAt', 'expectedUpdatedAt', ...LINE_FIELDS, ...PARA_FIELDS]);
  const unknown = Object.keys(body).filter((k) => !known.has(k));
  if (unknown.length) return { err: { status: 400, code: 'invalid', fields: Object.fromEntries(unknown.map((k) => [k, 'unknown'])) } };
  if (!creating && 'slug' in body) return { err: { status: 400, code: 'invalid', fields: { slug: 'immutable' } } }; // the URL never moves

  const d = {};
  const f = {};
  if ('slug' in body) {
    const s = String(body.slug ?? '').trim().toLowerCase();
    if (!SLUG_RE.test(s) || s.endsWith('-')) f.slug = 'invalid';
    else if (RESERVED_SLUGS.includes(s)) f.slug = 'reserved';
    else d.slug = s;
  } else if (creating) f.slug = 'required';
  if ('status' in body) { const v = oneOf(body.status, STATUSES); if (v) d.status = v; else f.status = 'invalid'; }
  for (const k of LINE_FIELDS) if (k in body) d[k] = cleanText(body[k], MAX_LINE).replace(/\s*\n\s*/g, ' ');
  for (const k of PARA_FIELDS) {
    if (!(k in body)) continue;
    const v = body[k];
    if (!Array.isArray(v) || v.some((p) => typeof p !== 'string')) { f[k] = 'invalid'; continue; }
    if (v.length > MAX_PARAS) { f[k] = 'too_many'; continue; }
    if (v.some((p) => p.length > MAX_PARA * 2)) { f[k] = 'too_long'; continue; }
    d[k] = v.map((p) => cleanText(p, MAX_PARA)).filter((p) => p !== '');
  }
  if ('heroImage' in body) {
    const v = String(body.heroImage ?? '').trim();
    if (v === '' || HERO_RE.test(v)) d.heroImage = v; else f.heroImage = 'invalid';
  }
  for (const k of ['startsAt', 'endsAt']) {
    if (!(k in body)) continue;
    const v = toTime(body[k]);
    if (v === undefined) f[k] = 'invalid'; else d[k] = v;
  }
  if (creating && !('titleEs' in body) && !('titleEn' in body)) f.titleEs = 'required';
  if ('expectedUpdatedAt' in body && intIn(body.expectedUpdatedAt, 0, 1e15) === null) f.expectedUpdatedAt = 'invalid';
  if (Object.keys(f).length) return { err: { status: 400, code: 'invalid', fields: f } };
  if (!Object.keys(d).length) return { err: { status: 400, code: 'invalid', fields: { body: 'empty' } } };
  return { d, expectedUpdatedAt: 'expectedUpdatedAt' in body ? intIn(body.expectedUpdatedAt, 0, 1e15) : null };
}

/**
 * Validate the piece list: [{ itemId, priceUsd?, wasPriceUsd? }] in display order. Duplicates and unknown fields are
 * rejected; a price of null means "the catalog price". Returns { items } or { err }.
 */
export function parseCampaignItems(body) {
  const list = body && typeof body === 'object' && !Array.isArray(body) ? body.items : null;
  if (!Array.isArray(list)) return { err: { status: 400, code: 'invalid', fields: { items: 'array' } } };
  if (list.length > MAX_ITEMS) return { err: { status: 400, code: 'invalid', fields: { items: 'too_many' } } };
  const f = {};
  const seen = new Set();
  const items = [];
  list.forEach((row, i) => {
    const at = `items[${i}]`;
    if (!row || typeof row !== 'object' || Array.isArray(row)) { f[at] = 'object'; return; }
    const bad = Object.keys(row).filter((k) => !['itemId', 'priceUsd', 'wasPriceUsd'].includes(k));
    if (bad.length) { f[at] = 'unknown'; return; }
    const itemId = String(row.itemId ?? '').trim();
    if (!/^p[tjg]-\d{3,}$/.test(itemId)) { f[at] = 'invalid_item'; return; }
    if (seen.has(itemId)) { f[at] = 'duplicate'; return; }
    seen.add(itemId);
    const price = row.priceUsd == null || row.priceUsd === '' ? null : intIn(row.priceUsd, 0, 10_000_000);
    const was = row.wasPriceUsd == null || row.wasPriceUsd === '' ? null : intIn(row.wasPriceUsd, 0, 10_000_000);
    if (row.priceUsd != null && row.priceUsd !== '' && price === null) { f[at] = 'invalid_price'; return; }
    if (row.wasPriceUsd != null && row.wasPriceUsd !== '' && was === null) { f[at] = 'invalid_was_price'; return; }
    items.push({ itemId, priceUsd: price, wasPriceUsd: was });
  });
  if (Object.keys(f).length) return { err: { status: 400, code: 'invalid', fields: f } };
  return { items };
}

/** upcoming | live | ended | draft (a draft or archived campaign has no public phase). */
export function phaseOf(c, now = Date.now()) {
  if (c.status !== 'ready') return c.status === 'archived' ? 'archived' : 'draft';
  if (c.startsAt != null && now < c.startsAt) return 'upcoming';
  if (c.endsAt != null && now >= c.endsAt) return 'ended';
  return 'live';
}

/**
 * Warnings for a campaign and its pieces (shown after saving, never blocking), as codes with Spanish text.
 * `catalog` is { [itemId]: { priceUsd, status, onSite } } for the pieces it lists, when known.
 */
export function campaignWarnings(c, items = [], catalog = {}) {
  const w = [];
  const add = (code, message, extra = {}) => w.push({ code, message, ...extra });
  const data = {
    titleEs: c.titleEs, titleEn: c.titleEn, subtitleEs: c.subtitleEs, subtitleEn: c.subtitleEn,
    introEs: c.introEs, introEn: c.introEn, termsEs: c.termsEs, termsEn: c.termsEn,
    ctaLabelEs: c.ctaLabelEs, ctaLabelEn: c.ctaLabelEn, ctaMessageEs: c.ctaMessageEs, ctaMessageEn: c.ctaMessageEn,
  };
  for (const x of lintRecord(data)) w.push({ code: x.code, message: x.message, field: x.field, lang: x.lang });
  if (c.startsAt == null || c.endsAt == null) add('no_window', 'Falta la fecha de inicio o de cierre. Sin ellas la página nunca se marca como finalizada.');
  if (c.startsAt != null && c.endsAt != null && c.endsAt <= c.startsAt) add('window_inverted', 'El cierre es anterior al inicio.');
  if (!c.heroImage) add('no_hero', 'No tiene imagen principal.');
  if (!(c.termsEs || []).length && !(c.termsEn || []).length) add('no_terms', 'No tiene términos y condiciones. Una oferta debe decir hasta cuándo y qué incluye.');
  if (!items.length) add('no_pieces', 'No tiene piezas.');
  for (const it of items) {
    const cat = catalog[it.itemId];
    if (!cat) { if (Object.keys(catalog).length) add('piece_unknown', `${it.itemId} no está en el inventario.`, { itemId: it.itemId }); continue; }
    if (cat.status === 'Sold') add('piece_sold', `${it.itemId} está vendida: la página la mostrará como vendida.`, { itemId: it.itemId });
    if (cat.onSite === false) add('piece_off_site', `${it.itemId} no está en el sitio público (por ejemplo, sin foto): no aparecerá en la página.`, { itemId: it.itemId });
    if (it.priceUsd != null && it.wasPriceUsd != null && it.priceUsd >= it.wasPriceUsd) {
      add('price_not_lower', `${it.itemId}: el precio de campaña no es menor que el precio anterior.`, { itemId: it.itemId });
    }
    if (it.priceUsd != null && cat.priceUsd != null && it.priceUsd > cat.priceUsd) {
      add('price_above_catalog', `${it.itemId}: el precio de campaña es mayor que el del catálogo.`, { itemId: it.itemId });
    }
    if (it.wasPriceUsd != null) {
      add('was_price_unverified', `${it.itemId}: el precio anterior solo debe mostrarse si fue un precio real publicado antes. Confírmelo.`, { itemId: it.itemId });
    }
  }
  return w;
}

/** The record the publish job writes to src/data/campaigns.json for a `ready` campaign, in a stable key order. */
export function toExport(c, items) {
  return {
    id: c.id, slug: c.slug,
    titleEs: c.titleEs, titleEn: c.titleEn, subtitleEs: c.subtitleEs, subtitleEn: c.subtitleEn,
    introEs: c.introEs, introEn: c.introEn, termsEs: c.termsEs, termsEn: c.termsEn,
    ctaLabelEs: c.ctaLabelEs, ctaLabelEn: c.ctaLabelEn, ctaMessageEs: c.ctaMessageEs, ctaMessageEn: c.ctaMessageEn,
    heroImage: c.heroImage, startsAt: c.startsAt ?? null, endsAt: c.endsAt ?? null,
    pieces: items.map((i) => ({ id: i.itemId, priceUsd: i.priceUsd ?? null, wasPriceUsd: i.wasPriceUsd ?? null })),
  };
}
