// The invite-only VIP menu, admin side, pure: the invite codes (made here, shown once, stored only as a hash), and the shape of a menu
// entry. The code format and the hash MUST match src/lib/vip-logic.ts, which opens the menu on the public side; admin/test/vip.test.mjs
// fails if they drift. `label` is the shop's own note about a client: personal data, never put in an event.
import { MEDIA_BASE } from './uploads.js';

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const CODE_LENGTH = 12;
export const SITE_ORIGIN = 'https://panamatreasures.com';

export const newCode = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
  return [...bytes].map((b) => ALPHABET[b % 32]).join(''); // 256 is a multiple of 32: no modulo bias
};
export const formatCode = (code) => code.replace(/(.{4})(?=.)/g, '$1-');
export const inviteLink = (code) => `${SITE_ORIGIN}/vip#t=${code}`;
/** The public sign-up page (src/app/vip/inscripcion). It only works with a personal link: this address plus #t=CODE. */
export const JOIN_LINK = `${SITE_ORIGIN}/vip/inscripcion`;

export async function hashCode(code) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`pt-vip:${code}`));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;
const clean = (v, max) => (typeof v === 'string' ? v.replace(CONTROL, '').replace(/[ \t]+/g, ' ').trim().slice(0, max) : '');
const bad = (fields) => ({ err: { status: 400, code: 'invalid', fields } });
const DAY = 86_400_000;

/** { label, clientId, expiresAt } from a POST body, or { err }. `days` (1-365) is optional: no days = the invite does not expire.
 *  With a `clientId` the label is optional (the route fills it with the client's name); without one it is required, as before. */
export function parseInvite(body, now) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return bad({ body: 'object' });
  const fields = {};
  const label = clean(body.label, 100);
  let clientId = null;
  if (body.clientId !== undefined && body.clientId !== null && body.clientId !== '') {
    const n = Number(body.clientId);
    if (Number.isInteger(n) && n >= 1) clientId = n; else fields.clientId = 'invalid';
  }
  if (clientId === null && label.length < 2) fields.label = 'invalid';
  let expiresAt = null;
  if (body.days !== undefined && body.days !== '' && body.days !== null) {
    const days = Number(body.days);
    if (!(Number.isInteger(days) && days >= 1 && days <= 365)) fields.days = 'invalid';
    else expiresAt = now + days * DAY;
  }
  return Object.keys(fields).length ? bad(fields) : { label, clientId, expiresAt };
}

export function presentInvite(r, now) {
  const state = r.revoked_at != null ? 'revoked' : r.expires_at != null && r.expires_at <= now ? 'expired' : 'active';
  return { id: r.id, clientId: r.client_id ?? null, label: r.label, createdBy: r.created_by, createdAt: r.created_at, expiresAt: r.expires_at ?? null, revokedAt: r.revoked_at ?? null, revokedBy: r.revoked_by ?? null, lastSeenAt: r.last_seen_at ?? null, uses: r.uses, state };
}

const ENTRY_KEYS = ['kind', 'titleEs', 'titleEn', 'bodyEs', 'bodyEn', 'priceUsd', 'image', 'active', 'sort',
  'itemKind', 'brand', 'model', 'reference', 'movement', 'caseSizeMm', 'hasBox', 'hasPapers', 'reservedUntil'];
export const ITEM_KINDS = ['watch', 'jewelry', 'gem'];
export const MOVEMENTS = ['Automatic', 'Quartz', 'Mechanic'];
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
/** 'YYYY-MM-DD' (a Panama date) -> unix ms of the END of that day in Panama (UTC-5, no DST), or null when it is not a real date. */
export function endOfPanamaDay(day) {
  if (typeof day !== 'string' || !DAY_RE.test(day)) return null;
  const ms = Date.parse(`${day}T23:59:59.999-05:00`);
  return Number.isNaN(ms) || new Date(`${day}T00:00:00Z`).toISOString().slice(0, 10) !== day ? null : ms;
}
/** The Panama calendar day of a unix ms, 'YYYY-MM-DD'. */
export const panamaDay = (ms) => new Date(ms - 5 * 3_600_000).toISOString().slice(0, 10);

