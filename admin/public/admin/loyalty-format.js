// Lealtad, puntos y lingotes: the shapes and rules the admin screens AND the server share (a file under public/admin/ because the client cannot
// import from src/). Pure: no DOM, no SQL. The customer site has its own TypeScript copy of the money rules (src/lib/loyalty-logic.ts);
// scripts/test-loyalty.mjs checks that both give the same numbers. All texts are Spanish DRAFTS until Julio approves them.

export const REASON_LABEL = {
  purchase: 'Compra en tienda', ounce: 'Onza', game: 'Juego', gift_purchase: 'Compra de un lingote', redeem: 'Canje de puntos', adjustment: 'Ajuste del equipo',
};
export const PURCHASE_STATUS_LABEL = { pending: 'Por aprobar', approved: 'Aprobada', rejected: 'Rechazada', withdrawn: 'Retirada' };
export const CARD_STATE_LABEL = { active: 'Vigente', used: 'Usado', expired: 'Vencido', void: 'Anulado' };
export const CARD_SOURCE_LABEL = { purchase: 'Compra', reward: 'Canje de puntos', prize: 'Premio del juego' };
export const WISH_OCCASION_LABEL = { cumpleanos: 'Cumpleaños', aniversario: 'Aniversario', boda: 'Boda', navidad: 'Navidad', evento: 'Evento especial', otra: 'Otra ocasión' };
export const WISH_KIND_LABEL = { piece: 'Una pieza', wallet: 'Aporte a su Bóveda', open: 'Regalos sin meta' };
export const WISH_CONTRIB_LABEL = { pending: 'Pendiente', confirmed: 'Confirmado', failed: 'Fallido', expired: 'Vencido' };
// Lingotes charged outside the site (Admin → Lealtad → Lingotes, owner). How the money came in; never card data.
export const OFFSITE_METHOD_LABEL = { yappy: 'Yappy', cash: 'Efectivo', transfer: 'Transferencia', other: 'Otro' };
export const DISCOUNT_STATE_LABEL = { ready: 'Por usar', used: 'Usado', expired: 'Vencido' };

/** 25000 → "$250"; 1250 → "$12.50". */
export function usd(cents) {
  const n = Math.abs(Number(cents) || 0);
  const c = n % 100;
  return `${cents < 0 ? '-' : ''}$${Math.floor(n / 100).toLocaleString('en-US')}${c ? `.${String(c).padStart(2, '0')}` : ''}`;
}

/** What the team typed ("1,250.50", "$300", "12") → whole cents, or null when it is not a positive amount with at most two decimals (max $1,000,000). */
export function parseUsdToCents(v) {
  const s = String(v ?? '').trim().replace(/^\$/, '').replace(/,/g, '');
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(s)) return null;
  const cents = Math.round(Number(s) * 100);
  return cents > 0 && cents <= 100_000_000 ? cents : null;
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
/** A typed or scanned certificate code → `PT-XXXX-XXXX`, or '' when it cannot be one. */
export function normCode(input) {
  const s = String(input ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!/^PT[A-Z0-9]{8}$/.test(s)) return '';
  const body = s.slice(2);
  for (const ch of body) if (!CODE_ALPHABET.includes(ch)) return '';
  return `PT-${body.slice(0, 4)}-${body.slice(4)}`;
}

/** A typed or scanned in-store discount code → `DS-XXXX`, or '' when it cannot be one. */
export function normDiscountCode(input) {
  const s = String(input ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!/^DS[A-Z0-9]{4}$/.test(s)) return '';
  for (const ch of s.slice(2)) if (!CODE_ALPHABET.includes(ch)) return '';
  return `DS-${s.slice(2)}`;
}

/** The code a scanned QR link carries: `?c=DS-K7M2` (or a lingote's PT code) → the canonical code, or '' when there is none or it cannot be one. */
export function codeFromQuery(search) {
  let c = '';
  try { c = new URLSearchParams(String(search ?? '')).get('c') ?? ''; } catch { return ''; }
  return normDiscountCode(c) || normCode(c);
}

/** 'expired' is derived on read: a ready discount whose date has passed (an expiry exactly at `now` is already over). */
export function discountState(d, now) {
  if (d.status === 'used') return 'used';
  if (d.status === 'expired') return 'expired';
  return d.expiresAt !== null && d.expiresAt !== undefined && d.expiresAt <= now ? 'expired' : 'ready';
}

const posInt = (v, max = 1e9) => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && /^\d{1,10}$/.test(v.trim()) ? Number(v) : NaN;
  return Number.isInteger(n) && n > 0 && n <= max ? n : null;
};

function parseBenefits(v) {
  if (!Array.isArray(v)) return [];
  const out = [];
  for (const b of v) {
    const t = typeof b === 'string' ? b.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 120) : '';
    if (t) out.push(t);
    if (out.length === 8) break;
  }
  return out;
}

