// The window onto the private catalog, shown on the Escritorio and on the Hunters (VIP) screen: how many pieces invited clients see today and one
// button into the screen where they are loaded. Texts are Spanish DRAFTS until approved.
import { el } from './dom.js';
import { box } from './charts.js';

export function catalogWindow({ visible, hidden }, open) {
  return box('Catálogo privado de Hunters', el('button', { type: 'button', class: 'bd-link', onclick: open }, 'Abrir →'),
    el('p', {}, el('strong', {}, String(visible)), visible === 1 ? ' pieza u oferta visible para los invitados' : ' piezas y ofertas visibles para los invitados'),
    hidden ? el('p', { class: 'muted small' }, `${hidden} sin mostrar (ocultas o con la reserva vencida).`) : null);
}
