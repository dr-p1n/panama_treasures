import test from 'node:test';
import assert from 'node:assert/strict';
import { BOXES, FIRST } from '../public/admin/board-format.js';
import { buildNav } from '../public/admin/nav.js';
import { tabsFor } from '../src/lib/roles.js';

test('every screen a board shows has its box, for every role', () => {
  for (const role of ['owner', 'editor', 'sales']) {
    for (const e of buildNav(tabsFor(role))) {
      if (!e.views[0].id.endsWith('-board')) continue;
      for (const v of e.views.slice(1)) assert.ok(BOXES[v.id], `${role}: no box for ${v.id}`);
    }
  }
});

test('a box with nothing to say says so, and a missing block counts as zero', () => {
  assert.deepEqual(BOXES.jewelry.read({}).rows, [['Disponibles', 0], ['Reservados', 0], ['Vendidos', 0]]);
  assert.deepEqual(BOXES.approve.read({ drafts: { pending: 0 } }), { rows: [], note: 'Nada espera aprobación.' });
  assert.deepEqual(BOXES.approve.read({ drafts: { pending: 2 } }).rows, [['Relojes', 2]]);
  assert.deepEqual(BOXES.collectibles.read({ items: [{ status: 'sold' }, { status: 'available' }] }).rows, [['Disponibles', 1], ['Reservados', 0], ['Vendidos', 1]]);
  assert.deepEqual(BOXES.campaigns.read({ campaigns: [{ slug: 'x', phase: 'live' }] }).rows, [['x', 'En curso']]);
});

test('the boxes put first are screens of that area that have a box', () => {
  const nav = buildNav(tabsFor('owner'));
  for (const [area, ids] of Object.entries(FIRST)) {
    const views = nav.find((e) => e.id === area).views.map((v) => v.id);
    for (const id of ids) assert.ok(views.includes(id) && BOXES[id], `${area}: ${id}`);
  }
});
