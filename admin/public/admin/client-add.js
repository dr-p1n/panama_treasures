// "Agregar cliente": a dialog that adds a person to the VIP list (the VIP list). Name, WhatsApp and how they agreed to be
// contacted (Ley 81 de 2019) are required; interests and notes are optional. The server checks it all; a refused field gets its own
// Spanish line right under it, not one line at the bottom. All texts are Spanish DRAFTS until Julio approves them.
import { api, el, toast } from './dom.js';
import { clientFieldErrors } from './todo-format.js';

const INTERESTS = [['watch', 'Relojes'], ['jewelry', 'Joyas'], ['gem', 'Gemas'], ['collectible', 'Coleccionables']];

/** Opens the dialog. `onAdded()` runs after the client is saved. */
export function openAddClient({ onAdded } = {}) {
  const opener = document.activeElement;
  const name = el('input', { type: 'text', name: 'name', maxlength: '100', autocomplete: 'off', 'aria-describedby': 'ac-name-err' });
  const phone = el('input', { type: 'tel', name: 'whatsapp', maxlength: '30', placeholder: '+507 6000-0000', autocomplete: 'off', 'aria-describedby': 'ac-whatsapp-err' });
  const boxes = INTERESTS.map(([k, label]) => [k, el('input', { type: 'checkbox', checked: k === 'watch' }), label]);
  const consent = el('input', { type: 'text', name: 'consentNote', maxlength: '300', placeholder: 'Ej.: lo pidió en el local, por WhatsApp', autocomplete: 'off', 'aria-describedby': 'ac-consentNote-err' });
  const consentOn = el('input', { type: 'date', name: 'consentOn' });
  const notes = el('textarea', { name: 'notes', rows: '3', maxlength: '2000' });
  const err = (key) => el('p', { class: 'field-error', id: `ac-${key}-err`, role: 'alert' });
  const errs = { name: err('name'), whatsapp: err('whatsapp'), consentNote: err('consentNote'), interests: err('interests'), consentOn: err('consentOn'), notes: err('notes') };
  const inputs = { name, whatsapp: phone, consentNote: consent, consentOn, notes };
  const save = el('button', { type: 'submit', class: 'btn primary' }, 'Agregar cliente');
  const cancel = el('button', { type: 'button', class: 'btn' }, 'Cancelar');

  const field = (label, input, key, hint) => el('div', { class: 'ac-field' }, el('label', {}, el('span', { class: 'lang' }, label), input), hint ? el('p', { class: 'hint' }, hint) : null, errs[key]);
  const form = el('form', { class: 'ac-form', novalidate: true, onsubmit: async (ev) => {
    ev.preventDefault();
    for (const [k, p] of Object.entries(errs)) { p.textContent = ''; inputs[k]?.removeAttribute('aria-invalid'); }
    save.disabled = true;
    try {
      await api('/admin/api/vip/clients', { method: 'POST', body: {
        name: name.value, whatsapp: phone.value, interests: boxes.filter(([, b]) => b.checked).map(([k]) => k),
        consentNote: consent.value, consentOn: consentOn.value, notes: notes.value,
      } });
      dlg.close();
      toast('Cliente agregado a la lista de Hunters.');
      onAdded?.();
    } catch (e) {
      if (e.data?.fields) {
        const msgs = clientFieldErrors(e.data.fields);
        for (const [k, m] of Object.entries(msgs)) { if (errs[k]) errs[k].textContent = m; inputs[k]?.setAttribute('aria-invalid', 'true'); }
        const first = Object.keys(msgs).map((k) => inputs[k]).find(Boolean);
        first?.focus();
      } else toast(e.message, { tone: 'error' });
    } finally {
      save.disabled = false;
    }
  } },
  field('Nombre', name, 'name'),
  field('WhatsApp', phone, 'whatsapp', 'Con código de país. Es obligatorio: es como le escribimos.'),
  el('fieldset', { class: 'ac-interests' }, el('legend', { class: 'lang' }, 'Le interesan'), el('div', { class: 'row' }, boxes.map(([, b, label]) => el('label', { class: 'check' }, b, el('span', {}, label)))), errs.interests),
  field('Cómo aceptó que lo contactemos (obligatorio)', consent, 'consentNote', 'La ley (Ley 81 de 2019) pide que la persona haya aceptado. Anote cómo y cuándo.'),
  field('Fecha en que lo aceptó (opcional)', consentOn, 'consentOn'),
  field('Notas internas (opcional)', notes, 'notes'),
  el('div', { class: 'dlg-actions' }, cancel, save));

  const dlg = el('dialog', { class: 'dlg', 'aria-labelledby': 'ac-title' }, el('h2', { id: 'ac-title' }, 'Agregar cliente'),
    el('p', { class: 'muted small' }, 'Entra a la lista de Hunters. Solo el equipo la ve.'), form);
  dlg.addEventListener('close', () => { dlg.remove(); if (opener?.isConnected) opener.focus(); });
  cancel.addEventListener('click', () => dlg.close());
  document.body.append(dlg);
  dlg.showModal();
  name.focus();
}
