// "Registrar venta": opens after a piece is marked Vendido. The amount really charged (starts at the list price) and the buyer, picked from the
// people already recorded or typed once. "Saltar por ahora" leaves the piece sold with no sale record; it can be filled in later from the piece.
import { api, el, toast } from './dom.js';
import { SALE_ERROR, buyerOption, saleBody, saleToast } from './sales-format.js';

let seq = 0;

/** Resolves true when a sale was saved, false when skipped or closed. `item` needs { id, priceUsd } and `title` is shown to the person. */
export function askSale({ item, title }) {
  return new Promise((resolve) => {
    const id = `sale-${++seq}`;
    const opener = document.activeElement;
    const amount = el('input', { type: 'number', min: '0', inputmode: 'numeric', value: String(item.priceUsd ?? ''), 'aria-label': 'Monto cobrado (USD)' });
    const who = el('select', { 'aria-label': 'Comprador' }, el('option', { value: '' }, 'Comprador nuevo'));
    const name = el('input', { type: 'text', maxlength: '100', autocomplete: 'off', placeholder: 'Nombre y apellido', 'aria-label': 'Nombre del comprador' });
    const wa = el('input', { type: 'tel', inputmode: 'tel', maxlength: '24', autocomplete: 'off', placeholder: 'Ej.: 507 6000 0000', 'aria-label': 'WhatsApp del comprador' });
    const fresh = el('div', {}, el('label', { class: 'field' }, el('span', {}, 'Nombre del comprador'), name), el('label', { class: 'field' }, el('span', {}, 'WhatsApp del comprador'), wa));
    const msg = el('p', { class: 'notice error', role: 'alert', hidden: true });
    const save = el('button', { type: 'button', class: 'btn primary' }, 'Guardar venta');
    const skip = el('button', { type: 'button', class: 'btn' }, 'Saltar por ahora');
    const form = el('div', {},
      el('p', { class: 'muted' }, 'Anote lo que se cobró de verdad y quién compró. Así salen bien los reportes y, si repite, pasa solo a la lista VIP.'),
      el('label', { class: 'field' }, el('span', {}, 'Monto cobrado (USD)'), amount),
      el('label', { class: 'field' }, el('span', {}, 'Comprador'), who), fresh, msg);
    const dlg = el('dialog', { class: 'dlg', 'aria-labelledby': id }, el('h2', { id }, `Venta: ${title}`), form, el('div', { class: 'dlg-actions' }, skip, save));
    let saved = false;
    dlg.addEventListener('close', () => { dlg.remove(); if (opener?.isConnected) opener.focus(); resolve(saved); });
    who.addEventListener('change', () => { fresh.hidden = who.value !== ''; });
    skip.addEventListener('click', () => dlg.close());
    save.addEventListener('click', async () => {
      msg.hidden = true;
      const body = saleBody({ amount: amount.value, buyerId: who.value, name: name.value, whatsapp: wa.value });
      if (!Number.isInteger(body.amountUsd) || body.amountUsd < 0) { msg.textContent = SALE_ERROR.amountUsd; msg.hidden = false; amount.focus(); return; }
      save.disabled = true;
      try {
        const r = await api(`/admin/api/sales/${item.id}`, { method: 'PUT', body });
        saved = true;
        toast(saleToast(r), { tone: r.vip?.promoted ? 'warn' : 'ok' });
        dlg.close();
      } catch (e) {
        const f = e.data?.fields || {};
        const key = Object.keys(f).find((k) => SALE_ERROR[k]);
        msg.textContent = key ? SALE_ERROR[key] : e.message; msg.hidden = false;
      } finally { save.disabled = false; }
    });
    document.body.append(dlg);
    dlg.showModal();
    amount.focus();
    // The people already recorded; if the list does not load the dialog still works with "Comprador nuevo".
    // When the piece already has a sale ("Registrar o cambiar la venta"), the form starts with what was saved.
    Promise.all([api('/admin/api/sales/buyers'), api(`/admin/api/sales/${item.id}`)]).then(([d, cur]) => {
      for (const b of d.buyers) who.append(el('option', { value: String(b.id) }, buyerOption(b)));
      if (cur.sale) { amount.value = String(cur.sale.amountUsd); if (cur.sale.buyerId) { who.value = String(cur.sale.buyerId); fresh.hidden = true; } }
    }).catch(() => {});
  });
}
