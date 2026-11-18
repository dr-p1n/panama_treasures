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

export async function hashCode(code) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`pt-vip:${code}`));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;
const clean = (v, max) => (typeof v === 'string' ? v.replace(CONTROL, '').replace(/[ \t]+/g, ' ').trim().slice(0, max) : '');
const bad = (fields) => ({ err: { status: 400, code: 'invalid', fields } });
const DAY = 86_400_000;

/** { label, expiresAt } from a POST body, or { err }. `days` (1-365) is optional: no days = the invite does not expire. */
export function parseInvite(body, now) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return bad({ body: 'object' });
  const fields = {};
  const label = clean(body.label, 100);
  if (label.length < 2) fields.label = 'invalid';
  let expiresAt = null;
  if (body.days !== undefined && body.days !== '' && body.days !== null) {
    const days = Number(body.days);
    if (!(Number.isInteger(days) && days >= 1 && days <= 365)) fields.days = 'invalid';
    else expiresAt = now + days * DAY;
  }
  return Object.keys(fields).length ? bad(fields) : { label, expiresAt };
}

export function presentInvite(r, now) {
  const state = r.revoked_at != null ? 'revoked' : r.expires_at != null && r.expires_at <= now ? 'expired' : 'active';
  return { id: r.id, label: r.label, createdBy: r.created_by, createdAt: r.created_at, expiresAt: r.expires_at ?? null, revokedAt: r.revoked_at ?? null, revokedBy: r.revoked_by ?? null, lastSeenAt: r.last_seen_at ?? null, uses: r.uses, state };
}

const ENTRY_KEYS = ['kind', 'titleEs', 'titleEn', 'bodyEs', 'bodyEn', 'priceUsd', 'image', 'active', 'sort'];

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

export const presentEntry = (r) => ({
  id: r.id, kind: r.kind, titleEs: r.title_es, titleEn: r.title_en, bodyEs: r.body_es, bodyEn: r.body_en,
  priceUsd: r.price_usd ?? null, image: r.image, active: r.active === 1, sort: r.sort, updatedAt: r.updated_at, updatedBy: r.updated_by,
});
