// CSV for the Clientes lists that had none: the VIP clients and the appointments (consultas and registrations have their own in
// consultas.js / registrations.js). Same format as those: a BOM so accents survive in Excel, CRLF lines, Spanish headers, Panama time,
// every cell that starts with = + - @ made text. Pure; the route logs who downloaded and how many (never a name or a contact).
import { csvCell, panamaTime } from './registrations.js';
import { APPT_STATUS_LABEL, KIND_LABEL } from './appointments.js';
import { INTEREST_LABEL } from './vip.js';
import { isStaffConsent, staffConsentLabel } from '../../public/admin/appointment-slots.js';

const toCsv = (head, lines) => `\ufeff${[head, ...lines].map((l) => l.map(csvCell).join(',')).join('\r\n')}\r\n`;

export function clientsCsv(rows) {
  const head = ['Nombre', 'WhatsApp', 'Intereses', 'Notas internas', 'Cómo aceptó ser contactado', 'Fecha del consentimiento', 'Agregado el', 'Agregado por'];
  return toCsv(head, rows.map((r) => [
    r.name, r.whatsapp, String(r.interests || '').split(',').filter(Boolean).map((k) => INTEREST_LABEL[k] || k).join(' / '), r.notes, r.consent_note, r.consent_on ?? '',
    panamaTime(r.created_at), r.created_by,
  ]));
}

export function appointmentsCsv(rows) {
  const head = ['Solicitada el', 'Horario', 'Tipo', 'Pieza', 'Nombre', 'WhatsApp', 'Correo', 'Mensaje', 'Idioma', 'Estado', 'Consentimiento', 'Versión del texto', 'Atendida por', 'Atendida el', 'Cotización (USD)', 'Nota de la cotización', 'Invitación Hunter'];
  return toCsv(head, rows.map((r) => [
    panamaTime(r.created_at), panamaTime(r.slot_start), KIND_LABEL[r.kind] || r.kind, r.piece, r.name, r.whatsapp, r.email, r.message, r.lang === 'en' ? 'Inglés' : 'Español',
    APPT_STATUS_LABEL[r.status] || r.status, panamaTime(r.consent_at), isStaffConsent(r.consent_version) ? `Anotada por el equipo (${staffConsentLabel(r.consent_version)})` : r.consent_version, r.handled_by ?? '', panamaTime(r.handled_at), r.quote_usd ?? '', r.quote_note ?? '', r.invite_label ?? '',
  ]));
}
