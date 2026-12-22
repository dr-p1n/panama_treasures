// Appointments at the VIP room, pure: the hours grid, which slots can be asked for, the fixed consent text, the validation of a
// request and the handlers (list free slots, store a request). No imports on purpose, so `node --test` runs it without Next
// (scripts/test-appointments.mjs) and the Pages route stays a thin wrapper.
//
// The visitor only REQUESTS; the shop confirms by WhatsApp and has the last word. A slot holds at most CAPACITY *confirmed*
// appointments; requests never count toward it, so a full-looking slot is only ever one the shop has already agreed to twice.
// Personal data stored: name, WhatsApp, e-mail and message only if typed. Never the IP, the browser or anything not typed.

/** The shop's hours, Panama time (UTC-5, no DST). Julio has not yet confirmed they are current: change them here only. */
export const HOURS: Record<number, [number, number] | null> = {
  0: null, // Sunday: closed
  1: [10, 17], 2: [10, 17], 3: [10, 17], 4: [10, 17], 5: [10, 17],
  6: [10, 15],
};
/** Days of the year with no appointments whatever the weekday, as Panama "MM-DD". The same list is in admin/public/admin/appointment-slots.js. */
export const CLOSED_DAYS: readonly string[] = ['12-25'];
export const SLOT_MINUTES = 60;
export const CAPACITY = 2; // confirmed appointments per slot
export const LEAD_HOURS = 12; // the earliest a visitor may ask for: now + 12 h
export const HORIZON_DAYS = 28;
export const PENDING_PER_SLOT = 6; // open requests per slot before the page stops taking more (spam guard)
export const ACTIVE_PER_PERSON = 3; // requested + confirmed per WhatsApp number
export const RATE_PER_MINUTE = 20;
const MAX_BODY_BYTES = 8 * 1024;
const PANAMA_OFFSET_MS = 5 * 3_600_000;
const HOUR_MS = 3_600_000;

export const CONSENT_VERSION = 'v1';
export const CONSENT_TEXT = {
  es: 'Acepto que Panama Treasures use mis datos para contactarme por WhatsApp sobre esta cita, conforme a la Ley 81 de 2019. Puedo ejercer mis derechos de acceso, rectificación, cancelación y oposición (ARCO) escribiendo a la tienda.',
  en: 'I agree that Panama Treasures may use my details to contact me on WhatsApp about this appointment, in line with Law 81 of 2019. I can exercise my access, rectification, cancellation and opposition (ARCO) rights by writing to the shop.',
} as const;

export type Kind = 'view' | 'sell';

/** Panama calendar parts of an instant. */
export function panamaParts(ms: number) {
  const d = new Date(ms - PANAMA_OFFSET_MS);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth(), day: d.getUTCDate(), dow: d.getUTCDay(), hour: d.getUTCHours(), minute: d.getUTCMinutes() };
}

/** Every bookable start (unix ms) the shop's hours allow from `fromMs` (inclusive) up to `toMs` (exclusive). No lead time here. */
export function gridSlots(fromMs: number, toMs: number): number[] {
  const out: number[] = [];
  const first = panamaParts(fromMs);
  let dayStart = Date.UTC(first.y, first.m, first.day) + PANAMA_OFFSET_MS; // that Panama day's 00:00 as a UTC instant
  for (; dayStart < toMs; dayStart += 24 * HOUR_MS) {
    const { m, day, dow } = panamaParts(dayStart);
    const hours = HOURS[dow];
    if (!hours || CLOSED_DAYS.includes(`${String(m + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`)) continue;
    for (let h = hours[0]; h + SLOT_MINUTES / 60 <= hours[1]; h++) {
      const start = dayStart + h * HOUR_MS;
      if (start >= fromMs && start < toMs) out.push(start);
    }
  }
  return out;
}

/** The slots a visitor may ask for right now: inside the hours, after the lead time, inside the horizon. */
export function requestableSlots(now: number): number[] {
  return gridSlots(now + LEAD_HOURS * HOUR_MS, now + HORIZON_DAYS * 24 * HOUR_MS);
}

