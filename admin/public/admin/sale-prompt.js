// The prompt after a piece is marked Vendido: the sale the server just recorded, with the campaign it counts for (if any) and the expected price.
// The person who sold it fixes the price really charged and unticks the campaign if the client did not come through it, then confirms.
// "Después" leaves it recorded and pending; the owner can still review it in Campañas > Resultados. Texts are DRAFTS (campaign-log-format.js).
import { api, el, toast } from './dom.js';
import { fieldErrors } from './format.js';
import { CHANNELS, CHANNEL_LABEL, salePromptText, wholeFromText } from './campaign-log-format.js';
import { BUYER_ERROR, BUYER_TEXT, buyerBody, buyerOption, buyerToast } from './buyer-format.js';

let seq = 0;

/**
 * Show the prompt for `sale` (from a PATCH of inventory/jewelry). Resolves to the updated sale, or null when closed without confirming.
 * `canBuyer`: the person may record who bought (owner and sales; personal data). `role`: once a sale is confirmed only the owner changes its
 * price and campaign, so anyone else sees just the buyer.
 */
export function askSale(sale, { canBuyer = false, role = '' } = {}) {
  return new Promise((resolve) => {
    const T = salePromptText(sale);
    const money = !sale.confirmed || role === 'owner';
    const id = `sale-dlg-${++seq}`;
    const opener = document.activeElement;
    const proposed = money && sale.suggestedCampaignId != null;
    const tick = proposed ? el('input', { type: 'checkbox', id: `${id}-camp`, checked: sale.campaignId != null }) : null;
    const price = el('input', { type: 'text', id: `${id}-price`, inputmode: 'numeric', autocomplete: 'off', value: String(sale.priceUsd), 'aria-describedby': `${id}-err` });
    const channel = el('select', { id: `${id}-ch` },
      el('option', { value: '' }, 'No sé / no aplica'),
      CHANNELS.map((c) => el('option', { value: c, selected: sale.channel === c }, CHANNEL_LABEL[c])));
    const hint = el('p', { class: 'hint' }, T.campaignHint);
    const channelBox = el('label', { class: 'col', for: `${id}-ch` }, el('span', { class: 'lang' }, T.channelLabel), channel);
    const err = el('p', { class: 'field-error', id: `${id}-err`, role: 'alert' });
    const sync = () => {
      const on = Boolean(tick?.checked);
      channelBox.hidden = !on;
      hint.textContent = proposed ? (on ? T.campaignHint : salePromptText({ ...sale, campaignId: null }).campaignHint) : T.campaignHint;
    };
    tick?.addEventListener('change', sync);
    // The buyer (owner and sales): picked from the people already recorded, or typed once. No name = "falta comprador", to fill in later.
    const who = el('select', { id: `${id}-who`, 'aria-label': BUYER_TEXT.label }, el('option', { value: '' }, BUYER_TEXT.fresh));
    const buyerName = el('input', { type: 'text', id: `${id}-bn`, maxlength: '100', autocomplete: 'off', placeholder: 'Nombre y apellido' });
    const buyerWa = el('input', { type: 'tel', id: `${id}-bw`, inputmode: 'tel', maxlength: '24', autocomplete: 'off', placeholder: 'Ej.: 507 6000 0000' });
    const fresh = el('div', { class: 'col' },
      el('label', { class: 'col', for: `${id}-bn` }, el('span', { class: 'lang' }, BUYER_TEXT.nameLabel), buyerName),
      el('label', { class: 'col', for: `${id}-bw` }, el('span', { class: 'lang' }, BUYER_TEXT.whatsappLabel), buyerWa));
    who.addEventListener('change', () => { fresh.hidden = who.value !== ''; });
    const later = el('button', { type: 'button', class: 'btn' }, T.later);
    const ok = el('button', { type: 'submit', class: 'btn primary' }, T.save);
    let answer = null;
    const form = el('form', { class: 'editor', novalidate: true });
    const dlg = el('dialog', { class: 'dlg', 'aria-labelledby': id }, el('h2', { id }, money ? T.title : BUYER_TEXT.title), el('p', {}, money ? T.intro : BUYER_TEXT.intro), form);
    form.append(...[
      proposed ? el('label', { class: 'row', for: `${id}-camp` }, tick, el('span', {}, T.campaignLabel)) : null,
      money ? hint : null,
      money ? el('label', { class: 'col', for: `${id}-price` }, el('span', { class: 'lang' }, T.priceLabel), price) : null,
      money ? channelBox : null,
      canBuyer ? el('label', { class: 'col', for: `${id}-who` }, el('span', { class: 'lang' }, BUYER_TEXT.label), who) : null,
      canBuyer ? fresh : null,
      err,
      el('div', { class: 'dlg-actions' }, later, ok)].filter(Boolean)); // append(null) would write the word "null" into the form
    if (money) sync();
    dlg.addEventListener('close', () => { dlg.remove(); if (opener?.isConnected) opener.focus(); resolve(answer); });
    later.addEventListener('click', () => dlg.close());
    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      err.textContent = '';
      const value = money ? wholeFromText(price.value) : 0;
      if (Number.isNaN(value)) { err.textContent = 'Escriba el precio en dólares, solo números (por ejemplo 1250).'; price.focus(); return; }
      const body = { expectedUpdatedAt: sale.updatedAt };
      if (money) {
        const attributed = Boolean(tick?.checked);
        Object.assign(body, { priceUsd: value, campaignId: attributed ? sale.suggestedCampaignId : null, channel: attributed && channel.value ? channel.value : null, confirmed: true });
      }
      if (canBuyer) {
        const b = buyerBody({ buyerId: who.value, name: buyerName.value, whatsapp: buyerWa.value, hadBuyer: sale.buyerId != null });
        if (b !== undefined) body.buyer = b;
      }
      if (Object.keys(body).length === 1) { dlg.close(); return; } // buyer only and nothing to change
      ok.disabled = true;
      try {
        const out = await api(`/admin/api/sales/${sale.id}`, { method: 'PATCH', body });
        answer = out.sale;
        toast(canBuyer && out.vip?.promoted ? buyerToast(out) : money ? 'Venta confirmada.' : buyerToast(out), { tone: out.vip?.promoted ? 'warn' : 'ok' });
        dlg.close();
      } catch (e) {
        ok.disabled = false;
        const f = e.data?.fields || {};
        const key = Object.keys(f).find((k) => BUYER_ERROR[k]);
        err.textContent = key ? BUYER_ERROR[key] : f && Object.keys(f).length ? fieldErrors(f) : e.message;
      }
    });
    document.body.append(dlg);
    dlg.showModal();
    if (money) { price.focus(); price.select(); } else who.focus();
    // The people already recorded; if the list does not load the prompt still works with "Comprador nuevo".
    if (canBuyer) {
      api('/admin/api/sales/buyers').then((d) => {
        for (const b of d.buyers) who.append(el('option', { value: String(b.id) }, buyerOption(b)));
        if (sale.buyerId) { who.value = String(sale.buyerId); fresh.hidden = true; }
      }).catch(() => {});
    }
  });
}
