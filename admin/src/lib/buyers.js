// Compradores, pure: who bought a piece (name and WhatsApp) and the rule that moves a buyer into the VIP list. Name and WhatsApp are personal
// data: never put them in an event or a log. Tests in admin/test/buyers.test.mjs.
import { cleanPhone } from './vip.js';

export const DEFAULT_VIP_AFTER = 2;
export const VIP_AFTER_MAX = 20;
export const AUTO_VIP_NOTE = 'Ingresado automáticamente por compras; permiso para contactar por confirmar';

const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;
const clean = (v, max) => (typeof v === 'string' ? v.replace(CONTROL, '').replace(/<[^>]*>/g, '').replace(/[ \t]+/g, ' ').trim().slice(0, max) : '');

/**
 * The `buyer` of a sale patch → { buyer } or { fields }.
 *   null            no buyer yet ("falta comprador")
 *   { id }          a buyer already recorded
 *   { name, whatsapp? }  a new one (name 2+ letters; a WhatsApp is optional but, when sent, 8-15 digits)
 */
export function parseBuyer(b) {
  if (b === null) return { buyer: null };
  if (typeof b !== 'object' || Array.isArray(b)) return { fields: { buyer: 'invalid' } };
  if ('id' in b) return Object.keys(b).length !== 1 || !Number.isInteger(b.id) || b.id < 1 ? { fields: { buyer: 'invalid' } } : { buyer: { id: b.id } };
  const extra = Object.keys(b).filter((k) => !['name', 'whatsapp'].includes(k));
  const name = clean(b.name, 100);
  const raw = b.whatsapp ?? '';
  const wa = cleanPhone(typeof raw === 'string' ? raw : '');
  if (extra.length || name.length < 2) return { fields: { buyerName: 'invalid' } };
  if (raw !== '' && (wa.length < 8 || wa.length > 15)) return { fields: { buyerWhatsapp: 'invalid' } };
  return { buyer: { name, whatsapp: wa } };
}

/** How many purchases make a buyer VIP: loyalty_settings.vip_after_purchases, 1..20, 2 when unset or wrong. */
export function vipAfterFrom(rows) {
  const v = rows.find((r) => r.key === 'vip_after_purchases')?.value;
  const n = typeof v === 'string' && /^\d{1,2}$/.test(v) ? Number(v) : NaN;
  return Number.isInteger(n) && n >= 1 && n <= VIP_AFTER_MAX ? n : DEFAULT_VIP_AFTER;
}

/** The buyer becomes VIP when they reach `after` sales and are not VIP yet. */
export const shouldPromote = ({ salesCount, vipClientId, after }) => !vipClientId && salesCount >= after;

export const presentBuyer = (r) => ({ id: r.id, name: r.name, whatsapp: r.whatsapp, sales: r.sales ?? 0, vip: r.vip_client_id != null });
