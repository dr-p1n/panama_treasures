// The e-mail to the person who receives a lingote, when the owner creates it in the admin. Plain-JS copy of buildGiftMail in
// src/lib/loyalty-logic.ts (parity test in scripts/test-loyalty.mjs). DRAFT wording: Julio approves it before it is sent to anyone.
// The code is never in the e-mail: the recipient sees it signed in with this same address.
import { usd } from '../../public/admin/loyalty-format.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const date = (ms) => { const d = new Date(ms - 5 * 3_600_000); return `${d.getUTCDate()} de ${MONTHS[d.getUTCMonth()]} de ${d.getUTCFullYear()}`; }; // Panama: UTC−5 all year

export function giftMail(c, siteUrl) {
  const amount = usd(c.amountCents);
  const from = c.buyerName ? `${c.buyerName} le ha regalado` : 'Le han regalado';
  const note = c.message ? `\n\n«${c.message}»` : '';
  const until = c.expiresAt ? `\n\nVálido hasta el ${date(c.expiresAt)}.` : '';
  const text = `${c.recipientName}: ${from} un lingote de ${amount} en Panama Treasures.${note}\n\nPara verlo, entre a su Bóveda con este mismo correo: ${siteUrl}/cuenta/billetera${until}\n\nPanama Treasures · Ciudad de Panamá`;
  const html =
    `<div style="font-family:Arial,Helvetica,sans-serif;background:#0E0D0B;color:#F3EEE3;padding:32px;max-width:480px">` +
    `<p style="margin:0 0 16px;color:#C9C2B3">${esc(c.recipientName)}: ${esc(from)} un lingote de</p>` +
    `<p style="margin:0 0 16px;font-size:34px;color:#D9B44A;font-weight:bold">${esc(amount)}</p>` +
    (c.message ? `<p style="margin:0 0 16px;color:#F3EEE3">«${esc(c.message)}»</p>` : '') +
    `<p style="margin:0 0 16px;color:#C9C2B3">Para verlo, entre a su Bóveda con este mismo correo.</p>` +
    `<p style="margin:0"><a href="${esc(siteUrl)}/cuenta/billetera" style="color:#D9B44A">Abrir mi Bóveda</a></p></div>`;
  return { subject: `${c.buyerName || 'Alguien'} le regaló un lingote de ${amount}`, text, html };
}
