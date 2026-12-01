import test from 'node:test';
import assert from 'node:assert/strict';
import { badgeCounts, buildNav, firstTab, locate, pageHead } from '../public/admin/nav.js';
import { tabsFor } from '../src/lib/roles.js';

const shape = (nav) => nav.map((e) => [e.label, e.views.map((v) => v.label)]);

test('owner: five entries, the three approval queues are one "Por aprobar" view, no Fotos', () => {
  const nav = buildNav(tabsFor('owner'));
  assert.deepEqual(shape(nav), [
    ['Resumen', ['Resumen']],
    ['Inventario', ['Relojes', 'Joyas y gemas', 'Por aprobar']],
    ['Clientes', ['Por responder', 'Citas', 'Consultas', 'VIP']],
    ['Campañas', ['Campañas', 'Próximamente']],
    ['Contenido', ['Contenido']],
  ]);
  assert.deepEqual(nav[1].views[2].tabs, ['drafts', 'jewelry-drafts', 'gem-drafts']);
  assert.equal(nav.some((e) => e.label === 'Otros'), false);
});

test('a tab a role does not have is never drawn: sales sees Resumen, Inventario (no queue) and Clientes (Citas and Consultas, no VIP)', () => {
  assert.deepEqual(shape(buildNav(tabsFor('sales'))), [['Resumen', ['Resumen']], ['Inventario', ['Relojes', 'Joyas y gemas']], ['Clientes', ['Por responder', 'Citas', 'Consultas']]]);
});

test('editor: no Citas, so Clientes holds Por responder and VIP; an empty entry disappears; no role gets an empty menu', () => {
  const nav = buildNav(tabsFor('editor'));
  assert.deepEqual(nav.find((e) => e.id === 'clients').views.map((v) => v.label), ['Por responder', 'VIP']);
  assert.deepEqual(buildNav([]), []);
  assert.deepEqual(buildNav(['content']).map((e) => e.id), ['content']);
});

test('a tab no entry names lands in "Otros" instead of vanishing; the retired Fotos tab does not', () => {
  const nav = buildNav(['summary', 'photos', 'catalog']);
  assert.deepEqual(shape(nav), [['Resumen', ['Resumen']], ['Otros', ['catalog']]]);
});

test('locate finds the entry and view of any tab, including the old hash ids; unknown is null', () => {
  const nav = buildNav(tabsFor('owner'));
  assert.equal(locate(nav, 'gem-drafts').entry.id, 'inventory');
  assert.equal(locate(nav, 'gem-drafts').view.id, 'approve');
  assert.equal(locate(nav, 'pipeline').entry.id, 'campaigns');
  assert.equal(locate(nav, 'vip').entry.id, 'clients');
  assert.equal(locate(nav, 'photos'), null);
  assert.equal(firstTab(locate(nav, 'drafts').view), 'drafts');
});

test('badgeCounts: pending queues add up under Inventario, requested appointments under Clientes; absent blocks are zero', () => {
  const c = badgeCounts({ drafts: { pending: 2 }, jewelryDrafts: { pending: 1 }, gemDrafts: { pending: 0 }, purchases: { requested: 4 }, consultas: { new: 2 } });
  assert.deepEqual(c, { approve: { drafts: 2, 'jewelry-drafts': 1, 'gem-drafts': 0 }, entries: { inventory: 3, clients: 6 } });
  assert.deepEqual(badgeCounts(null).entries, { inventory: 0, clients: 0 });
  assert.deepEqual(badgeCounts({ drafts: { pending: 'x' } }).entries, { inventory: 0, clients: 0 });
});

test('pageHead: every screen of every role has a title and a one-line context; a tab no entry names gets its label and no line', () => {
  for (const role of ['owner', 'editor', 'sales']) {
    const nav = buildNav(tabsFor(role));
    for (const e of nav) for (const v of e.views) for (const t of v.tabs) {
      const head = pageHead(nav, t);
      assert.equal(head.title, v.label);
      assert.ok(head.about.length > 10 && !head.about.includes('\n'), `${role}/${t} needs a context line`);
    }
  }
  assert.deepEqual(pageHead(buildNav(['summary', 'catalog']), 'catalog'), { title: 'catalog', about: '' });
  assert.equal(pageHead(buildNav(tabsFor('owner')), 'gem-drafts').title, 'Por aprobar');
});

test('the sub-screens a sidebar draws are the views of the entry: a role never gets one it lacks, and a single-view entry has none', () => {
  const clients = (role) => buildNav(tabsFor(role)).find((e) => e.id === 'clients').views.map((v) => v.id);
  assert.deepEqual(clients('owner'), ['todo', 'leads', 'consultas', 'vip']);
  assert.deepEqual(clients('sales'), ['todo', 'leads', 'consultas']);
  assert.deepEqual(clients('editor'), ['todo', 'vip']);
  const nav = buildNav(tabsFor('owner'));
  assert.deepEqual(nav.filter((e) => e.views.length > 1).map((e) => e.id), ['inventory', 'clients', 'campaigns']);
});
