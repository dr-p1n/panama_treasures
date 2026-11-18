// The "unpublished changes" banner and the Publicar button, shared by Inventario and Contenido.
import { api, el, toast } from './dom.js';
import { publishBanner } from './format.js';

export function createPublishBar() {
  const node = el('div', { class: 'banner' });
  let state = null;

  async function publish(ev) {
    const btn = ev.currentTarget;
    btn.disabled = true;
    try {
      await api('/admin/api/publish', { method: 'POST' });
      toast('Publicación solicitada. Tarda unos minutos en verse en el sitio.');
    } catch (err) {
      toast(err.message, { tone: 'error' });
    } finally {
      btn.disabled = !state?.configured;
    }
  }

  function draw() {
    const b = publishBanner(state);
    if (!b) return node.replaceChildren();
    const parts = [el('span', {}, b.text)];
    if (state.unpublished) {
      const btn = el('button', { type: 'button', class: 'btn primary', onclick: publish }, 'Publicar ahora');
      parts.push(btn);
      if (!state.configured) {
        btn.disabled = true;
        parts.push(el('span', { class: 'muted small' }, 'Publicar todavía no está configurado.'));
      }
    }
    node.className = `banner ${b.tone}`;
    node.replaceChildren(...parts);
  }

  return {
    node,
    set(next) { state = next; draw(); },
    /** After a save: something is now newer than the last publish. */
    markChanged() { state = { ...(state || {}), unpublished: true }; draw(); },
  };
}
