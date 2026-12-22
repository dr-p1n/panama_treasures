// The "Filtros" drop-downs of the three inventories, with the "N de M piezas" line. On a phone they wait behind a
// button that says what is chosen; on a wide screen they are always drawn. All texts are Spanish DRAFTS.
import { el } from './dom.js';
import { filtersLabel } from './filter-format.js';
import { applyFacets, facetCounts } from './facet-format.js';

/** Returns { node, apply(items), update(items, shown), clear() }. The screen owns the list and re-draws on `onChange`. */
export function facetBar({ facets, onChange }) {
  const picks = Object.fromEntries(facets.map((f) => [f.id, '']));
  const selects = facets.map((f) => {
    const node = el('select', { onchange: () => { picks[f.id] = node.value; onChange(); } });
    return node;
  });
  const count = el('p', { class: 'muted count', 'aria-live': 'polite' });
  const box = el('div', { class: 'facet-box' }, facets.map((f, k) => el('label', { class: 'facet' }, el('span', { class: 'fbar-label' }, f.label), selects[k])));
  const toggle = el('button', { type: 'button', class: 'btn fbar-toggle', 'aria-expanded': 'false', onclick: () => {
    toggle.setAttribute('aria-expanded', String(node.classList.toggle('is-open')));
  } }, 'Filtros');
  const node = el('div', { class: 'facets' }, el('div', { class: 'facet-head' }, count, toggle), box);
  box.hidden = true;
  toggle.hidden = true;

  /** Call on every draw of the list: the choices and their counts follow the pieces as they are now. */
  function update(items, shown) {
    const groups = facets.map((f, k) => {
      const counts = facetCounts(items, f);
      const options = f.options(items);
      // A choice no piece has any more (it was just edited) stays listed, so the screen never filters by something invisible.
      if (picks[f.id] && !options.some((o) => o.value === picks[f.id])) options.push({ value: picks[f.id], label: picks[f.id] });
      selects[k].replaceChildren(el('option', { value: '' }, 'Todos'), ...options.map((o) => el('option', { value: o.value }, `${o.label} (${counts[o.value] || 0})`)));
      selects[k].value = picks[f.id];
      return { id: f.id, options };
    });
    toggle.textContent = filtersLabel(groups, picks);
    box.hidden = toggle.hidden = !items.length;
    count.textContent = `${shown} de ${items.length} piezas`;
  }

  return {
    node,
    apply: (items) => applyFacets(items, facets, picks),
    update,
    clear() { for (const k of Object.keys(picks)) picks[k] = ''; },
    /** Drop a choice that no longer exists (a deleted location). True when the list has to be drawn again. */
    prune(items) {
      let changed = false;
      for (const f of facets) if (f.strict && picks[f.id] && !f.options(items).some((o) => o.value === picks[f.id])) { picks[f.id] = ''; changed = true; }
      return changed;
    },
  };
}
