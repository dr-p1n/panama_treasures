// "Comparte tu pieza" consultations (table consulta_shares, migration 0016): the shapes the admin shows, the status rules and the CSV.
// Pure (no SQL, no DOM). A consultation is personal data (a name and a WhatsApp number or e-mail): nothing here logs them anywhere
// but the list and the CSV the signed-in staff member asked for. Only the status can change; the person's own words are never edited.
import { csvCell, panamaTime } from './registrations.js';
import { CERTAINTY_LABEL, CHANNEL_LABEL, CONSULTA_STATUS_LABEL, PRODUCT_LABEL } from '../../public/admin/consultas-format.js';

export { CERTAINTY_LABEL, CHANNEL_LABEL, CONSULTA_STATUS_LABEL, PRODUCT_LABEL };

export const CONSULTA_STATUSES = ['new', 'contacted', 'closed'];

export function presentConsulta(r) {
  return {
    id: r.id, product: r.product, material: r.material, certainty: r.certainty,
    name: r.name, contact: r.contact, lang: r.lang,
    consentAt: r.consent_at, consentVersion: r.consent_version,
    mailTeam: r.mail_team, mailClient: r.mail_client, sheet: r.sheet,
    status: r.status, createdAt: r.created_at, handledBy: r.handled_by ?? null, handledAt: r.handled_at ?? null,
  };
}

export function countConsultas(rows) {
  const counts = { new: 0, contacted: 0, closed: 0, total: rows.length };
  for (const r of rows) if (r.status in counts) counts[r.status]++;
  return counts;
}

/** { status } from a PATCH body, or { err }. */
export function parseConsultaPatch(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { err: { status: 400, code: 'invalid', fields: { body: 'object' } } };
  const unknown = Object.keys(body).filter((k) => k !== 'status');
  if (unknown.length) return { err: { status: 400, code: 'invalid', fields: Object.fromEntries(unknown.map((k) => [k, 'unknown'])) } };
  if (!CONSULTA_STATUSES.includes(body.status)) return { err: { status: 400, code: 'invalid', fields: { status: 'invalid' } } };
  return { status: body.status };
}

/** The consultations as CSV for Excel: a BOM so accents survive, CRLF lines, Spanish headers, Panama time, formulas neutralised. */
export function consultasCsv(rows) {
  const head = ['Fecha', 'Producto', 'Material', 'Certeza', 'Nombre', 'Contacto', 'Idioma', 'Estado', 'Consentimiento', 'Versión del texto', 'Atendida por', 'Atendida el', 'Aviso al equipo', 'Confirmación al cliente', 'Hoja de cálculo'];
  const lines = rows.map((r) => [
    panamaTime(r.created_at), PRODUCT_LABEL[r.product] || r.product, r.material, CERTAINTY_LABEL[r.certainty] ?? r.certainty, r.name, r.contact,
    r.lang === 'en' ? 'Inglés' : 'Español', CONSULTA_STATUS_LABEL[r.status] || r.status, panamaTime(r.consent_at), r.consent_version,
    r.handled_by ?? '', panamaTime(r.handled_at), CHANNEL_LABEL[r.mail_team] || r.mail_team, CHANNEL_LABEL[r.mail_client] || r.mail_client, CHANNEL_LABEL[r.sheet] || r.sheet,
  ]);
  return `﻿${[head, ...lines].map((l) => l.map(csvCell).join(',')).join('\r\n')}\r\n`;
}
