// Registrations a visitor leaves on a campaign page: the shapes the admin shows, the status rules and the CSV.
// Pure (no SQL, no DOM). A registration is personal data: nothing here logs a name, number or e-mail anywhere but the list
// and the CSV the signed-in staff member asked for.
import { msToPanama } from '../../public/admin/dates.js';

export const REG_STATUSES = ['new', 'contacted', 'closed'];
export const REG_STATUS_LABEL = { new: 'Nuevo', contacted: 'Contactado', closed: 'Cerrado' };

export function presentRegistration(r) {
  return {
    id: r.id, name: r.name, whatsapp: r.whatsapp, email: r.email, message: r.message, lang: r.lang,
    consentAt: r.consent_at, consentVersion: r.consent_version, status: r.status,
    createdAt: r.created_at, handledBy: r.handled_by ?? null, handledAt: r.handled_at ?? null,
  };
}

export function countByStatus(rows) {
  const counts = { new: 0, contacted: 0, closed: 0, total: rows.length };
  for (const r of rows) if (r.status in counts) counts[r.status]++;
  return counts;
}

/** { status } from a PATCH body, or { err }. Only the status can change: the person's own words are never edited. */
export function parseRegistrationPatch(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { err: { status: 400, code: 'invalid', fields: { body: 'object' } } };
  const unknown = Object.keys(body).filter((k) => k !== 'status');
  if (unknown.length) return { err: { status: 400, code: 'invalid', fields: Object.fromEntries(unknown.map((k) => [k, 'unknown'])) } };
  if (!REG_STATUSES.includes(body.status)) return { err: { status: 400, code: 'invalid', fields: { status: 'invalid' } } };
  return { status: body.status };
}

/** One CSV cell. A cell that starts with = + - @ is made text, so a spreadsheet never runs what a stranger typed. */
export function csvCell(value) {
  let s = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export const panamaTime = (ms) => (ms == null ? '' : msToPanama(ms).replace('T', ' '));

/** The registrations as CSV for Excel: a BOM so accents survive, CRLF lines, Spanish headers, Panama time. */
export function registrationsCsv(rows, { withCampaign = false } = {}) {
  const head = [...(withCampaign ? ['Campaña'] : []), 'Fecha', 'Nombre', 'WhatsApp', 'Correo', 'Mensaje', 'Idioma', 'Estado', 'Consentimiento', 'Versión del texto', 'Atendido por', 'Atendido el'];
  const lines = rows.map((r) => [
    ...(withCampaign ? [r.campaign_title || r.campaign_slug || r.campaign_id] : []),
    panamaTime(r.created_at), r.name, r.whatsapp, r.email, r.message, r.lang === 'en' ? 'Inglés' : 'Español', REG_STATUS_LABEL[r.status] || r.status,
    panamaTime(r.consent_at), r.consent_version, r.handled_by ?? '', panamaTime(r.handled_at),
  ]);
  return `﻿${[head, ...lines].map((l) => l.map(csvCell).join(',')).join('\r\n')}\r\n`;
}