/** A menu entry from a POST (all fields) or a PATCH (`partial`), or { err }. Both titles are not required, but one of them is. */
export function parseEntry(body, { partial = false } = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return bad({ body: 'object' });
  const unknown = Object.keys(body).filter((k) => !ENTRY_KEYS.includes(k));
  if (unknown.length) return bad(Object.fromEntries(unknown.map((k) => [k, 'unknown'])));
  const out = {};
  const fields = {};
  const has = (k) => k in body;
  if (!partial || has('kind')) { if (body.kind === 'piece' || body.kind === 'offer') out.kind = body.kind; else fields.kind = 'invalid'; }
  for (const [k, max] of [['titleEs', 150], ['titleEn', 150], ['bodyEs', 1500], ['bodyEn', 1500]]) {
    if (!partial || has(k)) out[k] = clean(body[k], max);
  }
  if (!partial || has('itemKind')) { if (body.itemKind === undefined && !partial) out.itemKind = 'watch'; else if (ITEM_KINDS.includes(body.itemKind)) out.itemKind = body.itemKind; else fields.itemKind = 'invalid'; }
  for (const [k, max] of [['brand', 80], ['model', 120], ['reference', 60]]) { if (!partial || has(k)) out[k] = clean(body[k], max); }
  if (!partial || has('movement')) { const m = body.movement ?? ''; if (m === '' || MOVEMENTS.includes(m)) out.movement = m; else fields.movement = 'invalid'; }
  if (!partial || has('caseSizeMm')) {
    const n = body.caseSizeMm === undefined || body.caseSizeMm === '' || body.caseSizeMm === null ? 0 : Number(body.caseSizeMm);
    if (Number.isFinite(n) && n >= 0 && n <= 200) out.caseSizeMm = n; else fields.caseSizeMm = 'invalid';
  }
  for (const k of ['hasBox', 'hasPapers']) {
    if (!partial || has(k)) { if (typeof body[k] === 'boolean') out[k] = body[k] ? 1 : 0; else if (!partial && body[k] === undefined) out[k] = 0; else fields[k] = 'invalid'; }
  }
  if (!partial || has('reservedUntil')) {
    if (body.reservedUntil === undefined || body.reservedUntil === null || body.reservedUntil === '') out.reservedUntil = null;
    else { const ms = endOfPanamaDay(body.reservedUntil); if (ms === null) fields.reservedUntil = 'invalid'; else out.reservedUntil = ms; }
  }
  // A piece described by brand and model needs no separate title: the menu shows "Brand Model".
  if (!partial && !out.titleEs && !out.titleEn && out.brand && out.model) out.titleEs = `${out.brand} ${out.model}`.slice(0, 150);
  if (!partial && !out.titleEs && !out.titleEn) fields.titleEs = 'required';
  if (!partial || has('priceUsd')) {
    if (body.priceUsd === '' || body.priceUsd == null) out.priceUsd = null;
    else {
      const n = Number(body.priceUsd);
      if (Number.isInteger(n) && n >= 1 && n <= 10_000_000) out.priceUsd = n; else fields.priceUsd = 'invalid';
    }
  }
  if (!partial || has('image')) {
    const img = clean(body.image, 300);
    if (img && !(img.startsWith(`${MEDIA_BASE}/`) && !/\s/.test(img))) fields.image = 'invalid'; else out.image = img;
  }
  if (!partial || has('active')) {
    if (typeof body.active === 'boolean') out.active = body.active ? 1 : 0; else if (!partial) out.active = 1; else fields.active = 'invalid';
  }
  if (!partial || has('sort')) {
    const n = body.sort === undefined ? 0 : Number(body.sort);
    if (Number.isInteger(n) && n >= -10000 && n <= 10000) out.sort = n; else fields.sort = 'invalid';
  }
  if (partial && !Object.keys(out).length) fields.body = 'empty';
  return Object.keys(fields).length ? bad(fields) : out;
}

/** The code a copied piece carries in the menu's `reference` column ("PJ-086"): it is also how a piece already in the menu is recognised. */
export const vipRef = (id) => String(id).toUpperCase();

/**
 * A jewelry or gem piece (the API shape of jewelry.js `toJewel`) as a private-menu entry, or { err }. It is a COPY: the piece stays in the
 * inventory and later edits there are not mirrored. No price is copied (the menu shows "Consultar"); the owner sets one on the entry.
 */