export function parseLevels(raw) {
  let v = raw;
  if (typeof raw === 'string') { try { v = JSON.parse(raw); } catch { return []; } }
  if (!Array.isArray(v)) return [];
  const out = [];
  for (const l of v.slice(0, 12)) {
    const name = typeof l?.name === 'string' ? l.name.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 40) : '';
    const min = Number(l?.min);
    if (name && Number.isInteger(min) && min >= 0 && min <= 1e9) out.push({ name, min, benefits: parseBenefits(l?.benefits) });
  }
  return out.sort((a, b) => a.min - b.min);
}

// What a lingote can be bought for (quick buttons and the "Otro" range). Plain-JS copy of giftLimitsFrom in src/lib/loyalty-logic.ts (parity test in
// scripts/test-loyalty.mjs): the values the brief gave are used until the owner changes them in Admin → Lealtad → Ajustes.
export const DEFAULT_GIFT_LIMITS = { quickCents: [10_000, 25_000, 50_000, 100_000], minCents: 2_500, maxCents: 200_000 };
export const GIFT_LIMIT_BOUNDS = { minCents: 100, maxCents: 5_000_000, quickMax: 6 };
const isWholeDollars = (n) => typeof n === 'number' && Number.isInteger(n) && n > 0 && n % 100 === 0;
export function giftLimitsFrom(minRaw, maxRaw, quickRaw) {
  const num = (v) => (typeof v === 'number' ? v : typeof v === 'string' && /^\d{1,10}$/.test(v.trim()) ? Number(v) : NaN);
  let min = num(minRaw); let max = num(maxRaw);
  if (!(isWholeDollars(min) && isWholeDollars(max) && min >= GIFT_LIMIT_BOUNDS.minCents && max <= GIFT_LIMIT_BOUNDS.maxCents && min <= max)) { min = DEFAULT_GIFT_LIMITS.minCents; max = DEFAULT_GIFT_LIMITS.maxCents; }
  let v = quickRaw;
  if (typeof quickRaw === 'string') { try { v = JSON.parse(quickRaw); } catch { v = null; } }
  const quick = Array.isArray(v) && v.length >= 1 && v.length <= GIFT_LIMIT_BOUNDS.quickMax && v.every((n) => isWholeDollars(n) && n >= min && n <= max) ? [...new Set(v)].sort((a, b) => a - b) : null;
  if (quick) return { quickCents: quick, minCents: min, maxCents: max };
  const fitting = DEFAULT_GIFT_LIMITS.quickCents.filter((n) => n >= min && n <= max);
  return { quickCents: fitting.length ? fitting : [...new Set([min, max])], minCents: min, maxCents: max };
}

/** Is this a lingote amount the shop sells? Same rule as isGiftAmount in src/lib/loyalty-logic.ts. */
export function isGiftAmount(cents, limits) {
  if (!isWholeDollars(cents)) return false;
  return limits.quickCents.includes(cents) || (cents >= limits.minCents && cents <= limits.maxCents);
}

// Wishlist limits. Plain-JS copy of wishLimitsFrom in src/lib/loyalty-logic.ts (parity test in scripts/test-loyalty.mjs).
export const DEFAULT_WISH_LIMITS = { goalMinCents: 10_000, goalMaxCents: 1_000_000, maxOpen: 5, quickCapCents: 50_000 };
export const WISH_LIMIT_BOUNDS = { minCents: 100, maxCents: 5_000_000, maxOpen: 50 };
export function wishLimitsFrom(goalMinRaw, goalMaxRaw, maxOpenRaw, quickCapRaw) {
  const num = (v) => (typeof v === 'number' ? v : typeof v === 'string' && /^\d{1,10}$/.test(v.trim()) ? Number(v) : NaN);
  const B = WISH_LIMIT_BOUNDS; const D = DEFAULT_WISH_LIMITS;
  let goalMinCents = num(goalMinRaw); let goalMaxCents = num(goalMaxRaw);
  if (!(isWholeDollars(goalMinCents) && isWholeDollars(goalMaxCents) && goalMinCents >= B.minCents && goalMaxCents <= B.maxCents && goalMinCents <= goalMaxCents)) { goalMinCents = D.goalMinCents; goalMaxCents = D.goalMaxCents; }
  let maxOpen = num(maxOpenRaw);
  if (!(Number.isInteger(maxOpen) && maxOpen >= 1 && maxOpen <= B.maxOpen)) maxOpen = D.maxOpen;
  let quickCapCents = num(quickCapRaw);
  if (!(isWholeDollars(quickCapCents) && quickCapCents >= B.minCents && quickCapCents <= B.maxCents)) quickCapCents = D.quickCapCents;
  return { goalMinCents, goalMaxCents, maxOpen, quickCapCents };
}

