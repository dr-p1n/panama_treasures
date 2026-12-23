// VIP e-mail, admin side, pure except for `sendMail` (which takes a fetch). Two kinds: the invitation link (at creation, because the link is shown
// once) and a catalog announcement the team writes and sends on purpose. Nobody is e-mailed without a recorded e-mail consent, and every e-mail
// carries a one-click way to opt out. Tested with node --test; the opt-out itself lives on the public side (src/lib/vip-email-logic.ts).
import { SITE_ORIGIN, isEmail } from './vip.js';

export { isEmail };

/** The fixed wording the team reads to the client (or the client accepts) before e-mail is switched on. Bump the version when it changes. */
export const EMAIL_CONSENT_VERSION = 'v1';
export const EMAIL_CONSENT_TEXT = 'El cliente aceptó recibir por e-mail las invitaciones y los avisos de catálogos de Panama Treasures, conforme a la Ley 81 de 2019, y puede darse de baja en cualquier momento (cada e-mail trae un enlace) o ejercer sus derechos ARCO.';

const TOKEN_ALPHABET = 'abcdefghijkmnpqrstuvwxyz23456789'; // 32 symbols, no look-alikes: 256 is a multiple of 32, so no modulo bias
export const TOKEN_RE = /^[a-z0-9]{24}$/;
export const newToken = () => [...crypto.getRandomValues(new Uint8Array(24))].map((b) => TOKEN_ALPHABET[b % 32]).join('');
/** The page the client opens from the e-mail (the token after # never reaches a log) and the one-click endpoint mail apps call (RFC 8058). */
export const unsubscribeLink = (token) => `${SITE_ORIGIN}/vip/baja#t=${token}`;
export const oneClickLink = (token) => `${SITE_ORIGIN}/api/vip/unsubscribe?t=${token}`;

/** A client may be e-mailed only with an address, a recorded consent, a token and no opt-out. */
export const isEmailable = (r) => Boolean(r && r.email && r.email_consent_on && r.email_token && r.email_optout_at == null);

/**
 * The e-mail columns after a create or an edit. `d` carries `email` and/or `emailConsent`; `today` is the Panama day. Rules:
 * consent is (re)recorded only when the client was not consenting before (first time, or after an opt-out), so saving other fields never moves the
 * date; no address means no consent; an opt-out stays until the team records a new consent.
 */
