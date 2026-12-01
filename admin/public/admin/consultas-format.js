// Spanish labels for the "Comparte tu pieza" consultations, shared by the browser (consultas.js) and the Worker (src/lib/consultas.js,
// for the CSV). No DOM. Texts are DRAFTS until approved.
export const CONSULTA_STATUS_LABEL = { new: 'Nueva', contacted: 'Contactada', closed: 'Cerrada' };
export const PRODUCT_LABEL = { quilate: 'Quilate', buril: 'Buril' };
export const CERTAINTY_LABEL = { '': '', documentada: 'Documentada', probable: 'Probable', por_identificar: 'Por identificar' };
export const CHANNEL_LABEL = { pending: 'Pendiente', sent: 'Enviado', skipped: 'No configurado', failed: 'Falló' };

/** A WhatsApp link when the contact is a phone number (digits only), a mailto when it is an e-mail, no link otherwise. */
export function contactLink(contact) {
  const c = String(contact || '').trim();
  if (/^\d{7,15}$/.test(c)) return { href: `https://wa.me/${c}`, label: `WhatsApp ${c}` };
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c)) return { href: `mailto:${c}`, label: c };
  return { href: null, label: c };
}