export const isRequestableSlot = (slot: number, now: number): boolean =>
  Number.isInteger(slot) && slot >= now + LEAD_HOURS * HOUR_MS && slot < now + HORIZON_DAYS * 24 * HOUR_MS && gridSlots(slot, slot + 1).length === 1;

export interface AppointmentRequest {
  kind: Kind;
  piece: string;
  slot: number;
  name: string;
  whatsapp: string;
  email: string;
  message: string;
  lang: 'es' | 'en';
}

const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;
const EMAIL = /^[^\s@<>"',;]{1,64}@[^\s@<>"',;]{1,190}\.[^\s@<>"',;]{2,}$/;
const SLUG = /^[a-z0-9][a-z0-9-]{2,79}$/;

const clean = (v: unknown, max: number): string =>
  typeof v === 'string' ? v.replace(CONTROL, '').replace(/[ \t]+/g, ' ').trim().slice(0, max) : '';

/** Validate what a visitor typed. Returns the clean request, or { fields } with a code per bad field (never the value). */
export function parseAppointment(
  body: unknown,
  now: number,
): { ok: true; value: AppointmentRequest } | { ok: false; fields: Record<string, string> } {
  const b = body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
  const fields: Record<string, string> = {};

  const kind: Kind | null = b.kind === 'view' || b.kind === 'sell' ? b.kind : null;
  if (!kind) fields.kind = 'invalid';

  // For a visit the piece is a product slug (or nothing); for a sale it is whatever the person typed.
  let piece = '';
  if (kind === 'view') {
    piece = typeof b.piece === 'string' ? b.piece.trim() : '';
    if (piece && !SLUG.test(piece)) fields.piece = 'invalid';
  } else if (kind === 'sell') {
    piece = clean(b.piece, 200);
  }

  const slot = typeof b.slot === 'number' ? b.slot : NaN;
  if (!isRequestableSlot(slot, now)) fields.slot = 'invalid';

  const name = clean(b.name, 100);
  if (name.length < 2) fields.name = 'invalid';
  const digits = typeof b.whatsapp === 'string' ? b.whatsapp.replace(/[\s().-]/g, '').replace(/^\+/, '') : '';
  if (!/^\d{8,15}$/.test(digits)) fields.whatsapp = 'invalid';
  const email = clean(b.email, 254);
  if (email && !EMAIL.test(email)) fields.email = 'invalid';
  const message = clean(b.message, 1000);

  if (b.consent !== true) fields.consent = 'required';
  const lang = b.lang === 'en' ? 'en' : 'es';

  if (Object.keys(fields).length) return { ok: false, fields };
  return { ok: true, value: { kind: kind as Kind, piece, slot, name, whatsapp: digits, email, message, lang } };
}

/** What the handlers need of D1 (and of a test double). */
export interface Db {
  prepare(sql: string): {
    bind(...values: unknown[]): {
      run(): Promise<{ meta?: { changes?: number } }>;
      first<T = unknown>(): Promise<T | null>;
      all<T = unknown>(): Promise<{ results?: T[] }>;
    };
  };
}

export interface HandlerResult {
  status: number;
  body: { ok: boolean; error?: string; fields?: Record<string, string>; slots?: { start: number; free: number }[] };
}

const fail = (status: number, error: string, fields?: Record<string, string>): HandlerResult => ({ status, body: { ok: false, error, ...(fields ? { fields } : {}) } });
const ok: HandlerResult = { status: 200, body: { ok: true } };

export const bodyTooLarge = (text: string): boolean => text.length > MAX_BODY_BYTES;

