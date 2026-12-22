// "Atrás" (the phone's or the browser's) walks the panel's screens instead of leaving the panel. Each section is one
// history entry, numbered so a refused "atrás" can be undone; a screen opened inside a section (one campaign, one
// text) is one more entry on top of it. An open window closes first. Unsaved changes always ask before leaving.
import { confirmLeave, isDirty, setDirty } from './guard.js';

let pos = 0;
let ignore = false;    // the next popstate is our own move
let closeSub = null;   // while a screen inside a section is open: how to go back to the section's list
let nav = null;        // { current(), knows(tab), open(tab) } from the shell

const hashTab = () => decodeURIComponent(globalThis.location.hash.replace(/^#\/?/, ''));
function write(method, n, url) {
  try { globalThis.history[method]({ n }, '', url); } catch { /* the preview iframe may forbid it */ }
}
function move(steps) {
  if (!steps) return;
  ignore = true;
  globalThis.history.go(steps);
}

/** The shell is drawn. Assigned, not added: the demo draws it again and must not leave the old one listening. */
export function startBack(shell) {
  nav = shell;
  pos = globalThis.history.state?.n ?? 0;
  ignore = false;
  closeSub = null;
  globalThis.history.scrollRestoration = 'manual';   // each screen is drawn again, from the top
  globalThis.onpopstate = onPop;
  // Something typed in a window: "atrás" asks before closing it over the person's work.
  globalThis.document.addEventListener('input', (ev) => { const d = ev.target.closest?.('dialog'); if (d) d.dataset.typed = '1'; });
}

/** A section is about to be drawn. `isNew` = another section than the one on screen. */
export function wentTo(url, isNew) {
  const inside = closeSub;
  closeSub = null;
  if (inside && !isNew) { pos -= 1; move(-1); return; }   // the same section again: back down to its list
  if (inside) { write('replaceState', pos, url); return; }   // leaving from inside: "atrás" then lands on the list
  if (isNew) write('pushState', ++pos, url);
  else write('replaceState', pos, url);
}

/** A screen inside the section was opened; `close` draws the section's list again. */
export function subOpened(close) {
  if (!closeSub) write('pushState', ++pos, globalThis.location.href);
  closeSub = close;
}

/** The section's list is on screen again, by its own button or after a save: drop the extra entry. */
export function subClosed() {
  if (!closeSub) return;
  closeSub = null;
  pos -= 1;
  move(-1);
}

function onPop(ev) {
  if (ignore) { ignore = false; return; }
  const n = ev.state?.n ?? pos + 1;   // an address typed by hand has no number: it is a newer entry
  const open = [...globalThis.document.querySelectorAll('dialog[open]')];
  if (open.length) {
    if (!open.some((d) => d.dataset.typed) || confirmWindow()) open.forEach((d) => d.close());
    move(pos - n);
    return;
  }
  const tab = hashTab();
  const same = tab === nav.current();
  if (same && closeSub && n < pos) {
    if (!confirmLeave()) { move(pos - n); return; }
    pos = n;
    const close = closeSub;
    closeSub = null;
    close();
    return;
  }
  if (same || !nav.knows(tab)) { pos = n; return; }
  if (!confirmLeave()) { move(pos - n); return; }
  pos = n;
  closeSub = null;
  nav.open(tab);
}

/** Closing a window with something typed asks too, and leaves the screen's own "unsaved" mark as it was. */
function confirmWindow() {
  const was = isDirty();
  setDirty(true);
  const ok = confirmLeave();
  setDirty(was);
  return ok;
}
