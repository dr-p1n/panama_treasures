// Appointments the public site collects: the shapes the admin shows, the status rules and the quote. Pure (no SQL, no DOM).
// An appointment is personal data: nothing here logs a name, number or e-mail anywhere but the board the signed-in staff member
// opened. The visitor only REQUESTS; the shop confirms (by WhatsApp) and has the last word.
import { panamaToMs } from '../../public/admin/dates.js';
import { CONSENT_WAYS, SLOT_CAPACITY, isStaffSlot, staffConsent } from '../../public/admin/appointment-slots.js';

export const APPT_STATUSES = ['requested', 'confirmed', 'declined', 'cancelled', 'done'];
export const APPT_STATUS_LABEL = { requested: 'Por confirmar', confirmed: 'Confirmada', declined: 'Rechazada', cancelled: 'Cancelada', done: 'Realizada' };
export const KIND_LABEL = { view: 'Ver una pieza', sell: 'Vender una pieza' };
export const CAPACITY = SLOT_CAPACITY; // confirmed appointments per slot; the same number the public page uses

/** From -> allowed next statuses. A declined or cancelled one can be reopened (an undo); a done one is final. */
export const TRANSITIONS = {
  requested: ['confirmed', 'declined', 'cancelled'],
  confirmed: ['done', 'cancelled'],
  declined: ['requested'],
  cancelled: ['requested'],
  done: [],
};

export function presentAppointment(r) {
  return {
    id: r.id, kind: r.kind, piece: r.piece, slotStart: r.slot_start, name: r.name, whatsapp: r.whatsapp, email: r.email, message: r.message,
    lang: r.lang, consentAt: r.consent_at, consentVersion: r.consent_version, status: r.status, createdAt: r.created_at,
    handledBy: r.handled_by ?? null, handledAt: r.handled_at ?? null,
    invite: r.invite_id == null ? null : { id: r.invite_id, label: r.invite_label ?? '' }, // came through a VIP invitation
    quote: r.quote_usd == null && !r.quote_note ? null : {
      usd: r.quote_usd ?? null, validUntil: r.quote_valid_until ?? null, note: r.quote_note || '', by: r.quoted_by ?? null, at: r.quoted_at ?? null,
    },
  };
}

export function countByStatus(rows) {
  const counts = { requested: 0, confirmed: 0, declined: 0, cancelled: 0, done: 0, total: rows.length };
  for (const r of rows) if (r.status in counts) counts[r.status]++;
  return counts;
}

const bad = (fields) => ({ err: { status: 400, code: 'invalid', fields } });
const MAX_USD = 10_000_000;

/**
 * { status } and/or { quote } from a PATCH body, or { err }. The person's own words are never edited. A quote is
 * { usd, validUntil ("YYYY-MM-DDTHH:MM" Panama time, or empty), note }.
 */
export function parseAppointmentPatch(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return bad({ body: 'object' });
  const unknown = Object.keys(body).filter((k) => k !== 'status' && k !== 'quote');
  if (unknown.length) return bad(Object.fromEntries(unknown.map((k) => [k, 'unknown'])));
  const out = {};
  if ('status' in body) {
    if (!APPT_STATUSES.includes(body.status)) return bad({ status: 'invalid' });
    out.status = body.status;
  }
  if ('quote' in body) {
    const q = body.quote;
    if (!q || typeof q !== 'object' || Array.isArray(q)) return bad({ quote: 'invalid' });
    const fields = {};
    const usd = q.usd === '' || q.usd == null ? null : Number(q.usd);
    if (usd !== null && !(Number.isInteger(usd) && usd >= 1 && usd <= MAX_USD)) fields.usd = 'invalid';
    let validUntil = null;
    if (q.validUntil) {
      validUntil = panamaToMs(q.validUntil);
      if (validUntil == null) fields.validUntil = 'invalid';
    }
    const note = typeof q.note === 'string' ? q.note.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, 500) : '';
    if (usd === null && !note) fields.usd = 'required';
    if (Object.keys(fields).length) return bad(fields);
    out.quote = { usd, validUntil, note };
  }
  if (!Object.keys(out).length) return bad({ body: 'empty' });
  return out;
}

const EMAIL = /^[^\s@<>"',;]{1,64}@[^\s@<>"',;]{1,190}\.[^\s@<>"',;]{2,}$/;
const oneLine = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/ +/g, ' ').trim().slice(0, max) : '');

/**
 * An appointment the team writes down (the person asked at the shop, by phone or by WhatsApp). { value } or { err }.
 * `consent` says how they agreed to leave their details: it is required (Ley 81 de 2019) and is stored as the consent version.
 */
export function parseNewAppointment(body, now) {
  const b = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  const fields = {};
  const kind = b.kind === 'view' || b.kind === 'sell' ? b.kind : null;
  if (!kind) fields.kind = 'invalid';
  if (!isStaffSlot(b.slot, now)) fields.slot = 'invalid';
  const name = oneLine(b.name, 100);
  if (name.length < 2) fields.name = 'invalid';
  const whatsapp = typeof b.whatsapp === 'string' ? b.whatsapp.replace(/[\s().-]/g, '').replace(/^\+/, '') : '';
  if (!/^\d{8,15}$/.test(whatsapp)) fields.whatsapp = 'invalid';
  const email = oneLine(b.email, 254);
  if (email && !EMAIL.test(email)) fields.email = 'invalid';
  if (!Object.hasOwn(CONSENT_WAYS, b.consent)) fields.consent = 'required';
  if (Object.keys(fields).length) return bad(fields);
  return {
    value: {
      kind, slot: b.slot, name, whatsapp, email, piece: oneLine(b.piece, 200), message: oneLine(b.message, 1000),
      lang: b.lang === 'en' ? 'en' : 'es', consentVersion: staffConsent(b.consent),
    },
  };
}