/** The free slots, live: every requestable slot minus those whose CAPACITY confirmed places are taken. */
export async function handleSlots(args: { db: Db | undefined; now: number }): Promise<HandlerResult> {
  const { db, now } = args;
  if (!db) return fail(503, 'unavailable');
  const slots = requestableSlots(now);
  if (!slots.length) return { status: 200, body: { ok: true, slots: [] } };
  try {
    const rows = await db
      .prepare(`SELECT slot_start AS start, COUNT(*) AS n FROM appointments WHERE status = 'confirmed' AND slot_start >= ? AND slot_start <= ? GROUP BY slot_start`)
      .bind(slots[0], slots[slots.length - 1])
      .all<{ start: number; n: number }>();
    const taken = new Map((rows.results ?? []).map((r) => [Number(r.start), Number(r.n)]));
    const free = slots.map((start) => ({ start, free: CAPACITY - (taken.get(start) ?? 0) })).filter((s) => s.free > 0);
    return { status: 200, body: { ok: true, slots: free } };
  } catch {
    return fail(503, 'unavailable');
  }
}

/**
 * Store one request. A repeat of the same number for the same slot is a quiet success; a filled honeypot is a quiet success that
 * stores nothing. Every limit (the minute's cap, the slot's confirmed and open places, the person's open requests) is part of the
 * insert itself, so two requests at once cannot both slip under it.
 */
export async function handleAppointment(args: { body: unknown; db: Db | undefined; now: number; inviteId?: number | null }): Promise<HandlerResult> {
  const { body, db, now } = args;
  const inviteId = args.inviteId ?? null; // resolved by the route from a VIP code (src/lib/vip-logic.ts); an unknown code is simply no invite
  const raw = body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
  if (typeof raw.website === 'string' && raw.website.trim() !== '') return ok; // the field only a bot fills in

  const parsed = parseAppointment(body, now);
  if (!parsed.ok) return fail(400, 'invalid', parsed.fields);
  if (!db) return fail(503, 'unavailable');
  const r = parsed.value;

  try {
    const res = await db
      .prepare(
        `INSERT INTO appointments (kind, piece, slot_start, name, whatsapp, email, message, lang, consent_at, consent_version, created_at, invite_id)
         SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
         WHERE (SELECT COUNT(*) FROM appointments WHERE created_at > ?) < ?
           AND (SELECT COUNT(*) FROM appointments WHERE slot_start = ? AND status = 'confirmed') < ?
           AND (SELECT COUNT(*) FROM appointments WHERE slot_start = ? AND status = 'requested') < ?
           AND (SELECT COUNT(*) FROM appointments WHERE whatsapp = ? AND status IN ('requested', 'confirmed') AND slot_start > ?) < ?
           AND NOT EXISTS (SELECT 1 FROM appointments WHERE whatsapp = ? AND slot_start = ? AND status IN ('requested', 'confirmed'))`,
      )
      .bind(
        r.kind, r.piece, r.slot, r.name, r.whatsapp, r.email, r.message, r.lang, now, CONSENT_VERSION, now, inviteId,
        now - 60_000, RATE_PER_MINUTE,
        r.slot, CAPACITY,
        r.slot, PENDING_PER_SLOT,
        r.whatsapp, now, ACTIVE_PER_PERSON,
        r.whatsapp, r.slot,
      )
      .run();
    if ((res.meta?.changes ?? 0) === 1) return ok;

    // Nothing inserted. Say why, without ever revealing who else has asked.
    const same = await db
      .prepare(`SELECT 1 AS found FROM appointments WHERE whatsapp = ? AND slot_start = ? AND status IN ('requested', 'confirmed')`)
      .bind(r.whatsapp, r.slot)
      .first<{ found: number }>();
    if (same) return ok;
    const full = await db
      .prepare(`SELECT COUNT(*) AS n FROM appointments WHERE slot_start = ? AND status = 'confirmed'`)
      .bind(r.slot)
      .first<{ n: number }>();
    if (Number(full?.n ?? 0) >= CAPACITY) return fail(409, 'slot_full');
    return fail(429, 'rate_limited');
  } catch {
    return fail(503, 'unavailable'); // never echo a database error to a visitor
  }
}
