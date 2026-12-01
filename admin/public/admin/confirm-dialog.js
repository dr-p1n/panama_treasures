// A styled in-page confirmation in place of the browser's confirm(): the same <dialog> look as "Revisar y publicar".
// Resolves true only when the person presses the confirm button; Esc, the backdrop's cancel and "Cancelar" resolve false.
// All texts are passed in by the caller (Spanish, "usted").
import { el } from './dom.js';

let seq = 0;
export function askConfirm({ title, message, confirmLabel = 'Confirmar', cancelLabel = 'Cancelar', danger = false }) {
  return new Promise((resolve) => {
    const id = `dlg-${++seq}`;
    const opener = document.activeElement;
    const ok = el('button', { type: 'button', class: danger ? 'btn danger' : 'btn primary' }, confirmLabel);
    const no = el('button', { type: 'button', class: 'btn' }, cancelLabel);
    const paras = (Array.isArray(message) ? message : [message]).filter(Boolean).map((m) => el('p', {}, m));
    const dlg = el('dialog', { class: 'dlg', 'aria-labelledby': id }, el('h2', { id }, title), ...paras, el('div', { class: 'dlg-actions' }, no, ok));
    let answer = false;
    dlg.addEventListener('close', () => { dlg.remove(); if (opener?.isConnected) opener.focus(); resolve(answer); });
    no.addEventListener('click', () => dlg.close());
    ok.addEventListener('click', () => { answer = true; dlg.close(); });
    document.body.append(dlg);
    dlg.showModal();
    no.focus(); // the safe button has the focus
  });
}
