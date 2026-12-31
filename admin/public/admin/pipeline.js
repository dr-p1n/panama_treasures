// Próximamente: what is coming up, in one list: campaigns (read from Campañas), new catalogs waiting in Por aprobar, and the team's
// own entries (videos to publish, catalogs that are planned but not imported). Only the team's own entries can be changed here.
import { api, el, fold, toast } from './dom.js';
import { KIND_LABEL, PHASE_LABEL, STATUS_LABEL, dayLabel, group, relative, toEntries } from './pipeline-format.js';
import { fieldErrors } from './format.js';

const BASE = '/admin/api/pipeline';

export async function renderPipeline(body, me, go) {
  let data;
  let editing = null; // the manual entry loaded in the form, or null for a new one
  const list = el('div');
  const formBox = el('div');
  const intro = el('section', { class: 'card' },
    el('p', { class: 'muted small' }, 'Lo que viene, en orden de fecha: las campañas, los catálogos que esperan aprobación y lo que el equipo anota aquí (videos por publicar, catálogos por llegar). Las campañas se editan en Campañas y las piezas en Por aprobar; esta lista solo las muestra.'));
  body.replaceChildren(intro, formBox, list);

  async function load() {
    try { data = await api(BASE); } catch (err) { return list.replaceChildren(el('p', { class: 'notice error' }, err.message)); }
    drawForm();
    drawList();
  }

  function drawForm() {
    const kind = el('select', { name: 'kind', 'aria-label': 'Tipo' }, el('option', { value: 'video' }, 'Video'), el('option', { value: 'catalog' }, 'Catálogo'), el('option', { value: 'other' }, 'Otro'));
    const title = el('input', { type: 'text', maxlength: '120', placeholder: 'Título (p. ej. Video de la tienda, Catálogo de diciembre)', 'aria-label': 'Título' });
    const due = el('input', { type: 'date', 'aria-label': 'Fecha prevista' });
    const link = el('input', { type: 'url', maxlength: '500', placeholder: 'Enlace (YouTube, Drive…), opcional', 'aria-label': 'Enlace' });
    const notes = el('input', { type: 'text', maxlength: '500', placeholder: 'Nota para el equipo, opcional', 'aria-label': 'Nota' });
    const status = el('select', { 'aria-label': 'Estado' }, ...Object.entries(STATUS_LABEL).map(([v, t]) => el('option', { value: v }, t)));
    if (editing) { kind.value = editing.kind; title.value = editing.title; due.value = editing.dueOn || ''; link.value = editing.link; notes.value = editing.notes; status.value = editing.status; }
    const msg = el('p', { class: 'notice error', hidden: true });

    async function save() {
      msg.hidden = true;
      const payload = { kind: kind.value, title: title.value, dueOn: due.value || null, link: link.value, notes: notes.value, status: status.value };
      try {
        if (editing) await api(`${BASE}/${editing.id}`, { method: 'PATCH', body: payload });
        else await api(BASE, { method: 'POST', body: payload });
        toast(editing ? 'Cambios guardados.' : 'Añadido a la lista.');
        editing = null;
        await load();
      } catch (err) {
        msg.textContent = err.data?.fields ? fieldErrors(err.data.fields) : err.message;
        msg.hidden = false;
      }
    }

    const form = fold('pipe-form', editing ? 'Editar entrada' : '+ Anotar algo que viene', 'add',
      el('section', { class: 'card' },
        el('div', { class: 'pipe-form' }, kind, title, due, link, notes, editing ? status : null),
        msg,
        el('div', { class: 'row' },
          el('button', { type: 'button', class: 'btn primary', onclick: save }, editing ? 'Guardar' : 'Añadir'),
          editing ? el('button', { type: 'button', class: 'btn', onclick: () => { editing = null; drawForm(); } }, 'Cancelar') : null)));
    form.open = !!editing; // shut until asked for; "Editar" opens it
    formBox.replaceChildren(form);
  }

  async function setStatus(item, next) {
    try { await api(`${BASE}/${item.id}`, { method: 'PATCH', body: { status: next } }); await load(); } catch (err) { toast(err.message, { tone: 'error' }); }
  }
  async function remove(item) {
    if (!globalThis.confirm(`¿Quitar “${item.title}” de la lista? No se puede deshacer.`)) return;
    try { await api(`${BASE}/${item.id}`, { method: 'DELETE' }); toast('Quitado de la lista.'); await load(); } catch (err) { toast(err.message, { tone: 'error' }); }
  }

  function row(e, today) {
    const when = e.day ? `${e.dayLabel ? `${e.dayLabel} ` : ''}${dayLabel(e.day)} · ${relative(e.day, today)}` : null;
    const badge = e.source === 'campaign' ? el('span', { class: 'badge' }, PHASE_LABEL[e.phase] || e.phase)
      : e.source === 'manual' ? el('span', { class: e.status === 'ready' ? 'badge ok' : 'badge' }, STATUS_LABEL[e.status]) : null;
    const actions = [];
    if (e.source === 'campaign' && go) actions.push(el('button', { type: 'button', class: 'link', onclick: () => go('campaigns') }, 'Abrir en Campañas'));
    if (e.source === 'queue' && go) actions.push(el('button', { type: 'button', class: 'link', onclick: () => go('drafts') }, me.role === 'owner' ? 'Revisar y aprobar' : 'Ver la lista'));
    if (e.source === 'manual') {
      const i = e.ref;
      if (i.link) actions.push(el('a', { class: 'link', href: i.link, target: '_blank', rel: 'noopener noreferrer' }, 'Abrir enlace'));
      if (i.status === 'planned') actions.push(el('button', { type: 'button', class: 'link', onclick: () => setStatus(i, 'ready') }, 'Marcar listo'));
      if (i.status !== 'published') actions.push(el('button', { type: 'button', class: 'link', onclick: () => setStatus(i, 'published') }, 'Marcar publicado'));
      else actions.push(el('button', { type: 'button', class: 'link', onclick: () => setStatus(i, 'planned') }, 'Volver a planeado'));
      actions.push(el('button', { type: 'button', class: 'link', onclick: () => { editing = i; drawForm(); globalThis.scrollTo?.({ top: 0 }); body.scrollTop = 0; } }, 'Editar'));
      actions.push(el('button', { type: 'button', class: 'link danger', onclick: () => remove(i) }, 'Quitar'));
    }
    return el('li', { class: 'pipe-row' },
      el('span', { class: `pipe-kind k-${e.kind}` }, KIND_LABEL[e.kind]),
      el('div', { class: 'pipe-main' },
        el('p', { class: 'pipe-title' }, e.title, ' ', badge),
        el('p', { class: 'muted small' }, [when, e.detail, e.count ? `${e.count} ${e.count === 1 ? 'pieza' : 'piezas'}` : null, e.notes].filter(Boolean).join(' · ') || 'Sin fecha todavía'),
        actions.length ? el('div', { class: 'dr-actions' }, ...actions) : null));
  }

  function drawList() {
    const groups = group(toEntries(data), data.today);
    if (!groups.length) return list.replaceChildren(el('section', { class: 'card' }, el('p', { class: 'muted' }, 'Todavía no hay nada anotado. Anote con el botón de arriba el próximo video o el próximo catálogo.')));
    list.replaceChildren(...groups.map((g) => {
      const items = el('ul', { class: 'pipe-list' }, ...g.entries.map((e) => row(e, data.today)));
      if (g.id === 'done') return el('details', { class: 'card' }, el('summary', {}, `${g.label} (${g.entries.length})`), items);
      return el('section', { class: `card pipe-group g-${g.id}` }, el('h3', {}, g.label, ' ', el('span', { class: 'muted small' }, String(g.entries.length))), items);
    }));
  }

  await load();
}
