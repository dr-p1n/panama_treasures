// "Comparte tu pieza" on /consulta-digital, pure: what a visitor may type, the handler that saves it to D1 first, and
// the three copies sent afterwards (a notice to the team, a confirmation to the client, a Google Sheet row). No imports on
// purpose, so `node --test` runs it without Next or a bundler (scripts/test-consulta-share.mjs) and the edge route stays
// a thin wrapper.
//
// Order matters: the row is saved FIRST and is the source of truth. A failed e-mail or Sheet never loses a consultation
// and never blocks the client. What is stored: the name, one contact (WhatsApp digits or an e-mail), the product and what
// the person chose. Never the IP address, the browser or anything the person did not type.

export type Product = 'quilate' | 'buril';
export type Certainty = '' | 'documentada' | 'probable' | 'por_identificar';
export type Channel = 'sent' | 'skipped' | 'failed';

/** What the form offers per product. Quilate's keys mirror src/data/consulta-rubric.json (a test checks it). */
export const MATERIALS: Record<Product, ReadonlyArray<{ key: string; name: string }>> = {
  quilate: [
    { key: 'oro', name: 'Oro' },
    { key: 'plata', name: 'Plata' },
    { key: 'platino', name: 'Platino' },
    { key: 'diamante', name: 'Diamante' },
    { key: 'esmeralda', name: 'Esmeralda' },
    { key: 'rubi', name: 'Rubí' },
    { key: 'zafiro', name: 'Zafiro' },
    { key: 'otra_gema', name: 'Otra gema' },
    { key: 'no_se', name: 'No sé' },
  ],
  buril: [
    { key: 'joyeria', name: 'Joyería' },
    { key: 'reloj', name: 'Reloj' },
  ],
};
export const CERTAINTY: ReadonlyArray<{ key: Exclude<Certainty, ''>; name: string }> = [
  { key: 'documentada', name: 'Documentada' },
  { key: 'probable', name: 'Probable' },
  { key: 'por_identificar', name: 'Por identificar' },
];
export const OWNER: Record<Product, string> = { quilate: 'Daniel', buril: 'Dario' };

/**
 * The consent line next to the form. Fixed in code on purpose: nobody edits legal text from the admin. It follows the privacy
 * policy's basis (consentimiento expreso del titular, Ley 81 de 2019) and its ARCO rights. Change the wording only with the
 * shop's say-so, and bump the version: each row records which version the person accepted.
 */
export const CONSENT_VERSION = 'v1';
export const CONSENT_TEXT = {
  es: 'Acepto que Panama Treasures guarde mi nombre, mi contacto y lo que indico de mi pieza para responderme sobre esta consulta, conforme a la Ley 81 de 2019. Puedo ejercer mis derechos de acceso, rectificación, cancelación y oposición (ARCO) en cualquier momento.',
  en: 'I agree that Panama Treasures may store my name, my contact and what I say about my piece to reply to me about this consultation, in line with Law 81 of 2019. I can exercise my access, rectification, cancellation and opposition (ARCO) rights at any time.',
} as const;

/** At most this many new shares in any 60 seconds in total; the rest are told to try again. */
export const RATE_PER_MINUTE = 20;
/** The same contact sharing the same product again inside this window is a quiet no-op. */
export const REPEAT_WINDOW_MS = 24 * 60 * 60 * 1000;
const MAX_BODY_BYTES = 4 * 1024;

export interface Share {
  product: Product;
  material: string;
  certainty: Certainty;
  name: string;
  contact: string;
  lang: 'es' | 'en';
}

const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;
const EMAIL = /^[^\s@<>"',;]{1,64}@[^\s@<>"',;]{1,190}\.[^\s@<>"',;]{2,}$/;
const clean = (v: unknown, max: number): string =>
  typeof v === 'string' ? v.replace(CONTROL, '').replace(/[ \t]+/g, ' ').trim().slice(0, max) : '';

export const bodyTooLarge = (text: string): boolean => text.length > MAX_BODY_BYTES;
export const isEmail = (s: string): boolean => EMAIL.test(s);