/** loyalty_settings rows → the settings. Nothing is invented: an unset value stays null (or the brief's own number: 1 %). */
export function settingsFrom(rows) {
  const m = new Map(rows.map((r) => [r.key, r.value]));
  return {
    pointValueCents: posInt(m.get('point_value_cents')),
    earnPercent: posInt(m.get('earn_percent'), 100) ?? 1,
    multiplier: m.get('multiplier') === '2' ? 2 : 1,
    giftExpiryDays: posInt(m.get('gift_expiry_days'), 3650),
    discountExpiryDays: posInt(m.get('discount_expiry_days'), 3650),
    vipAfterPurchases: posInt(m.get('vip_after_purchases'), 20) ?? 2, // purchases that move a buyer into the VIP list (2 until the owner changes it)
    giftPartialUse: m.get('gift_partial_use') !== '0', // on unless the owner turns it off
    gift: giftLimitsFrom(m.get('gift_custom_min_cents'), m.get('gift_custom_max_cents'), m.get('gift_quick_amounts')),
    wish: wishLimitsFrom(m.get('wish_goal_min_cents'), m.get('wish_goal_max_cents'), m.get('wish_max_open'), m.get('wish_quick_cap_cents')),
    levels: parseLevels(m.get('levels')),
  };
}

/** Points for an approved in-store purchase (see earnForPurchase in src/lib/loyalty-logic.ts: same formula). */
export function earnPoints(amountCents, s) {
  if (!Number.isInteger(amountCents) || amountCents <= 0) return { error: 'invalid_amount' };
  if (!s.pointValueCents) return { error: 'point_value_unset' };
  const base = Math.floor((amountCents * s.earnPercent) / (100 * s.pointValueCents));
  return { points: base * s.multiplier, multiplier: s.multiplier };
}

export const cardBalance = (c) => Math.max(0, c.amountCents - c.usedCents);
export function cardState(c, now) {
  if (c.status === 'void') return 'void';
  if (cardBalance(c) === 0) return 'used';
  if (c.expiresAt !== null && c.expiresAt <= now) return 'expired';
  return 'active';
}

/** The message under a field the server refused. */
export const LOYALTY_FIELD_ERROR = {
  customerId: 'Elija un cliente de la lista.',
  amountUsd: 'Escriba un monto en dólares, por ejemplo 1250 o 1250.50.',
  note: 'Escriba un motivo (al menos 3 letras).',
  delta: 'Escriba un número de puntos distinto de cero, por ejemplo 50 o -50.',
  code: 'Ese código no tiene el formato PT-XXXX-XXXX (lingote) ni DS-XXXX (descuento).',
  reason: 'Escriba el motivo.',
  title: 'Escriba el nombre de la recompensa.',
  pointsCost: 'Escriba cuántos puntos cuesta (un número entero).',
  pointValueUsd: 'Escriba cuántos dólares vale un punto, por ejemplo 1 o 0.5.',
  earnPercent: 'El porcentaje es un número entero entre 1 y 100.',
  multiplier: 'El multiplicador es 1 o 2.',
  giftExpiryDays: 'Los días de vigencia son un número entero, o déjelo vacío para que no venzan.',
  giftCustomMinUsd: 'Escriba el monto mínimo en dólares enteros (desde 1), menor o igual al máximo.',
  giftCustomMaxUsd: 'Escriba el monto máximo en dólares enteros (hasta 50,000), mayor o igual al mínimo.',
  giftQuickAmountsUsd: 'Escriba de 1 a 6 montos distintos, en dólares enteros, separados por comas y dentro del mínimo y el máximo.',
  wishGoalMinUsd: 'Escriba la meta mínima en dólares enteros (desde 1), menor o igual a la máxima.',
  wishGoalMaxUsd: 'Escriba la meta máxima en dólares enteros (hasta 50,000), mayor o igual a la mínima.',
  wishMaxOpen: 'Escriba cuántas listas puede tener abiertas a la vez un cliente: un número entero de 1 a 50.',
  wishQuickCapUsd: 'Escriba el tope de los botones rápidos en dólares enteros (de 1 a 50,000).',
  vipAfterPurchases: 'Escriba cuántas compras hacen falta para entrar a la lista de Hunters: un número entero de 1 a 20.',
  discountExpiryDays: 'Los días de vigencia son un número entero, o déjelo vacío para que no venzan.',
  levels: 'Cada nivel necesita un nombre y los puntos desde los que empieza.',
  recipientName: 'Escriba el nombre de quien recibe el lingote.',
  recipientEmail: 'Escriba el correo de quien lo recibe: con él entra a su Bóveda.',
  recipientWhatsapp: 'Revise el WhatsApp (con código de país) o déjelo en blanco.',
  method: 'Elija cómo pagó.',
  reference: 'Escriba el número de transacción o de recibo (solo en efectivo puede quedar vacío). Nunca un número de tarjeta.',
};
export const loyaltyFieldErrors = (fields) => Object.fromEntries(Object.keys(fields || {}).map((k) => [k, LOYALTY_FIELD_ERROR[k] || 'Revise este campo.']));

// Online payments to look at (DRAFT texts until Julio approves them).
export const PAYMENT_ISSUE_LABEL = {
  no_certificate: 'Pagado, sin lingote',
  manual_review: 'Pago llegó tarde o sobre una orden fallida: sin lingote',
  unknown_order: 'Aviso de pago de una orden que no tenemos',
  amount_mismatch: 'El monto no coincide',
  extra_payment: 'Pagado dos veces',
};
export const PAYMENT_KIND_LABEL = { gift_card: 'Lingote', contribution: 'Aporte a una lista' };
export const PROVIDER_LABEL = { yappy: 'Yappy', paguelofacil: 'PagueloFacil' };
