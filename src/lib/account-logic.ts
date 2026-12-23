// Customer account (Panama Treasures 3.0), pure: e-mail + 6-digit PIN sign-in, the Ley 81 consent record and the session. No imports on purpose,
// so `node --test` runs it without Next (scripts/test-account.mjs) and the routes stay thin wrappers.
//
// What this guarantees (each has a test):
//  * A PIN is stored only as an HMAC keyed with a server secret (ACCOUNT_PIN_PEPPER). Without the secret a database copy cannot be used to log in.
//  * A PIN lives 10 minutes, works once, and locks after 5 wrong tries. At most 3 PINs per address in 15 minutes.
//  * One single entry: any address gets a PIN and the same answer, so asking never says whether it has an account. Only whoever reads that mailbox
//    learns it is new, and is then asked for name, WhatsApp and consent. That question does not spend the PIN.
//  * A customer row exists only after the e-mail was proven with a PIN AND the person ticked the consent (name, WhatsApp, version of the text).
//  * The session cookie holds a random token; only its SHA-256 is stored. Nothing here reads or stores an IP address.

export const CONSENT_VERSION = 'privacidad-2026-12'; // the version of the wording shown next to the tick box (src/app/cuenta)
export const PIN_TTL_MS = 10 * 60_000;
export const PIN_MAX_TRIES = 5;
export const PIN_MAX_REQUESTS = 3;
export const PIN_REQUEST_WINDOW_MS = 15 * 60_000;
export const SESSION_TTL_MS = 30 * 24 * 60 * 60_000;
export const SESSION_COOKIE = 'pt_session';

export interface Db {
  prepare(sql: string): {
    bind(...values: unknown[]): {
      run(): Promise<{ meta?: { changes?: number; last_row_id?: number } }>;
      first<T = unknown>(): Promise<T | null>;
      all<T = unknown>(): Promise<{ results?: T[] }>;
    };
  };
}

export interface Customer {
  id: number;
  email: string;
  name: string;
  whatsapp: string;
}

export interface Result<B = Record<string, unknown>> {
  status: number;
  body: { ok: boolean; error?: string } & B;
}

const EMAIL_RE = /^[^\s@<>"',;]{1,64}@[^\s@<>"',;]{1,255}\.[^\s@<>"',;]{2,}$/;
export const normEmail = (v: unknown): string => (typeof v === 'string' ? v.trim().toLowerCase() : '');
export const isEmail = (v: string): boolean => v.length <= 254 && EMAIL_RE.test(v);

/** WhatsApp number: digits only, with country code, 8 to 15 digits. '' when it cannot be one. */
export function normWhatsapp(v: unknown): string {
  if (typeof v !== 'string') return '';
  const d = v.replace(/\D/g, '');
  return d.length >= 8 && d.length <= 15 ? d : '';
}

const CONTROL = /[\u0000-\u001f\u007f]/g;
export const cleanName = (v: unknown): string => (typeof v === 'string' ? v.replace(CONTROL, '').replace(/\s+/g, ' ').trim().slice(0, 80) : '');

const hex = (buf: ArrayBuffer): string => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message)));
}

export const hashPin = (email: string, pin: string, pepper: string): Promise<string> => hmacHex(pepper, `pt-pin:${email}:${pin}`);

export async function hashToken(token: string): Promise<string> {
  return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`pt-session:${token}`)));
}

/** Six digits, uniform (no modulo bias). */
export function newPin(): string {
  const limit = 4_294_967_296 - (4_294_967_296 % 1_000_000);
  const a = new Uint32Array(1);
  do crypto.getRandomValues(a); while (a[0] >= limit);
  return String(a[0] % 1_000_000).padStart(6, '0');
}

