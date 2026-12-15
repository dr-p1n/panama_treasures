// Ventas, pure: what the team types when a piece is marked Sold (the amount really charged and who bought it), and the rule that moves a buyer
// into the VIP list. Money is whole dollars, like items.price_usd. Name and WhatsApp are personal data: never put them in an event or a log.
import { cleanPhone } from './vip.js';

export const DEFAULT_VIP_AFTER = 2;
export const VIP_AFTER_MAX = 20;
export const AUTO_VIP_NOTE = 'Ingresado automáticamente por compras; permiso para contactar por confirmar';

const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;
const clean = (v, max) => (typeof v === 'string' ? v.replace(CONTROL, '').replace(/<[^>]*>/g, '').replace(/[ \t]+/g, ' ').trim().slice(0, max) : '');
const bad = (fields) => ({ err: { status: 400, code: 'invalid', fields } });

/**
 * PUT /sales/:itemId body → { amountUsd, buyer } or { err }.
 *   amountUsd: whole dollars charged (0 or more; required)
 *   buyer: null / absent (no buyer yet: "falta comprador"), { id } an existing buyer, or { name, whatsapp? } a new one (name 2+ letters;
 *          a WhatsApp is optional but, when sent, 8-15 digits)
 */
export function parseSale(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return bad({ body: 'object' });
  const unknown = Object.keys(body).filter((k) => !['amountUsd', 'buyer'].includes(k));
  if (unknown.length) return bad(Object.fromEntries(unknown.map((k) => [k, 'unknown'])));
  const fields = {};
  let amount = body.amountUsd;
  if (typeof amount === 'string' && /^\d{1,9}$/.test(amount.trim())) amount = Number(amount.trim());
  if (!Number.isInteger(amount) || amount < 0 || amount > 100_000_000) fields.amountUsd = 'invalid';
  let buyer = null;
  const b = body.buyer;
  if (b !== undefined && b !== null) {
    if (typeof b !== 'object' || Array.isArray(b)) fields.buyer = 'invalid';
    else if ('id' in b) {
      if (Object.keys(b).length !== 1 || !Number.isInteger(b.id) || b.id < 1) fields.buyer = 'invalid'; else buyer = { id: b.id };
    } else {
      const extra = Object.keys(b).filter((k) => !['name', 'whatsapp'].includes(k));
      const name = clean(b.name, 100);
      const raw = b.whatsapp ?? '';
      const wa = cleanPhone(typeof raw === 'string' ? raw : '');
      if (extra.length || name.length < 2) fields.buyerName = 'invalid';
      else if (raw !== '' && (wa.length < 8 || wa.length > 15)) fields.buyerWhatsapp = 'invalid';
      else buyer = { name, whatsapp: wa };
    }
  }
  return Object.keys(fields).length ? bad(fields) : { amountUsd: amount, buyer };
}

/** How many purchases make a buyer VIP: loyalty_settings.vip_after_purchases, 1..20, 2 when unset or wrong. */
export function vipAfterFrom(rows) {
  const v = rows.find((r) => r.key === 'vip_after_purchases')?.value;
  const n = typeof v === 'string' && /^\d{1,2}$/.test(v) ? Number(v) : NaN;
  return Number.isInteger(n) && n >= 1 && n <= VIP_AFTER_MAX ? n : DEFAULT_VIP_AFTER;
}

/** The buyer becomes VIP when they reach `after` sales and are not VIP yet. */
export const shouldPromote = ({ salesCount, vipClientId, after }) => !vipClientId && salesCount >= after;

export const presentSale = (r) => (r ? { itemId: r.item_id, amountUsd: r.amount_usd, soldAt: r.sold_at, buyerId: r.buyer_id ?? null, createdBy: r.created_by } : null);
export const presentBuyer = (r) => ({ id: r.id, name: r.name, whatsapp: r.whatsapp, sales: r.sales ?? 0, vip: r.vip_client_id != null });
