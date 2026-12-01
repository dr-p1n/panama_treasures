// Consultas: the people who shared a piece through "Comparte tu pieza" on /consulta-digital (Quilate or Buril). A name and a contact,
// typed by the person, so only owner and sales see it. The team answers by WhatsApp or e-mail and marks the consultation; the person's
// own words are never edited. Deleting is for when the person asks to cancel their data (ARCO). All texts are Spanish DRAFTS.
import { api, el, toast } from './dom.js';
import { formatWhen } from './format.js';
import { CERTAINTY_LABEL, CONSULTA_STATUS_LABEL, PRODUCT_LABEL, contactLink } from './consultas-format.js';

const BASE = '/admin/api/consultas';

export function renderConsultas(body) {
  const summary = el('p', { class: 'muted small' }, 'Cargando…');
  const list = el('div', { class: 'collections' });
  body.replaceChildren(
    el('section', { class: 'card' },
      el('h2', {}, 'Consultas «Comparte tu pieza»'),
      el('p', { class: 'muted small' }, 'Personas que compartieron una pieza desde la página de Quilate o Buril y aceptaron que les contactemos. Respóndales por WhatsApp o correo y márquelas.'),
      summary,
      el('div', { class: 'row' }, el('a', { class: 'btn', href: `${BASE}/export`, download: 'consultas.csv' }, 'Descargar lista (CSV)'))),
    list);

  async function setStatus(c, status) {
    try { await api(`${BASE}/${c.id}`, { method: 'PATCH', body: { status } }); await load(); } catch (err) { toast(err.message, { tone: 'error' }); }
  }

  async function remove(c) {
    if (!globalThis.confirm(`¿Eliminar la consulta de ${c.name}? Se borra para siempre y no se puede deshacer. Úselo cuando la persona pida cancelar sus datos.`)) return;
    try { await api(`${BASE}/${c.id}`, { method: 'DELETE' }); toast('Consulta eliminada.'); await load(); } catch (err) { toast(err.message, { tone: 'error' }); }
  }

  function card(c) {
    const link = contactLink(c.contact);
    const failed = [['Aviso al equipo', c.mailTeam], ['Confirmación al cliente', c.mailClient], ['Hoja de cálculo', c.sheet]].filter(([, v]) => v === 'failed');
    return el('div', { class: 'para' },
      el('div', { class: 'reg-head' }, el('strong', {}, c.name), el('span', { class: `badge ${c.status === 'new' ? 'warn' : ''}` }, CONSULTA_STATUS_LABEL[c.status])),
      el('p', { class: 'muted small' }, [PRODUCT_LABEL[c.product] || c.product, c.material, CERTAINTY_LABEL[c.certainty], formatWhen(c.createdAt), c.lang === 'en' ? 'inglés' : 'español', c.handledBy ? `atendida por ${c.handledBy}` : ''].filter(Boolean).join(' · ')),
      el('p', {}, link.href ? el('a', { href: link.href, target: '_blank', rel: 'noopener noreferrer' }, link.label) : link.label),
      failed.length ? el('p', { class: 'badge off' }, `No llegó: ${failed.map(([n]) => n.toLowerCase()).join(', ')}. La consulta sí está guardada.`) : null,
      el('div', { class: 'row' },
        ...Object.keys(CONSULTA_STATUS_LABEL).filter((s) => s !== c.status).map((s) => el('button', { type: 'button', class: 'btn', onclick: () => setStatus(c, s) }, `Marcar como ${CONSULTA_STATUS_LABEL[s].toLowerCase()}`)),
        el('button', { type: 'button', class: 'btn danger', onclick: () => remove(c) }, 'Eliminar')));
  }

  async function load() {
    try {
      const out = await api(BASE);
      const n = out.counts;
      summary.textContent = n.total ? `${n.new} sin responder · ${n.contacted} contactada(s) · ${n.total} en total.` : 'Todavía no hay consultas.';
      list.replaceChildren(...out.consultas.map(card));
    } catch (err) {
      list.replaceChildren(el('p', { class: 'notice error' }, err.message));
    }
  }
  load();
}