export function emailColumns(existing, d, today) {
  const email = 'email' in d ? d.email : existing.email || '';
  const wantsConsent = 'emailConsent' in d ? d.emailConsent : existing.email_consent_on != null;
  const was = existing.email_consent_on != null && existing.email_optout_at == null;
  const out = { email, email_consent_on: existing.email_consent_on ?? null, email_consent_version: existing.email_consent_version || '', email_optout_at: existing.email_optout_at ?? null, email_token: existing.email_token || '' };
  if (email && wantsConsent) {
    if (!was) { out.email_consent_on = today; out.email_consent_version = EMAIL_CONSENT_VERSION; out.email_optout_at = null; }
  } else { out.email_consent_on = null; out.email_consent_version = ''; }
  if (email && !out.email_token) out.email_token = newToken();
  return out;
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const html = (text) => text.split('\n\n').map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
const footer = (token) => `Si no desea recibir más mensajes, puede darse de baja aquí: ${unsubscribeLink(token)}\nIf you no longer wish to receive messages, you can unsubscribe here: ${unsubscribeLink(token)}`;
const headers = (token) => ({ 'List-Unsubscribe': `<${oneClickLink(token)}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' });

/** The invitation, in Spanish and English. The link is personal and works until it is revoked or expires. */
export function inviteMail(client, link) {
  const text = [
    `Hola ${client.name},`,
    `Le compartimos su invitación privada a Panama Treasures: piezas reservadas para clientes invitados, antes de publicarlas.\n${link}\nEl enlace es personal; le pedimos no compartirlo.`,
    `Hello ${client.name},\nHere is your private invitation to Panama Treasures: pieces held for invited clients before they are published.\n${link}\nThe link is personal; please do not share it.`,
    footer(client.email_token),
    'Panama Treasures',
  ].join('\n\n');
  return { to: client.email, subject: 'Su invitación privada a Panama Treasures / Your private invitation', text, html: html(text), headers: headers(client.email_token) };
}

/** A catalog announcement the team wrote: one subject, a body in Spanish and/or English, an optional link on panamatreasures.com. */
export function announcementMail(client, a) {
  const parts = [`Hola ${client.name},`, a.bodyEs, a.linkUrl ? a.linkUrl : '', a.bodyEn ? `Hello ${client.name},\n${a.bodyEn}` : '', footer(client.email_token), 'Panama Treasures'].filter(Boolean);
  const text = parts.join('\n\n');
  return { to: client.email, subject: a.subject, text, html: html(text), headers: headers(client.email_token) };
}

// Only an HTTP code and an error name reach the log: never the address, the link, the key or Resend's message (it can quote the address).
const errorName = (v) => (typeof v === 'string' && /^[A-Za-z_]{1,60}$/.test(v) ? v : 'unknown');

/** 'sent' | 'failed' | 'skipped' (no key or sender configured). Never throws. */
export async function sendMail(env, m, doFetch = (u, i) => globalThis.fetch(u, i)) {
  if (!env.RESEND_API_KEY || !env.VIP_MAIL_FROM) return 'skipped';
  try {
    const r = await doFetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: env.VIP_MAIL_FROM, to: [m.to], subject: m.subject, html: m.html, text: m.text, headers: m.headers }),
      signal: AbortSignal.timeout(8000),
    });
    if (r.ok) return 'sent';
    const body = await r.json?.().catch(() => null);
    console.error('vip mail failed', r.status, errorName(body?.name));
    return 'failed';
  } catch (err) {
    console.error('vip mail failed', 'no response', errorName(err?.name));
    return 'failed';
  }
}

const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;
const line = (v, max) => (typeof v === 'string' ? v.replace(CONTROL, '').replace(/\s+/g, ' ').trim().slice(0, max) : '');
const para = (v, max) => (typeof v === 'string' ? v.replace(CONTROL, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, max) : '');
export const MAX_PER_SEND = 25; // one Worker request sends at most this many; the screen says how many are left

/** An announcement from the screen: { batch, subject, bodyEs, bodyEn, linkUrl, confirm } or { err }. */
export function parseAnnouncement(body) {
  const bad = (fields) => ({ err: { status: 400, code: 'invalid', fields } });
  if (!body || typeof body !== 'object' || Array.isArray(body)) return bad({ body: 'object' });
  const f = {};
  const batch = typeof body.batch === 'string' ? body.batch.trim() : '';
  if (!/^[a-z0-9-]{8,40}$/.test(batch)) f.batch = 'invalid';
  const subject = line(body.subject, 150);
  if (subject.length < 3) f.subject = 'invalid';
  const bodyEs = para(body.bodyEs, 3000);
  const bodyEn = para(body.bodyEn, 3000);
  if (!bodyEs && !bodyEn) f.bodyEs = 'required';
  let linkUrl = '';
  if (body.linkUrl) { linkUrl = line(body.linkUrl, 300); if (!/^https:\/\/(www\.)?panamatreasures\.com(\/[^\s]*)?$/.test(linkUrl)) f.linkUrl = 'invalid'; }
  if (typeof body.confirm !== 'boolean' && body.confirm !== undefined) f.confirm = 'invalid';
  return Object.keys(f).length ? bad(f) : { batch, subject, bodyEs, bodyEn, linkUrl, confirm: body.confirm === true };
}

/** "ana.perez@gmail.com" -> "a•••@gmail.com": the team sees who gets the e-mail without the full address on screen. */
export const maskEmail = (e) => { const [u, d] = String(e).split('@'); return `${(u || '').slice(0, 1)}•••@${d || ''}`; };
