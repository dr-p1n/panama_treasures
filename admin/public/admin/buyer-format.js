// Compradores, pure (no DOM): the buyer part of the sale prompt: what the fields become in the PATCH body, and the texts. Spanish, "usted".
// Name and WhatsApp are personal data: nothing here is logged.

/** `buyer` for PATCH /admin/api/sales/:id from the prompt's fields, or undefined to leave it as it is.
 *  `buyerId` is '' for "a new buyer"; no name = no buyer yet ("falta comprador"), sent only when the sale had one (so it can be cleared). */
export function buyerBody({ buyerId, name, whatsapp, hadBuyer }) {
  if (buyerId) return { id: Number(buyerId) };
  if (String(name ?? '').trim()) {
    const b = { name: String(name).trim() };
    if (String(whatsapp ?? '').trim()) b.whatsapp = String(whatsapp).trim();
    return b;
  }
  return hadBuyer ? null : undefined;
}

export const buyerOption = (b) => `${b.name}${b.whatsapp ? ` · +${b.whatsapp}` : ''} (${b.sales} ${b.sales === 1 ? 'compra' : 'compras'}${b.vip ? ', Hunter' : ''})`;

export const BUYER_ERROR = {
  buyerName: 'Escriba el nombre del comprador (al menos 2 letras), o déjelo vacío para anotarlo después.',
  buyerWhatsapp: 'El WhatsApp lleva solo números, con código de país (de 8 a 15 dígitos), o déjelo vacío.',
  buyer: 'Elija un comprador de la lista.',
};

export const BUYER_TEXT = {
  title: 'Comprador de la venta',
  intro: 'Anote quién compró. Así salen bien los reportes y, si repite, pasa solo a la lista de Hunters.',
  label: 'Comprador',
  fresh: 'Comprador nuevo',
  nameLabel: 'Nombre del comprador',
  whatsappLabel: 'WhatsApp del comprador',
};

export const buyerToast = (r) => (r.vip?.promoted
  ? 'Venta guardada. El comprador pasó a la lista de Hunters: confirme su permiso antes de escribirle.'
  : r.sale?.buyerId ? 'Venta guardada.' : 'Venta guardada. Falta anotar el comprador.');
