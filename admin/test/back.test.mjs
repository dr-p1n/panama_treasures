// "Atrás" inside the panel, against a small fake of the browser's history (go() answers at once).
import test from 'node:test';
import assert from 'node:assert/strict';
import { startBack, subClosed, subOpened, wentTo } from '../public/admin/back.js';
import { isDirty, setDirty } from '../public/admin/guard.js';

/** The shell on `first`, with the browser pieces back.js touches. `answer` is what the person says to "¿Salir sin guardarlos?". */
function shell(first = 'summary') {
  const entries = [{ state: null, url: `https://admin.test/#/${first}` }];
  const t = { index: 0, current: first, answer: true, asked: 0, dialogs: [], log: [] };
  const listeners = {};
  globalThis.location = { get href() { return entries[t.index].url; }, get hash() { return new URL(entries[t.index].url).hash; } };
  globalThis.history = {
    scrollRestoration: 'auto',
    get state() { return entries[t.index].state; },
    pushState(state, _, url) { entries.splice(t.index + 1); entries.push({ state, url: String(url) }); t.index += 1; },
    replaceState(state, _, url) { entries[t.index] = { state, url: String(url) }; },
    go(steps) { const to = t.index + steps; if (to < 0 || to >= entries.length) return; t.index = to; globalThis.onpopstate({ state: entries[to].state }); },
  };
  globalThis.document = { querySelectorAll: () => t.dialogs.filter((d) => d.isOpen), addEventListener: (type, fn) => { listeners[type] = fn; } };
  globalThis.confirm = () => { t.asked += 1; return t.answer; };
  setDirty(false);
  // What admin.js does in show().
  t.show = (tab, fromBack = false) => {
    const isNew = tab !== t.current;
    t.current = tab;
    setDirty(false);
    t.log.push(tab);
    if (!fromBack) wentTo(`https://admin.test/#/${tab}`, isNew);
  };
  startBack({ current: () => t.current, knows: (tab) => ['summary', 'inventory', 'campaigns', 'leads'].includes(tab), open: (tab) => t.show(tab, true) });
  t.show(first);
  t.back = () => globalThis.history.go(-1);
  t.window = () => {
    const d = { isOpen: true, dataset: {}, close() { this.isOpen = false; } };
    t.dialogs.push(d);
    d.type = () => listeners.input({ target: { closest: () => d } });
    return d;
  };
  return t;
}

test('atrás walks back through the sections; a redraw of the open one adds no step', () => {
  const t = shell();
  t.show('inventory');
  t.show('inventory');
  t.show('leads');
  t.back();
  assert.equal(t.current, 'inventory');
  t.back();
  assert.equal(t.current, 'summary');
  assert.equal(t.index, 0);
});

test('unsaved changes ask first; cancelling keeps the screen, the mark and the history', () => {
  const t = shell();
  t.show('inventory');
  setDirty(true);
  t.answer = false;
  t.back();
  assert.equal(t.current, 'inventory');
  assert.equal(t.index, 1);
  assert.equal(isDirty(), true);
  t.answer = true;
  t.back();
  assert.equal(t.current, 'summary');
  assert.equal(t.asked, 2);
});

test('an open window closes first and the screen stays', () => {
  const t = shell();
  t.show('inventory');
  const menu = t.window();
  t.back();
  assert.equal(menu.isOpen, false);
  assert.equal(t.current, 'inventory');
  assert.equal(t.index, 1);
  assert.equal(t.asked, 0);
});

test('a window with something typed asks before closing and leaves the screen mark alone', () => {
  const t = shell();
  t.show('inventory');
  const form = t.window();
  form.type();
  t.answer = false;
  t.back();
  assert.equal(form.isOpen, true);
  assert.equal(isDirty(), false);
  t.answer = true;
  t.back();
  assert.equal(form.isOpen, false);
  assert.equal(t.current, 'inventory');
  assert.equal(t.index, 1);
});

test('a screen inside a section goes back to its list, then to the section before', () => {
  const t = shell();
  t.show('campaigns');
  let listed = 0;
  subOpened(() => { listed += 1; });
  subOpened(() => { listed += 1; }); // drawn again after a save: still one step
  setDirty(true);
  t.answer = false;
  t.back();
  assert.equal(listed, 0);
  assert.equal(t.index, 2);
  t.answer = true;
  t.back();
  assert.equal(listed, 1);
  assert.equal(t.current, 'campaigns');
  t.back();
  assert.equal(t.current, 'summary');
});

test('"← Volver" and leaving from inside keep one step per screen', () => {
  const t = shell();
  t.show('campaigns');
  subOpened(() => {});
  subClosed(); // its own "Volver" button
  assert.equal(t.index, 1);
  subOpened(() => {});
  t.show('campaigns'); // the section's own button, from inside
  assert.equal(t.index, 1);
  subOpened(() => {});
  t.show('leads'); // another section, from inside
  t.back();
  assert.equal(t.current, 'campaigns');
  t.back();
  assert.equal(t.current, 'summary');
  assert.equal(t.index, 0);
});
