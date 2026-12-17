// Pure helpers for "Resultados" (the campaign log) and for the sale prompt shown after "Vendido": Spanish labels, money and ROAS as text,
// the history lines of spend and sales, and the checks on what the person types. No DOM. Tested with node --test.
// All texts are Spanish DRAFTS until Julio approves them; nothing here invents a figure.
import { PHASE_LABEL, whenPanama } from './campaigns-format.js';

export const CHANNEL_LABEL = { meta: 'Meta', google: 'Google', influencer: 'Influencer', print: 'Impresos', other: 'Otro', unknown: 'Sin canal' };
/** The channels one can pick (not 'unknown', which only exists as a row for sales nobody tagged). Same order as the server. */
export const CHANNELS = ['meta', 'google', 'influencer', 'print', 'other'];

export const LOG_TEXT = {
  title: 'Resultados de campañas',
  intro: 'Cada campaña con sus ventas, su gasto y su retorno (ROAS). Las campañas terminadas o archivadas se quedan aquí: nada se pierde.',
  roasHelp: 'ROAS = ventas atribuidas a la campaña ÷ gasto. Solo cuentan piezas que la campaña lista y que se vendieron dentro de sus fechas (y que usted no desmarcó).',
  noSpend: 'sin gasto registrado',
  noChannel: 'sin canal',
  empty: 'Todavía no hay campañas.',
  otherHelp: 'Referencia: otras ventas del periodo que NO cuentan para esta campaña (no entran en el ROAS).',
  backfillNote: 'Las ventas anteriores a este registro usan el precio de campaña o de catálogo, no el cobrado: revíselas y corrija el precio.',
};

/** $1,250 or $1,250.50: whole dollars stay whole; when there are cents, always two ($45.50, never $45.5). */
const whole = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 0, maximumFractionDigits: 0 });
const cents = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const usd = (n) => { const v = Number(n) || 0; return Number.isInteger(Math.round(v * 100) / 100) && Math.round(v * 100) % 100 === 0 ? whole.format(v) : cents.format(v); };

/** "3.2×" for a ROAS; the sentence for a missing one. `state` is what the server said: 'ok' | 'no_spend' | 'no_channel'. */
export function roasText(roas, state = roas == null ? 'no_spend' : 'ok') {
  if (state === 'no_channel') return LOG_TEXT.noChannel;
  if (roas == null || state === 'no_spend') return LOG_TEXT.noSpend;
  return `${(Math.round(roas * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}×`;
}

/** Plain reading of a ROAS next to the number: a draft, so the owner sees the meaning without doing the math. */
export function roasMeaning(roas) {
  if (roas == null) return '';
  if (roas >= 1) return `Por cada $1 gastado entraron ${usd(roas)}.`;
  return `Por cada $1 gastado entraron ${usd(roas)}: todavía no cubre el gasto.`;
}

export const salesText = (n) => `${n} venta${n === 1 ? '' : 's'}`;
export const pendingText = (n) => (n ? `${n} por confirmar` : '');

/** Panama's calendar day of a moment, 'YYYY-MM-DD' (the default date of a new spend line). */
export function todayPanama(now = Date.now()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Panama', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(now));
}

/** 'YYYY-MM-DD' -> "5 dic 2026". */
export function dayText(ymd) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || ''));
  if (!m) return String(ymd ?? '');
  return new Intl.DateTimeFormat('es', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))));
}

/** A dollar amount typed by a person ("12.50", "12,50", "$1,200") -> a number, or NaN when it is not a positive amount with at most two decimals. */
export function amountFromText(text) {
  const t = String(text ?? '').trim().replace(/^\$\s*/, '').replace(/,(?=\d{1,2}$)/, '.').replace(/,(?=\d{3})/g, '');
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(t)) return NaN;
  const n = Number(t);
  return n > 0 ? n : NaN;
}