export function jewelToEntry(j) {
  const body = [j.material, j.stones, j.weightG ? `${j.weightG} g` : ''].filter(Boolean).join(' · ');
  return parseEntry({
    kind: 'piece', titleEs: j.titleEs || '', titleEn: j.titleEn || '', bodyEs: body, bodyEn: '', priceUsd: null, image: j.photo?.url || '', active: true, sort: 0,
    itemKind: j.kind === 'gem' ? 'gem' : 'jewelry', brand: '', model: '', reference: vipRef(j.id), movement: '', caseSizeMm: 0,
    hasBox: Boolean(j.hasBox), hasPapers: Boolean(j.hasCertificate), reservedUntil: null,
  });
}

export const presentEntry = (r) => ({
  id: r.id, kind: r.kind, titleEs: r.title_es, titleEn: r.title_en, bodyEs: r.body_es, bodyEn: r.body_en,
  priceUsd: r.price_usd ?? null, image: r.image, active: r.active === 1, sort: r.sort, updatedAt: r.updated_at, updatedBy: r.updated_by,
  itemKind: r.item_kind ?? 'watch', brand: r.brand ?? '', model: r.model ?? '', reference: r.reference ?? '', movement: r.movement ?? '',
  caseSizeMm: r.case_size_mm ?? 0, hasBox: r.has_box === 1, hasPapers: r.has_papers === 1,
  reservedUntil: r.reserved_until ?? null, reservedUntilDay: r.reserved_until == null ? '' : panamaDay(r.reserved_until),
});

// ── VIP clients: the shop's own list. Personal data: admin only, never in an event or a log. ──
/** What a client can be interested in: the kinds of a private-menu piece plus the collectibles (coins, banknotes, medals). */
export const INTEREST_KINDS = [...ITEM_KINDS, 'collectible'];
export const INTEREST_LABEL = { watch: 'Relojes', jewelry: 'Joyas', gem: 'Gemas', collectible: 'Coleccionables' };
const CLIENT_KEYS = ['name', 'whatsapp', 'interests', 'notes', 'consent', 'email', 'emailConsent'];
/** What is stored in consent_note when the team ticks the contact-consent box (the box's label is in public/admin/todo-format.js). Change the
 *  wording only together with the version. */
export const CONTACT_CONSENT_NOTE = 'La persona aceptó que Panama Treasures la contacte. (texto equipo-v1)';
const EMAIL = /^[^\s@<>"',;]{1,64}@[^\s@<>"',;]{1,190}\.[^\s@<>"',;]{2,}$/;
export const isEmail = (v) => typeof v === 'string' && v.length <= 254 && EMAIL.test(v);
/** Digits only, 8 to 15 of them (E.164 without the +). A "+507 6000-0000" typed by a person is accepted and cleaned. */
export const cleanPhone = (v) => (typeof v === 'string' ? v.replace(/\D/g, '') : '');

/** A client from a POST (all fields) or a PATCH (`partial`), or { err }. */
export function parseClient(body, { partial = false, creating = false, today = panamaDay(Date.now()) } = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return bad({ body: 'object' });
  const unknown = Object.keys(body).filter((k) => !CLIENT_KEYS.includes(k));
  if (unknown.length) return bad(Object.fromEntries(unknown.map((k) => [k, 'unknown'])));
  const out = {};
  const fields = {};
  const has = (k) => k in body;
  if (!partial || has('name')) { const n = clean(body.name, 100); if (n.length < 2) fields.name = 'invalid'; else out.name = n; }
  if (!partial || has('whatsapp')) {
    const raw = body.whatsapp ?? '';
    const d = cleanPhone(raw);
    if (raw === '') { if (creating) fields.whatsapp = 'required'; else out.whatsapp = ''; } // a new client needs a way to be reached
    else if (d.length >= 8 && d.length <= 15) out.whatsapp = d; else fields.whatsapp = 'invalid';
  }
  if (!partial || has('interests')) {
    const list = Array.isArray(body.interests) ? body.interests : body.interests === undefined && !partial ? [] : null;
    if (list === null || !list.every((i) => INTEREST_KINDS.includes(i))) fields.interests = 'invalid';
    else out.interests = INTEREST_KINDS.filter((k) => list.includes(k)).join(',');
  }
  if (!partial || has('notes')) out.notes = clean(body.notes, 2000);
  // Ley 81 de 2019: a new client needs the team's tick that the person agreed to be contacted. The wording and the date are set here, and an
  // edit cannot change what was recorded.
  if (creating) {
    if (body.consent === true) Object.assign(out, { consentNote: CONTACT_CONSENT_NOTE, consentOn: today }); else fields.consent = 'required';
  } else if (has('consent')) fields.consent = 'unknown';
  // E-mail has its own consent (a checkbox the team ticks after the client agreed); the date and the wording version are set by the server.
  if (!partial || has('email')) {
    const e = clean(body.email, 254).toLowerCase();
    if (e === '' || isEmail(e)) out.email = e; else fields.email = 'invalid';
  }
  if (!partial || has('emailConsent')) {
    if (typeof body.emailConsent === 'boolean') out.emailConsent = body.emailConsent; else if (!partial && body.emailConsent === undefined) out.emailConsent = false; else fields.emailConsent = 'invalid';
  }
  if (out.emailConsent === true && out.email === '') fields.email = 'required_for_consent';
  if (partial && !Object.keys(out).length && !Object.keys(fields).length) fields.body = 'empty';
  return Object.keys(fields).length ? bad(fields) : out;
}

