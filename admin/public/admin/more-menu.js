// "Menú" (☰), phone only: a sheet with the sections that do not fit in the bottom bar, each with its screens. Which sections those are
// comes from phoneNav() in nav.js, already cut down to the role's tabs. A native <dialog>: Tab stays inside, Esc closes it, and so does
// "Cerrar" or a tap outside. Closing gives the focus back to the "Menú" button. The texts are DRAFTS until approved.
import { el } from './dom.js';
import { icon } from './icons.js';

const WIDE = '(min-width: 960px)';
// A phone turned sideways can reach the wide layout, where the sheet is not drawn: close it, or the page would stay blocked behind it.
globalThis.matchMedia?.(WIDE).addEventListener('change', (e) => { if (e.matches) document.querySelector('.more-menu[open]')?.close(); });

/** `entries` are menu entries of buildNav; `onPick(tab)` opens a screen; `opener()` returns the button that is on screen now. */
export function createMoreMenu({ entries, onPick, opener }) {
  const box = el('div', { class: 'more-box' });
  const node = el('dialog', { class: 'more-menu', 'aria-labelledby': 'more-title' }, box);
  node.addEventListener('click', (e) => { if (e.target === node) node.close(); }); // the box fills the sheet: only the backdrop reaches the dialog itself
  // Give the focus back to "Menú" only if it got lost (the bar was redrawn under the sheet); a screen that put it in a field keeps it.
  node.addEventListener('close', () => { if (document.activeElement === document.body) opener()?.focus(); });

  function item(view, label, current, mark) {
    const here = view.tabs.includes(current);
    return el('li', {}, el('button', {
      class: 'more-item', type: 'button', 'data-tab': view.tabs[0], 'aria-current': here ? 'page' : 'false',
      onclick: () => { node.close(); onPick(here ? current : view.tabs[0]); },
    }, mark ? icon(mark) : null, el('span', {}, label)));
  }

  /** A section with one screen of the same name is just its button; the others get a heading and one button per screen. */
  function group(entry, current) {
    if (entry.views.length === 1 && entry.views[0].label === entry.label) {
      return el('ul', { class: 'more-list is-single' }, item(entry.views[0], entry.label, current, entry.icon));
    }
    return el('section', { class: 'more-group' },
      el('h3', {}, icon(entry.icon), el('span', {}, entry.label)),
      el('ul', { class: 'more-list', 'aria-label': entry.label }, ...entry.views.map((v) => item(v, v.label, current))));
  }

  return {
    node,
    open(current) {
      box.replaceChildren(
        el('div', { class: 'more-head' }, el('h2', { id: 'more-title' }, 'Menú'), el('button', { type: 'button', class: 'btn', onclick: () => node.close() }, 'Cerrar')),
        ...entries.map((e) => group(e, current)));
      node.showModal();
      box.querySelector('[aria-current="page"]')?.focus();
    },
  };
}