/** The price charged for a sale, typed as whole dollars: a number, or NaN. */
export function wholeFromText(text) {
  const t = String(text ?? '').trim().replace(/^\$\s*/, '').replace(/,(?=\d{3})/g, '');
  return /^\d{1,9}$/.test(t) ? Number(t) : NaN;
}

/** The sentence under the date of a campaign row: "27 nov 2026 a 30 nov 2026". */
export const windowText = (c) => (c.startsAt == null && c.endsAt == null ? 'sin fechas' : `${whenPanama(c.startsAt)} a ${whenPanama(c.endsAt)}`);
export const phaseText = (c) => PHASE_LABEL[c.phase] || c.phase;

const FIELD = { sale_price: 'el precio cobrado', sale_campaign: 'la campaña de una venta', sale_channel: 'el canal de una venta' };

/** A history line for a money event of a campaign, in words (owner only). */
export function moneyEventText(e) {
  const f = String(e.field || '');
  const line = (v) => (v ? `${dayText(v.spentOn)} · ${CHANNEL_LABEL[v.channel] || v.channel} · ${usd(v.amountUsd)}${v.note ? ` · ${v.note}` : ''}` : '');
  if (f === 'spend_added') return `anotó un gasto: ${line(e.new)}`;
  if (f === 'spend_edited') return `cambió un gasto: ${line(e.old)} → ${line(e.new)}`;
  if (f === 'spend_deleted') return `borró un gasto: ${line(e.old)}`;
  if (f === 'sale_recorded') return `registró una venta (${e.new?.itemId?.toUpperCase?.() ?? 'pieza'}) por ${usd(e.new?.priceUsd)}`;
  if (f === 'sale_voided') return `anuló una venta (${e.old?.itemId?.toUpperCase?.() ?? 'pieza'}): la pieza dejó de estar vendida`;
  if (f === 'sale_confirmed') return `confirmó una venta (${e.new?.itemId?.toUpperCase?.() ?? 'pieza'})`;
  if (f === 'sale_price') return `cambió ${FIELD[f]} de ${e.new?.itemId?.toUpperCase?.() ?? 'una pieza'}: ${usd(e.old?.value)} → ${usd(e.new?.value)}`;
  if (f === 'sale_campaign') return `${e.new?.value ? 'atribuyó' : 'quitó de la campaña'} la venta de ${e.new?.itemId?.toUpperCase?.() ?? 'una pieza'}`;
  if (f === 'sale_channel') return `cambió ${FIELD[f]} de ${e.new?.itemId?.toUpperCase?.() ?? 'una pieza'}: ${CHANNEL_LABEL[e.old?.value] || 'sin canal'} → ${CHANNEL_LABEL[e.new?.value] || 'sin canal'}`;
  return f;
}

/**
 * The sentences of the sale prompt (after a piece is marked Vendida), from the sale the server returned.
 * `attributed` = it counts for a campaign right now.
 */
export function salePromptText(sale) {
  const attributed = sale.campaignId != null;
  const proposed = sale.suggestedCampaignId != null;
  return {
    title: 'Venta registrada',
    intro: `${sale.label || sale.itemId}: precio esperado ${usd(sale.listPriceUsd)}${proposed ? ` (precio de la campaña «${sale.suggestedTitle || sale.suggestedCampaignId}»)` : ' (precio de catálogo)'}.`,
    campaignLabel: proposed ? `Este cliente vino por la campaña «${sale.suggestedTitle || sale.suggestedCampaignId}»` : '',
    campaignHint: proposed
      ? (attributed ? 'Si el cliente ya venía por otra vía, desmárquelo: así la venta no cuenta para el retorno de la campaña.' : 'Desmarcado: la venta no cuenta para la campaña.')
      : 'Esta pieza no estaba en ninguna campaña en curso, así que no cuenta para ninguna.',
    priceLabel: 'Precio realmente cobrado (USD)',
    channelLabel: 'Por dónde llegó el cliente (opcional)',
    save: 'Confirmar venta',
    later: 'Después',
  };
}