export function newToken(): string {
  const b = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

/** The e-mail with the PIN. DRAFT wording: Julio approves it before anything is committed. */
export function buildPinMail(pin: string, purpose: 'login' | 'change' = 'login'): { subject: string; text: string; html: string } {
  const minutes = PIN_TTL_MS / 60_000;
  const what = purpose === 'change' ? 'confirmar su nuevo correo en Mi Bóveda' : 'entrar a Panama Treasures';
  const text =
    `Su código para ${what} es ${pin}\n\n` +
    `Vence en ${minutes} minutos y sirve una sola vez. Si usted no lo pidió, ignore este correo: sin el código nadie puede entrar a su cuenta.\n\n` +
    `Panama Treasures · Ciudad de Panamá`;
  const html =
    `<div style="font-family:Arial,Helvetica,sans-serif;background:#0E0D0B;color:#F3EEE3;padding:32px;max-width:480px">` +
    `<p style="margin:0 0 16px;color:#C9C2B3">Su código para ${what}:</p>` +
    `<p style="margin:0 0 24px;font-size:34px;letter-spacing:8px;color:#D9B44A;font-weight:bold">${pin}</p>` +
    `<p style="margin:0 0 8px;color:#C9C2B3">Vence en ${minutes} minutos y sirve una sola vez.</p>` +
    `<p style="margin:0;color:#C9C2B3">Si usted no lo pidió, ignore este correo: sin el código nadie puede entrar a su cuenta.</p></div>`;
  return { subject: purpose === 'change' ? `Confirme su nuevo correo: ${pin}` : `Su código de acceso: ${pin}`, text, html };
}

export type MailStatus = 'sent' | 'failed' | 'skipped';

/** The e-mail sent once, when the account is created. Wording approved by Julio. */
export function buildWelcomeMail(name: string): { subject: string; text: string; html: string } {
  const url = 'https://panamatreasures.com/cuenta';
  const hello = `Hola ${name},`;
  const open = 'Ya creaste tu Bóveda en Panama Treasures. Ahí ves tus lingotes y aportes, armas tu lista de deseos y la compartes.';
  const enter = 'Entra cuando quieras con tu correo; te enviamos un código cada vez:';
  const notYou = 'Si no creaste esta cuenta, responde a este correo.';
  const sign = 'Panama Treasures · Ciudad de Panamá';
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const p = 'margin:0 0 16px;color:#C9C2B3';
  const html =
    `<div style="font-family:Arial,Helvetica,sans-serif;background:#0E0D0B;color:#F3EEE3;padding:32px;max-width:480px">` +
    `<p style="${p}">${esc(hello)}</p><p style="${p}">${open}</p><p style="${p}">${enter}<br><a href="${url}" style="color:#D9B44A">${url}</a></p>` +
    `<p style="${p}">${notYou}</p><p style="margin:0;color:#C9C2B3">${sign}</p></div>`;
  return { subject: 'Tu Bóveda ya está abierta', text: `${hello}\n\n${open}\n\n${enter}\n${url}\n\n${notYou}\n\n${sign}`, html };
}

const unavailable = (): Result => ({ status: 503, body: { ok: false, error: 'unavailable' } });

export async function findCustomerByEmail(db: Db, email: string): Promise<Customer | null> {
  const r = await db
    .prepare(`SELECT id, email, name, whatsapp FROM customers WHERE email = ? AND anonymized_at IS NULL`)
    .bind(email)
    .first<Record<string, unknown>>();
  return r ? { id: Number(r.id), email: String(r.email), name: String(r.name ?? ''), whatsapp: String(r.whatsapp ?? '') } : null;
}

async function tooManyPins(db: Db, email: string, now: number): Promise<boolean> {
  const recent = await db.prepare(`SELECT COUNT(*) AS n FROM login_codes WHERE email = ? AND created_at > ?`).bind(email, now - PIN_REQUEST_WINDOW_MS).first<{ n: number }>();
  return Number(recent?.n ?? 0) >= PIN_MAX_REQUESTS;
}

/** Step 1: ask for a PIN. The same mail and the same answer whether or not the address has an account. */
export async function requestPin(args: {
  email: unknown;
  db: Db | undefined;
  pepper: string | undefined;
  now: number;
  send: (to: string, mail: { subject: string; text: string; html: string }, pin: string) => Promise<MailStatus>;
}): Promise<Result> {
  const { db, pepper, now } = args;
  const email = normEmail(args.email);
  if (!isEmail(email)) return { status: 400, body: { ok: false, error: 'invalid' } };
  if (!db || !pepper) return unavailable();
  try {
    await db.prepare(`DELETE FROM login_codes WHERE created_at < ?`).bind(now - 24 * 60 * 60_000).run();
    if (await tooManyPins(db, email, now)) return { status: 429, body: { ok: false, error: 'too_many' } };

    const pin = newPin();
    await db
      .prepare(`INSERT INTO login_codes (email, code_hash, attempts, created_at, expires_at) VALUES (?, ?, 0, ?, ?)`)
      .bind(email, await hashPin(email, pin, pepper), now, now + PIN_TTL_MS)
      .run();
    const status = await args.send(email, buildPinMail(pin), pin);
    if (status !== 'sent') return { status: 503, body: { ok: false, error: 'mail' } };
    return { status: 200, body: { ok: true } };
  } catch {
    return unavailable(); // never echo a database error
  }
}

/** The id of the live code that matches this PIN, or 0: newest unused code, not expired, under the try limit, the try counted before comparing. */
async function matchPin(db: Db, email: string, pin: string, pepper: string, now: number): Promise<number> {
  const row = await db
    .prepare(`SELECT id, code_hash, attempts, expires_at FROM login_codes WHERE email = ? AND used_at IS NULL ORDER BY id DESC LIMIT 1`)
    .bind(email)
    .first<{ id: number; code_hash: string; attempts: number; expires_at: number }>();
  if (!row || Number(row.expires_at) <= now || Number(row.attempts) >= PIN_MAX_TRIES) return 0;
  // Count the try BEFORE comparing, and only if still under the limit, so parallel guesses cannot beat the lock.
  const tried = await db.prepare(`UPDATE login_codes SET attempts = attempts + 1 WHERE id = ? AND used_at IS NULL AND attempts < ?`).bind(row.id, PIN_MAX_TRIES).run();
  if ((tried.meta?.changes ?? 0) !== 1) return 0;
  return sameText(String(row.code_hash), await hashPin(email, pin, pepper)) ? Number(row.id) : 0;
}

/** Marks the code used. False when a second request with the same PIN lost the race. */
async function spendPin(db: Db, id: number, now: number): Promise<boolean> {
  const used = await db.prepare(`UPDATE login_codes SET used_at = ? WHERE id = ? AND used_at IS NULL`).bind(now, id).run();
  return (used.meta?.changes ?? 0) === 1;
}

/** Checks a PIN and spends it in one go. */
async function consumePin(db: Db, email: string, pin: string, pepper: string, now: number): Promise<boolean> {
  const id = await matchPin(db, email, pin, pepper, now);
  return id > 0 && spendPin(db, id, now);
}

export interface Registration {
  name?: unknown;
  whatsapp?: unknown;
  consent?: unknown;
}

/**
 * Step 2: the PIN. Logs in; for a new address it also creates the account, but only with name, WhatsApp and the tick box. A right PIN for a new address
 * without them answers `registration_incomplete` and stays good (until it expires), so the screen can ask for them and send the same PIN again.
 */
export async function verifyPin(args: {
  email: unknown;
  pin: unknown;
  register?: Registration | null;
  db: Db | undefined;
  pepper: string | undefined;
  now: number;
}): Promise<Result<{ customer?: Customer }> & { token?: string; created?: Customer }> {
  const { db, pepper, now } = args;
  const email = normEmail(args.email);
  const pin = typeof args.pin === 'string' ? args.pin.replace(/\s/g, '') : '';
  if (!isEmail(email) || !/^\d{6}$/.test(pin)) return { status: 400, body: { ok: false, error: 'invalid' } };
  if (!db || !pepper) return { status: 503, body: { ok: false, error: 'unavailable' } };
  const refuse = { status: 401, body: { ok: false, error: 'invalid_pin' } };
  try {
    const codeId = await matchPin(db, email, pin, pepper, now);
    if (!codeId) return refuse;

    let customer = await findCustomerByEmail(db, email);
    const reg = args.register;
    const name = cleanName(reg?.name);
    const whatsapp = normWhatsapp(reg?.whatsapp);
    if (!customer && (!reg || reg.consent !== true || !name || !whatsapp)) {
      // a right PIN is not a wrong try: give it back, so filling in the form cannot lock the person out
      await db.prepare(`UPDATE login_codes SET attempts = attempts - 1 WHERE id = ? AND attempts > 0`).bind(codeId).run();
      return { status: 400, body: { ok: false, error: 'registration_incomplete' } };
    }
    if (!(await spendPin(db, codeId, now))) return refuse;
    let created: Customer | undefined;
    if (!customer) {
      const ins = await db
        .prepare(`INSERT INTO customers (email, name, whatsapp, consent_on, consent_version, created_at, last_login_at) VALUES (?, ?, ?, ?, ?, ?, ?)`)
        .bind(email, name, whatsapp, now, CONSENT_VERSION, now, now)
        .run();
      const id = Number(ins.meta?.last_row_id ?? 0);
      if (!id) return unavailable();
      customer = { id, email, name, whatsapp };
      created = customer;
      await db.prepare(`INSERT INTO loyalty_events (entity, entity_id, field, actor, at) VALUES ('customer', ?, 'registered', 'client', ?)`).bind(String(id), now).run();
    } else {
      await db.prepare(`UPDATE customers SET last_login_at = ? WHERE id = ?`).bind(now, customer.id).run();
    }
    const token = newToken();
    await db
      .prepare(`INSERT INTO sessions (token_hash, customer_id, created_at, expires_at, last_seen_at) VALUES (?, ?, ?, ?, ?)`)
      .bind(await hashToken(token), customer.id, now, now + SESSION_TTL_MS, now)
      .run();
    return { status: 200, body: { ok: true, customer }, token, created };
  } catch {
    return { status: 503, body: { ok: false, error: 'unavailable' } };
  }
}

/** The value of one cookie in a Cookie header, or ''. */
export function readCookie(header: string | null | undefined, name: string): string {
  for (const part of String(header ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return '';
}

/** The customer behind a session token, or null (unknown, expired, revoked, anonymized). Used by every later screen and API of 3.0. */
export async function customerForToken(db: Db, token: string, now: number): Promise<Customer | null> {
  if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) return null;
  const h = await hashToken(token);
  const r = await db
    .prepare(
      `SELECT c.id, c.email, c.name, c.whatsapp, s.id AS sid, s.last_seen_at FROM sessions s JOIN customers c ON c.id = s.customer_id
       WHERE s.token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > ? AND c.anonymized_at IS NULL`,
    )
    .bind(h, now)
    .first<Record<string, unknown>>();
  if (!r) return null;
  if (now - Number(r.last_seen_at ?? 0) > 60 * 60_000) await db.prepare(`UPDATE sessions SET last_seen_at = ? WHERE id = ?`).bind(now, r.sid).run();
  return { id: Number(r.id), email: String(r.email), name: String(r.name ?? ''), whatsapp: String(r.whatsapp ?? '') };
}

export async function handleMe(args: { token: string; db: Db | undefined; now: number }): Promise<Result<{ customer?: Customer }>> {
  if (!args.db) return { status: 503, body: { ok: false, error: 'unavailable' } };
  try {
    const customer = await customerForToken(args.db, args.token, args.now);
    return customer ? { status: 200, body: { ok: true, customer } } : { status: 401, body: { ok: false, error: 'no_session' } };
  } catch {
    return { status: 503, body: { ok: false, error: 'unavailable' } };
  }
}

export async function handleLogout(args: { token: string; db: Db | undefined; now: number }): Promise<Result> {
  if (!args.db) return { status: 503, body: { ok: false, error: 'unavailable' } };
  try {
    if (args.token) await args.db.prepare(`UPDATE sessions SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL`).bind(args.now, await hashToken(args.token)).run();
    return { status: 200, body: { ok: true } };
  } catch {
    return { status: 503, body: { ok: false, error: 'unavailable' } };
  }
}

// ---- Profile: change WhatsApp / name, and change the e-mail (the e-mail is the key, so the NEW address must prove itself with a PIN) ----

type Send = (to: string, mail: { subject: string; text: string; html: string }, pin: string) => Promise<MailStatus>;

/** Name and WhatsApp, edited directly. Both are contact data only. */
export async function updateProfile(args: { token: string; name: unknown; whatsapp: unknown; db: Db | undefined; now: number }): Promise<Result<{ customer?: Customer }>> {
  const { db, now } = args;
  if (!db) return { status: 503, body: { ok: false, error: 'unavailable' } };
  try {
    const me = await customerForToken(db, args.token, now);
    if (!me) return { status: 401, body: { ok: false, error: 'no_session' } };
    const name = cleanName(args.name);
    const whatsapp = normWhatsapp(args.whatsapp);
    if (!name || !whatsapp) return { status: 400, body: { ok: false, error: 'invalid' } };
    await db.prepare(`UPDATE customers SET name = ?, whatsapp = ? WHERE id = ?`).bind(name, whatsapp, me.id).run();
    await db.prepare(`INSERT INTO loyalty_events (entity, entity_id, field, actor, at) VALUES ('customer', ?, 'profile_updated', 'client', ?)`).bind(String(me.id), now).run();
    return { status: 200, body: { ok: true, customer: { ...me, name, whatsapp } } };
  } catch {
    return { status: 503, body: { ok: false, error: 'unavailable' } };
  }
}

/** Change of e-mail, step 1: a PIN goes to the NEW address. Quiet when that address already belongs to another account (same answer, no mail). */
export async function requestEmailChange(args: { token: string; newEmail: unknown; db: Db | undefined; pepper: string | undefined; now: number; send: Send }): Promise<Result> {
  const { db, pepper, now } = args;
  const newEmail = normEmail(args.newEmail);
  if (!isEmail(newEmail)) return { status: 400, body: { ok: false, error: 'invalid' } };
  if (!db || !pepper) return unavailable();
  try {
    const me = await customerForToken(db, args.token, now);
    if (!me) return { status: 401, body: { ok: false, error: 'no_session' } };
    if (newEmail === me.email) return { status: 400, body: { ok: false, error: 'same_email' } };
    if (await tooManyPins(db, newEmail, now)) return { status: 429, body: { ok: false, error: 'too_many' } };
    if (await findCustomerByEmail(db, newEmail)) return { status: 200, body: { ok: true } }; // quiet: do not tell who has an account
    const pin = newPin();
    await db
      .prepare(`INSERT INTO login_codes (email, code_hash, attempts, created_at, expires_at) VALUES (?, ?, 0, ?, ?)`)
      .bind(newEmail, await hashPin(newEmail, pin, pepper), now, now + PIN_TTL_MS)
      .run();
    const status = await args.send(newEmail, buildPinMail(pin, 'change'), pin);
    return status === 'sent' ? { status: 200, body: { ok: true } } : { status: 503, body: { ok: false, error: 'mail' } };
  } catch {
    return unavailable();
  }
}

/** Change of e-mail, step 2: with the right PIN the address changes and every OTHER session of this customer is closed. */
export async function confirmEmailChange(args: { token: string; newEmail: unknown; pin: unknown; db: Db | undefined; pepper: string | undefined; now: number }): Promise<Result<{ customer?: Customer }>> {
  const { db, pepper, now } = args;
  const newEmail = normEmail(args.newEmail);
  const pin = typeof args.pin === 'string' ? args.pin.replace(/\s/g, '') : '';
  if (!isEmail(newEmail) || !/^\d{6}$/.test(pin)) return { status: 400, body: { ok: false, error: 'invalid' } };
  if (!db || !pepper) return unavailable();
  try {
    const me = await customerForToken(db, args.token, now);
    if (!me) return { status: 401, body: { ok: false, error: 'no_session' } };
    if (!(await consumePin(db, newEmail, pin, pepper, now))) return { status: 401, body: { ok: false, error: 'invalid_pin' } };
    try {
      await db.prepare(`UPDATE customers SET email = ? WHERE id = ?`).bind(newEmail, me.id).run();
    } catch {
      return { status: 409, body: { ok: false, error: 'taken' } }; // someone else confirmed the same address first (UNIQUE)
    }
    await db.prepare(`UPDATE sessions SET revoked_at = ? WHERE customer_id = ? AND token_hash != ? AND revoked_at IS NULL`).bind(now, me.id, await hashToken(args.token)).run();
    await db.prepare(`INSERT INTO loyalty_events (entity, entity_id, field, actor, at) VALUES ('customer', ?, 'email_changed', 'client', ?)`).bind(String(me.id), now).run();
    return { status: 200, body: { ok: true, customer: { ...me, email: newEmail } } };
  } catch {
    return unavailable();
  }
}
