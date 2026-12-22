// The "unpublished changes" banner and the Publicar button, shared by Inventario and Contenido.
import { api, el, toast } from './dom.js';
import { publishBanner } from './format.js';
import { PUBLISH_TEXT as T, previewSections, publishButton } from './publish-format.js';

export function createPublishBar() {
  const node = el('div', { class: 'banner' });
  let state = null;
  let compact = false;

  /** Ask the server to publish. Called only from the confirmation dialog. */
  async function publish(btn) {
    btn.disabled = true;
    try {
      await api('/admin/api/publish', { method: 'POST' });
      toast('Publicación solicitada. Tarda unos minutos en verse en el sitio.');
      return true;
    } catch (err) {
      toast(err.message, { tone: 'error' });
      return false;
    } finally {
      btn.disabled = false;
    }
  }

  function sectionNode(s) {
    return el('section', { class: 'pub-sec' },
      el('h3', {}, s.title),
      el('ul', { class: 'pub-list' }, s.rows.map((r) => el('li', {}, el('span', {}, r.title), r.detail ? el('span', { class: 'muted small' }, r.detail) : null))));
  }

  /** "Revisar y publicar": list what goes live, then ask. Nothing is sent until the person confirms. */
  async function review(opener) {
    const body = el('div', { class: 'pub-body' }, el('p', { class: 'muted' }, T.loading));
    const confirmBtn = el('button', { type: 'button', class: 'btn primary', disabled: true }, T.confirm);
    const cancelBtn = el('button', { type: 'button', class: 'btn' }, T.cancel);
    const dlg = el('dialog', { class: 'dlg', 'aria-labelledby': 'pub-title' },
      el('h2', { id: 'pub-title' }, T.title), body, el('div', { class: 'dlg-actions' }, cancelBtn, confirmBtn));
    const close = () => { dlg.close(); };
    dlg.addEventListener('close', () => { dlg.remove(); opener?.focus(); });
    cancelBtn.addEventListener('click', close);
    confirmBtn.addEventListener('click', async () => { if (await publish(confirmBtn)) close(); });
    document.body.append(dlg);
    dlg.showModal();
    try {
      const { preview } = await api('/admin/api/publish/preview');
      const sections = previewSections(preview);
      const note = el('p', { class: 'muted small' }, T.footnote);
      const intro = state?.unpublished ? null : el('p', {}, T.againNote);
      body.replaceChildren(intro, ...(!preview.known ? [el('p', {}, T.unknown)] : sections.length ? sections.map(sectionNode) : [el('p', {}, T.none)]), note);
    } catch {
      body.replaceChildren(el('p', {}, T.failed));
    }
    confirmBtn.disabled = !state?.configured;
  }

  function draw() {
    const b = publishBanner(state);
    if (!b) return node.replaceChildren();
    const cut = b.tone === 'warn' ? b.text.indexOf('. ') + 1 : 0;   // the notice after its first sentence can be left out on a phone
    const parts = [el('span', {}, ...(cut ? [b.text.slice(0, cut), el('span', { class: 'banner-more' }, b.text.slice(cut))] : [b.text]))];
    const spec = publishButton(state);
    if (spec) {
      const btn = el('button', { type: 'button', class: spec.primary ? 'btn primary' : 'btn', onclick: (ev) => review(ev.currentTarget) }, spec.label);
      parts.push(btn);
      if (spec.disabled) {
        btn.disabled = true;
        parts.push(el('span', { class: 'muted small' }, 'Publicar todavía no está configurado.'));
      }
    }
    node.className = `banner ${b.tone}${compact ? ' is-compact' : ''}`;
    node.replaceChildren(...parts);
  }

  return {
    node,
    /** A screen that needs the room on a phone shows only the first sentence there. */
    compact() { compact = true; draw(); },
    set(next) { state = next; draw(); },
    /** After a save: something is now newer than the last publish. */
    markChanged() { state = { ...(state || {}), unpublished: true }; draw(); },
  };
}
