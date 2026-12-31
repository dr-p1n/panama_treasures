// The search box and filter chips shared by Citas, Consultas and VIP. The screen owns the data and re-draws on `onChange`;
// this only holds what the person typed or chose, and draws the counts it is given. All texts are Spanish DRAFTS.
import { el } from './dom.js';
import { filtersLabel, shownLine } from './filter-format.js';

/** groups: [{ id, label, options: [{ value, label }] }] (a "Todas" chip is added first). Returns { node, state, update }.
 *  `fold`: on a phone the chips wait behind a "Filtros" button (on a wide screen they are always drawn). */
export function filterBar({ label, placeholder, groups, onChange, fold = false }) {
  const state = { query: '', picks: Object.fromEntries(groups.map((g) => [g.id, ''])) };
  let counts = {};
  const input = el('input', { type: 'search', placeholder, 'aria-label': label, autocomplete: 'off', oninput: () => { state.query = input.value; onChange(state); } });
  const line = el('p', { class: 'muted small fbar-line', 'aria-live': 'polite' });
  const chipsBox = el('div', { class: 'fbar-groups' });
  const toggle = fold ? el('button', { type: 'button', class: 'btn fbar-toggle', 'aria-expanded': 'false', onclick: () => {
    toggle.setAttribute('aria-expanded', String(node.classList.toggle('is-open')));
  } }, filtersLabel(groups, state.picks)) : null;

  function drawChips() {
    if (toggle) toggle.textContent = filtersLabel(groups, state.picks);
    chipsBox.replaceChildren(...groups.map((g) => el('div', { class: 'fbar-group' }, el('span', { class: 'fbar-label', 'aria-hidden': 'true' }, g.label),
      el('div', { class: 'chips', role: 'group', 'aria-label': g.label },
      ...[{ value: '', label: 'Todas' }, ...g.options].map((o) => {
        const open = state.picks[g.id] === o.value;
        const n = counts[g.id]?.[o.value];
        return el('button', { type: 'button', class: 'chip', 'aria-pressed': open ? 'true' : 'false',
          onclick: () => { if (open) return; state.picks[g.id] = o.value; drawChips(); onChange(state); } },
        o.label, n == null ? null : el('span', { class: 'chip-c' }, ` ${n}`));
      })))));
  }

  /** Call after every load: `countsByGroup` is { groupId: { value: n } }, `shown` of `total` items are drawn. */
  function update({ countsByGroup, shown, total }) {
    counts = countsByGroup || {};
    drawChips();
    line.textContent = shownLine(shown, total, state.query.trim() !== '' || Object.values(state.picks).some(Boolean));
  }

  const node = el('div', { class: fold ? 'fbar fbar-fold' : 'fbar', role: 'search' }, ...[input, toggle, chipsBox, line].filter(Boolean));
  drawChips();
  return { node, state, update };
}