/** Validate what a visitor typed. Returns the clean record, or { fields } with a code per bad field (never the value). */
export function parseShare(body: unknown): { ok: true; value: Share } | { ok: false; fields: Record<string, string> } {
  const b = body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
  const fields: Record<string, string> = {};

  const product: Product | '' = b.product === 'quilate' || b.product === 'buril' ? b.product : '';
  if (!product) fields.product = 'invalid';

  const material = typeof b.material === 'string' ? b.material : '';
  if (product && !MATERIALS[product].some((m) => m.key === material)) fields.material = 'invalid';

  // Certainty is Quilate's reading level; Buril has none, so it is stored empty whatever is posted.
  let certainty: Certainty = '';
  if (product === 'quilate') {
    const c = typeof b.certainty === 'string' ? b.certainty : '';
    if (CERTAINTY.some((x) => x.key === c)) certainty = c as Certainty;
    else fields.certainty = 'invalid';
  }

  const name = clean(b.name, 100);
  if (name.length < 2) fields.name = 'invalid';

  // One contact: an e-mail, or a WhatsApp number ("+507 6000-0000" and "50760000000" are the same number). A number is
  // stored as digits, as typed: it is never guessed or completed with a country code.
  const rawContact = clean(b.contact, 254);
  let contact = '';
  if (isEmail(rawContact)) contact = rawContact.toLowerCase();
  else {
    const digits = rawContact.replace(/[\s().-]/g, '').replace(/^\+/, '');
    if (/^\d{8,15}$/.test(digits)) contact = digits;
  }
  if (!contact) fields.contact = 'invalid';

  if (b.consent !== true) fields.consent = 'required';
  const lang = b.lang === 'en' ? 'en' : 'es';

  if (Object.keys(fields).length) return { ok: false, fields };
  return { ok: true, value: { product: product as Product, material, certainty, name, contact, lang } };
}

/** What the handler needs of D1 (and of a test double). */
export interface Db {
  prepare(sql: string): {
    bind(...values: unknown[]): {
      run(): Promise<{ meta?: { changes?: number; last_row_id?: number } }>;
      first<T = unknown>(): Promise<T | null>;
    };
  };
}

export interface HandlerResult {
  status: number;
  body: { ok: boolean; error?: string; fields?: Record<string, string> };
  /** Set only when a NEW row was saved: the copies to send after the reply. */
  saved?: { id: number; share: Share; createdAt: number };
}

const fail = (status: number, error: string, fields?: Record<string, string>): HandlerResult => ({ status, body: { ok: false, error, ...(fields ? { fields } : {}) } });

/**
 * Save one share. A repeat of the same contact for the same product inside 24 hours is a quiet success (it never reveals who
 * has shared), a filled honeypot is a quiet success that stores nothing, and the per-minute cap is part of the insert
 * itself, so two requests at once cannot both slip under it.
 */
export async function handleShare(args: { body: unknown; db: Db | undefined; now: number }): Promise<HandlerResult> {
  const { body, db, now } = args;
  const raw = body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
  if (typeof raw.website === 'string' && raw.website.trim() !== '') return { status: 200, body: { ok: true } }; // only a bot fills this

  const parsed = parseShare(body);
  if (!parsed.ok) return fail(400, 'invalid', parsed.fields);
  if (!db) return fail(503, 'unavailable');
  const s = parsed.value;

  try {
    const res = await db
      .prepare(
        `INSERT INTO consulta_shares (product, material, certainty, name, contact, lang, consent_at, consent_version, created_at)
         SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?
         WHERE (SELECT COUNT(*) FROM consulta_shares WHERE created_at > ?) < ?
           AND NOT EXISTS (SELECT 1 FROM consulta_shares WHERE product = ? AND contact = ? AND created_at > ?)`,
      )
      .bind(s.product, s.material, s.certainty, s.name, s.contact, s.lang, now, CONSENT_VERSION, now, now - 60_000, RATE_PER_MINUTE, s.product, s.contact, now - REPEAT_WINDOW_MS)
      .run();
    if ((res.meta?.changes ?? 0) === 1) {
      return { status: 200, body: { ok: true }, saved: { id: Number(res.meta?.last_row_id ?? 0), share: s, createdAt: now } };
    }
    // Nothing inserted: either this person already shared this a moment ago (fine, say nothing) or the minute's cap is full.
    const existing = await db
      .prepare(`SELECT 1 AS found FROM consulta_shares WHERE product = ? AND contact = ? AND created_at > ?`)
      .bind(s.product, s.contact, now - REPEAT_WINDOW_MS)
      .first<{ found: number }>();
    return existing ? { status: 200, body: { ok: true } } : fail(429, 'rate_limited');
  } catch {
    return fail(503, 'unavailable'); // never echo a database error to a visitor
  }
}

// ── The copies sent after the row is saved ──────────────────────────────────────────────────────────────────────────────

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const nameOf = (list: ReadonlyArray<{ key: string; name: string }>, key: string): string => list.find((x) => x.key === key)?.name ?? key;
const productName = (p: Product): string => (p === 'quilate' ? 'Quilate' : 'Buril');

/** A cell that starts with = + - @ would run as a formula in a spreadsheet: store it as text. */
export const sheetSafe = (v: string): string => (/^[=+\-@\t\r]/.test(v) ? `'${v}` : v);

/** The Sheet is a mirror, not the source: date (Panama time), product, material, certainty, name, contact. */
export function sheetRow(s: Share, createdAt: number): Record<string, string> {
  const day = new Date(createdAt - 5 * 3600_000).toISOString().replace('T', ' ').slice(0, 16); // Panama is UTC-5, no DST
  return {
    date: day,
    product: productName(s.product),
    material: nameOf(MATERIALS[s.product], s.material),
    certainty: s.certainty ? nameOf(CERTAINTY, s.certainty) : '',
    name: sheetSafe(s.name),
    contact: sheetSafe(s.contact),
  };
}

