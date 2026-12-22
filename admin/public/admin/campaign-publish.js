// "Publicar campaña": one question with two answers, keep it as a draft or send it to production now. Texts are DRAFTS.
// Resolves 'draft', 'live' or null (cancel, Esc).
import { el } from './dom.js';

export function askCampaignPublish({ name, alreadyReady, blocker, warnings }) {
  return new Promise((resolve) => {
    let answer = null;
    const choose = (value) => { answer = value; dlg.close(); };
    const cancel = el('button', { type: 'button', class: 'btn', onclick: () => choose(null) }, 'Cancelar');
    const draft = el('button', { type: 'button', class: 'btn', onclick: () => choose('draft') }, alreadyReady ? 'Guardar sin publicar' : 'Guardar como borrador');
    const live = el('button', { type: 'button', class: 'btn primary', disabled: Boolean(blocker), onclick: () => choose('live') }, 'Publicar en producción');
    const dlg = el('dialog', { class: 'dlg', 'aria-labelledby': 'cpub-title' },
      el('h2', { id: 'cpub-title' }, `Publicar «${name}»`),
      el('div', { class: 'pub-body' },
        el('p', {}, alreadyReady
          ? '«Guardar sin publicar» guarda los cambios; saldrán con la próxima publicación. «Publicar en producción» los envía ahora.'
          : '«Guardar como borrador» no cambia el sitio. «Publicar en producción» la envía al sitio público ahora.'),
        blocker ? el('p', { class: 'notice error' }, `Todavía no se puede publicar. ${blocker}`) : null,
        warnings.length ? el('section', { class: 'pub-sec' }, el('h3', {}, 'Revise antes de publicar'), el('ul', { class: 'warns' }, warnings.map((w) => el('li', { class: 'warn-line' }, `⚠ ${w.message}`)))) : null,
        el('p', { class: 'muted small' }, 'Publicar en producción envía también los demás cambios pendientes del inventario y del contenido. Tarda unos minutos en verse.')),
      el('div', { class: 'dlg-actions' }, cancel, draft, live));
    dlg.addEventListener('close', () => { dlg.remove(); resolve(answer); });
    document.body.append(dlg);
    dlg.showModal();
    cancel.focus();
  });
}