/** A purchase: { description, boughtOn, notes } or { err }. No price on purpose. */
export function parsePurchase(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return bad({ body: 'object' });
  const unknown = Object.keys(body).filter((k) => !['description', 'boughtOn', 'notes'].includes(k));
  if (unknown.length) return bad(Object.fromEntries(unknown.map((k) => [k, 'unknown'])));
  const fields = {};
  const description = clean(body.description, 200);
  if (description.length < 2) fields.description = 'invalid';
  let boughtOn = null;
  if (body.boughtOn !== undefined && body.boughtOn !== null && body.boughtOn !== '') {
    if (endOfPanamaDay(body.boughtOn) !== null) boughtOn = body.boughtOn; else fields.boughtOn = 'invalid';
  }
  return Object.keys(fields).length ? bad(fields) : { description, boughtOn, notes: clean(body.notes, 500) };
}

export const presentClient = (r, purchases = [], invites = []) => ({
  id: r.id, name: r.name, whatsapp: r.whatsapp, interests: r.interests ? r.interests.split(',') : [], notes: r.notes,
  consentNote: r.consent_note, consentOn: r.consent_on ?? null,
  email: r.email ?? '', emailConsentOn: r.email_consent_on ?? null, emailConsentVersion: r.email_consent_version ?? '', emailOptOutAt: r.email_optout_at ?? null,
  emailable: Boolean(r.email && r.email_consent_on && r.email_token && r.email_optout_at == null), createdBy: r.created_by, createdAt: r.created_at, updatedBy: r.updated_by, updatedAt: r.updated_at,
  purchases: purchases.map((p) => ({ id: p.id, description: p.description, boughtOn: p.bought_on ?? null, notes: p.notes, createdBy: p.created_by, createdAt: p.created_at })),
  invites,
});

export const joinLink = (code) => `${JOIN_LINK}#t=${code}`;
export const presentSignupLink = (r, now) => ({
  id: r.id, name: r.name, whatsapp: r.whatsapp, createdAt: r.created_at, expiresAt: r.expires_at ?? null,
  state: r.expires_at != null && r.expires_at <= now ? 'expired' : r.tries >= 5 ? 'blocked' : 'active',
});

/** A pending sign-up as the admin shows it. `matches` are clients with the same WhatsApp: approving uses that record. */
/** The Hunters' WhatsApp group, as the shop sets it: a chat.whatsapp.com invitation address, '' to remove it, null when it is neither. */
export const GROUP_KEY = 'hunters_group_url';
export function parseGroupLink(v) {
  if (typeof v !== 'string') return null;
  const url = v.trim();
  return url === '' || /^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]{10,40}(\?[A-Za-z0-9_=&.-]{0,100})?$/.test(url) ? url : null;
}

export const presentRequest = (r, matches = []) => ({
  id: r.id, name: r.name, whatsapp: r.whatsapp, email: r.email, interests: r.interests ? r.interests.split(',') : [], lang: r.lang,
  consentAt: r.consent_at, consentVersion: r.consent_version, emailConsent: r.email_consent_at != null, createdAt: r.created_at,
  duplicates: matches.map((c) => ({ id: c.id, name: c.name })),
});