export interface MailMessage { to: string; subject: string; html: string; text: string; replyTo?: string }

/** The notice for Daniel (Quilate) or Dario (Buril). The address comes from a secret, never from code. */
export function teamMail(s: Share, to: string): MailMessage {
  const lines = [
    `Producto: ${productName(s.product)}`,
    `Material: ${nameOf(MATERIALS[s.product], s.material)}`,
    ...(s.certainty ? [`Certeza: ${nameOf(CERTAINTY, s.certainty)}`] : []),
    `Nombre: ${s.name}`,
    `Contacto: ${s.contact}`,
    `Idioma: ${s.lang}`,
  ];
  return {
    to,
    subject: `Nueva consulta digital (${productName(s.product)}): ${s.name}`,
    text: `${lines.join('\n')}\n\nLa persona aceptó que la contactemos. Es una primera lectura sin ver la pieza.`,
    html: `<p>${lines.map(esc).join('<br>')}</p><p>La persona aceptó que la contactemos. Es una primera lectura sin ver la pieza.</p>`,
  };
}

/** The confirmation to the client, only when the contact is an e-mail. No prices, no promises about a value. */
export function clientMail(s: Share): MailMessage | null {
  if (!isEmail(s.contact)) return null;
  const owner = OWNER[s.product];
  const en = s.lang === 'en';
  const subject = en ? 'We received your piece' : 'Recibimos tu pieza';
  const text = en
    ? `Hello ${s.name},\n\nThank you for sharing your piece. ${owner} will review it and reply to you. This is a first reading without seeing the piece; only an in-person review confirms it.\n\nPanama Treasures`
    : `Hola ${s.name},\n\nGracias por compartir tu pieza. ${owner} la revisará y te responderá. Es una primera lectura sin ver la pieza; solo la revisión en persona la confirma.\n\nPanama Treasures`;
  return { to: s.contact, subject, text, html: text.split('\n\n').map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('') };
}

export interface Notifier {
  /** Resend key and sender; without them every mail is 'skipped'. */
  resendKey?: string;
  from?: string;
  /** Where a client's reply to the confirmation goes (a secret). The sending address has no mailbox, so without this a reply would bounce. */
  replyTo?: string;
  /** Team addresses per product (secrets). */
  notify?: Partial<Record<Product, string>>;
  /** An Apps Script (or similar) URL that appends a row; without it the Sheet is 'skipped'. */
  sheetWebhook?: string;
  /** Shared secret the Apps Script checks, so only this site can add rows (an Apps Script web app cannot read headers, so it travels in the body). */
  sheetToken?: string;
  fetch: (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{ ok: boolean; text?: () => Promise<string> }>;
}

async function send(n: Notifier, m: MailMessage): Promise<Channel> {
  if (!n.resendKey || !n.from) return 'skipped';
  try {
    const r = await n.fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${n.resendKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: n.from, to: [m.to], subject: m.subject, html: m.html, text: m.text, ...(m.replyTo ? { reply_to: m.replyTo } : {}) }),
    });
    return r.ok ? 'sent' : 'failed';
  } catch {
    return 'failed';
  }
}

/**
 * An Apps Script web app answers 200 even when it refuses the row ({"ok":false,"error":"forbidden"} for a wrong token) and even when
 * the deployment is not public (an HTML sign-in page). So an HTTP 200 is not enough: the row counts as written only when the reply is
 * JSON with ok === true.
 */
async function sheetConfirmed(r: { ok: boolean; text?: () => Promise<string> }): Promise<boolean> {
  if (!r.ok || !r.text) return false;
  try {
    return (JSON.parse(await r.text()) as { ok?: unknown } | null)?.ok === true;
  } catch {
    return false;
  }
}

/** Send the three copies. Never throws: each channel reports its own status, and a failure of one does not stop the others. */
export async function notifyAll(n: Notifier, s: Share, createdAt: number): Promise<{ mailTeam: Channel; mailClient: Channel; sheet: Channel }> {
  const teamTo = n.notify?.[s.product];
  const mailTeam: Channel = teamTo ? await send(n, teamMail(s, teamTo)) : 'skipped';
  const cm = clientMail(s);
  const mailClient: Channel = cm ? await send(n, n.replyTo ? { ...cm, replyTo: n.replyTo } : cm) : 'skipped';
  let sheet: Channel = 'skipped';
  if (n.sheetWebhook) {
    try {
      const r = await n.fetch(n.sheetWebhook, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: n.sheetToken ?? '', ...sheetRow(s, createdAt) }) });
      sheet = (await sheetConfirmed(r)) ? 'sent' : 'failed';
    } catch {
      sheet = 'failed';
    }
  }
  return { mailTeam, mailClient, sheet };
}
