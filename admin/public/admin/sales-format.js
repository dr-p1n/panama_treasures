// Ventas, pure (no DOM): the body of PUT /admin/api/sales/:itemId from what the dialog has, and the texts. Spanish, "usted".

/** { amountUsd, buyer } from the dialog's fields. `buyerId` is '' for "a new buyer". No name = no buyer yet ("falta comprador"). */
export function saleBody({ amount, buyerId, name, whatsapp }) {
  const a = String(amount ?? '').trim();
  const out = { amountUsd: a === '' ? NaN : Number(a) };
  if (buyerId) out.buyer = { id: Number(buyerId) };
  else if (String(name ?? '').trim()) {
    out.buyer = { name: String(name).trim() };
    if (String(whatsapp ?? '').trim()) out.buyer.whatsapp = String(whatsapp).trim();
  } else out.buyer = null;
  return out;
}

export const buyerOption = (b) => `${b.name}${b.whatsapp ? ` · +${b.whatsapp}` : ''} (${b.sales} ${b.sales === 1 ? 'compra' : 'compras'}${b.vip ? ', VIP' : ''})`;

export const SALE_ERROR = {
  amountUsd: 'Escriba el monto cobrado en dólares enteros, por ejemplo 1250.',
  buyerName: 'Escriba el nombre del comprador (al menos 2 letras), o déjelo vacío para anotarlo después.',
  buyerWhatsapp: 'El WhatsApp lleva solo números, con código de país (de 8 a 15 dígitos), o déjelo vacío.',
  buyer: 'Elija un comprador de la lista.',
};

export const saleToast = (r) => (r.vip?.promoted ? 'Venta guardada. El comprador pasó a la lista VIP: confirme su permiso antes de escribirle.' : r.sale?.buyerId ? 'Venta guardada.' : 'Venta guardada. Falta anotar el comprador.');
