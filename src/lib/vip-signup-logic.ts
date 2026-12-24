// Sign-up to the Hunters (VIP) list, pure: the consent wording, the validation and the insert. No imports on purpose, so `node --test` runs it
// without Next (admin/test/vip-requests.test.mjs). Only a personal link opens it: the code in the link and the WhatsApp number the shop made it
// for must both match, once. A request waits for the team; it opens nothing. No IP is read or stored; nothing is logged.
import type { Db } from './vip-logic';

export const CONSENT_VERSION = 'web-v3';
/** Fixed in code, like every consent line: nobody edits legal text from the admin. Change the wording only with a new version. */
export const CONSENT_TEXT = {
  es: 'Acepto que Panama Treasures guarde mis datos y me contacte por WhatsApp sobre su lista de Hunters, piezas e invitaciones, y me agregue a su grupo de WhatsApp de Hunters, donde otros miembros podrán ver mi número, conforme a la Ley 81 de 2019. Puedo ejercer mis derechos de acceso, rectificación, cancelación y oposición (ARCO) escribiendo a la tienda.',
  en: 'I agree that Panama Treasures may keep my details and contact me on WhatsApp about its Hunters list, pieces and invitations, and add me to its Hunters WhatsApp group, where other members will be able to see my number, in line with Law 81 of 2019. I can exercise my access, rectification, cancellation and opposition (ARCO) rights by writing to the shop.',
} as const;
export const EMAIL_CONSENT_TEXT = {
  es: 'Acepto recibir por e-mail invitaciones y avisos de catálogos de Panama Treasures. Puedo darme de baja cuando quiera.',
  en: 'I agree to receive invitations and catalogue news from Panama Treasures by e-mail. I can unsubscribe at any time.',
} as const;

export const INTERESTS = ['watch', 'jewelry', 'gem', 'collectible'] as const;
export const RATE_PER_MINUTE = 10;
export const MAX_PENDING = 300; // a flood can never grow the queue without limit
export const MAX_BODY = 4096;

const CONTROL = /[\u0000-\u001f\u007f]/g;
const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(CONTROL, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');
const EMAIL = /^[^\s@<>"',;]{1,64}@[^\s@<>"',;]{1,190}\.[^\s@<>"',;]{2,}$/;

/** Digits with country code: a Panama number typed without it (8 digits starting 6, or 7 digits) gets 507. '' when it cannot be a number. */
export function phoneDigits(v: unknown): string {
  if (typeof v !== 'string' || v.length > 30) return '';
  let d = v.replace(/\D/g, '').replace(/^00/, '');
  if (d.length === 7 || (d.length === 8 && d.startsWith('6'))) d = `507${d}`;
  return d.length >= 8 && d.length <= 15 ? d : '';
}

export const MAX_TRIES = 5; // wrong numbers before a link stops working
const LINK_CODE = /^[0-9A-HJKMNP-TV-Z]{12}$/;

/** The stored form of a sign-up link's code; the admin makes the link with this same function. */
export async function hashJoinCode(code: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`pt-join:${code}`));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export interface SignupResult {
  status: number;
  body: { ok: boolean; error?: string; fields?: Record<string, string> };
}

export async function handleSignup({ body, db, now }: { body: unknown; db: Db | undefined; now: number }): Promise<SignupResult> {
  const ok: SignupResult = { status: 200, body: { ok: true } };
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { status: 400, body: { ok: false, error: 'invalid' } };
  const b = body as Record<string, unknown>;
  if (typeof b.website === 'string' && b.website.trim() !== '') return ok; // the field only a bot fills in

  const fields: Record<string, string> = {};
  const name = clean(b.name, 100);
  if (name.length < 2) fields.name = 'invalid';
  const whatsapp = phoneDigits(b.whatsapp);
  if (!whatsapp) fields.whatsapp = 'invalid';
  const email = clean(b.email, 254).toLowerCase();
  if (email && !EMAIL.test(email)) fields.email = 'invalid';
  const interests = Array.isArray(b.interests) ? b.interests : [];
  if (!interests.every((i) => (INTERESTS as readonly unknown[]).includes(i))) fields.interests = 'invalid';
  if (b.consent !== true) fields.consent = 'required';
  if (b.emailConsent === true && !email) fields.email = 'required';
  if (Object.keys(fields).length) return { status: 400, body: { ok: false, error: 'invalid', fields } };

  if (!db) return { status: 503, body: { ok: false, error: 'unavailable' } };
  // No link, a used or revoked one, and the wrong number all answer the same.
  const refused: SignupResult = { status: 403, body: { ok: false, error: 'not_invited' } };
  const code = typeof b.token === 'string' && b.token.length <= 40 ? b.token.toUpperCase().replace(/[\s-]/g, '') : '';
  if (!LINK_CODE.test(code)) return refused;
  try {
    // The cap answers first and the same for everyone, so a 429 says nothing about this number.
    const load = await db
      .prepare(`SELECT (SELECT COUNT(*) FROM vip_requests WHERE created_at > ?) AS recent, (SELECT COUNT(*) FROM vip_requests WHERE status = 'pending') AS pending`)
      .bind(now - 60_000)
      .first<{ recent: number; pending: number }>();
    if (Number(load?.recent) >= RATE_PER_MINUTE || Number(load?.pending) >= MAX_PENDING) return { status: 429, body: { ok: false, error: 'rate_limited' } };
    const link = await db
      .prepare(`SELECT id, whatsapp FROM vip_signup_links WHERE code_hash = ? AND used_at IS NULL AND revoked_at IS NULL AND tries < ? AND (expires_at IS NULL OR expires_at > ?)`)
      .bind(await hashJoinCode(code), MAX_TRIES, now)
      .first<{ id: number; whatsapp: string }>();
    if (!link) return refused;
    if (link.whatsapp !== whatsapp) {
      await db.prepare(`UPDATE vip_signup_links SET tries = tries + 1 WHERE id = ?`).bind(link.id).run();
      return refused;
    }
    const agreed = b.emailConsent === true;
    // Claiming the link first makes it single use: a second tap changes nothing.
    const claim = await db.prepare(`UPDATE vip_signup_links SET used_at = ?, name = '', whatsapp = '' WHERE id = ? AND used_at IS NULL`).bind(now, link.id).run();
    if (!claim.meta?.changes) return refused;
    try {
      // A number that is still waiting is not queued twice.
      await db
        .prepare(
          `INSERT INTO vip_requests (name, whatsapp, email, interests, lang, consent_at, consent_version, email_consent_at, email_consent_version, created_at)
           SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
           WHERE NOT EXISTS (SELECT 1 FROM vip_requests WHERE whatsapp = ? AND status = 'pending')`,
        )
        .bind(
          name, whatsapp, email, INTERESTS.filter((k) => interests.includes(k)).join(','), b.lang === 'en' ? 'en' : 'es',
          now, CONSENT_VERSION, agreed ? now : null, agreed ? CONSENT_VERSION : '', now, whatsapp,
        )
        .run();
    } catch (e) {
      // Nothing was saved: give the link back so the person can try again.
      await db.prepare(`UPDATE vip_signup_links SET used_at = NULL, whatsapp = ? WHERE id = ?`).bind(whatsapp, link.id).run();
      throw e;
    }
    return ok;
  } catch {
    return { status: 503, body: { ok: false, error: 'unavailable' } }; // never echo a database error
  }
}
