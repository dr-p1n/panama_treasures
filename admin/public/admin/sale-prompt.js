// The prompt after a piece is marked Vendido: the sale the server just recorded, with the campaign it counts for (if any) and the expected price.
// The person who sold it fixes the price really charged and unticks the campaign if the client did not come through it, then confirms.
// "Después" leaves it recorded and pending; the owner can still review it in Campañas > Resultados. Texts are DRAFTS (campaign-log-format.js).
import { api, el, toast } from './dom.js';
import { fieldErrors } from './format.js';
import { CHANNELS, CHANNEL_LABEL, salePromptText, wholeFromText } from './campaign-log-format.js';

let seq = 0;

/** Show the prompt for `sale` (from a PATCH of inventory/jewelry/collectibles). Resolves to the updated sale, or null when closed without confirming. */
export function askSale(sale) {
  return new Promise((resolve) => {
    const T = salePromptText(sale);
    const id = `sale-dlg-${++seq}`;
    const opener = document.activeElement;
    const proposed = sale.suggestedCampaignId != null;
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
    const later = el('button', { type: 'button', class: 'btn' }, T.later);
    const ok = el('button', { type: 'submit', class: 'btn primary' }, T.save);
    let answer = null;
    const form = el('form', { class: 'editor', novalidate: true });
    const dlg = el('dialog', { class: 'dlg', 'aria-labelledby': id }, el('h2', { id }, T.title), el('p', {}, T.intro), form);
    form.append(...[ // append(null) would write the word "null": a piece in no campaign has no tick box
      proposed ? el('label', { class: 'row', for: `${id}-camp` }, tick, el('span', {}, T.campaignLabel)) : null,
      hint,
      el('label', { class: 'col', for: `${id}-price` }, el('span', { class: 'lang' }, T.priceLabel), price),
      channelBox, err,
      el('div', { class: 'dlg-actions' }, later, ok)].filter(Boolean));
    sync();
    dlg.addEventListener('close', () => { dlg.remove(); if (opener?.isConnected) opener.focus(); resolve(answer); });
    later.addEventListener('click', () => dlg.close());
    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      err.textContent = '';
      const value = wholeFromText(price.value);
      if (Number.isNaN(value)) { err.textContent = 'Escriba el precio en dólares, solo números (por ejemplo 1250).'; price.focus(); return; }
      ok.disabled = true;
      try {
        const attributed = Boolean(tick?.checked);
        const out = await api(`/admin/api/sales/${sale.id}`, { method: 'PATCH', body: {
          priceUsd: value, campaignId: attributed ? sale.suggestedCampaignId : null, channel: attributed && channel.value ? channel.value : null, confirmed: true, expectedUpdatedAt: sale.updatedAt,
        } });
        answer = out.sale;
        toast('Venta confirmada.');
        dlg.close();
      } catch (e) {
        ok.disabled = false;
        err.textContent = e.data?.fields ? fieldErrors(e.data.fields) : e.message;
      }
    });
    document.body.append(dlg);
    dlg.showModal();
    price.focus();
    price.select();
  });
}
