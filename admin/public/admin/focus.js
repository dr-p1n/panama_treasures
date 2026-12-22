// The first draw of an inventory: when a label's QR asked for a piece, that one comes up open and in view.
import { toast } from './dom.js';

export function openFocused(id, state, list, drawList) {
  const found = id && state.items.some((i) => i.id === id);
  if (found) state.open.add(id);
  drawList();
  if (found) list.querySelector(`[data-id="${id}"]`)?.scrollIntoView({ block: 'start' });
  else if (id) toast('Esa pieza ya no está en el inventario.', { tone: 'warn' });
}
