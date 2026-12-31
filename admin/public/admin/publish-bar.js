// The "unpublished changes" banner and the Publicar button, shared by Inventario and Contenido.
import { api, el, toast } from './dom.js';
import { publishBanner } from './format.js';
import { PUBLISH_TEXT as T, previewSections, publishButton } from './publish-format.js';

/** `slim`: one quiet line over a list, so the screen's own content comes first. The Escritorio shows the whole notice. */
export function createPublishBar({ slim = false } = {}) {
  const node = el('div', { class: 'banner' });
  let state = null;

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
    const cut = slim ? b.text.indexOf('. ') + 1 : 0;   // the slim line keeps only the first sentence
    const parts = [el('span', {}, cut ? b.text.slice(0, cut) : b.text)];
    const spec = publishButton(state);
    if (spec) {
      const btn = el('button', { type: 'button', class: `btn${spec.primary ? ' primary' : ''}${slim ? ' sm' : ''}`, onclick: (ev) => review(ev.currentTarget) }, spec.label);
      parts.push(btn);
      if (spec.disabled) {
        btn.disabled = true;
        parts.push(el('span', { class: 'muted small' }, 'Publicar todavía no está configurado.'));
      }
    }
    node.className = `banner ${b.tone}${slim ? ' slim' : ''}`;
    node.replaceChildren(...parts);
  }

  return {
    node,
    set(next) { state = next; draw(); },
    /** After a save: something is now newer than the last publish. */
    markChanged() { state = { ...(state || {}), unpublished: true }; draw(); },
  };
}
