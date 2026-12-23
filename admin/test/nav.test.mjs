import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { badgeCounts, buildNav, firstTab, locate, pageHead, phoneNav } from '../public/admin/nav.js';
import { tabsFor } from '../src/lib/roles.js';

const shape = (nav) => nav.map((e) => [e.label, e.views.map((v) => v.label)]);

test('owner: five entries, the three approval queues are one "Por aprobar" view, no Fotos', () => {
  const nav = buildNav(tabsFor('owner'));
  assert.deepEqual(shape(nav), [
    ['Escritorio', ['Escritorio']],
    ['Inventario', ['Resumen', 'Relojes', 'Joyas y gemas', 'Coleccionables', 'Por aprobar', 'Ventas', 'Menú privado']],
    ['Clientes', ['Resumen', 'Por responder', 'Citas', 'Consultas', 'Perfiles', 'Hunters']],
    ['Campañas', ['Resumen', 'Campañas', 'Resultados', 'Próximamente']],
    ['Lealtad', ['Resumen', 'Compras', 'Clientes y puntos', 'Lingotes', 'Listas', 'Reportes', 'Ajustes', 'Textos']],
    ['Arcade', ['Resumen', 'Juegos', 'Tablas por campaña']],
    ['Contenido', ['Contenido']],
  ]);
  assert.deepEqual(nav[1].views[4].tabs, ['approve-all', 'drafts', 'jewelry-drafts', 'gem-drafts', 'collectible-drafts']);
  assert.equal(nav.some((e) => e.label === 'Otros'), false);
});

test('a tab a role does not have is never drawn: sales sees Escritorio, Inventario (no queue) and Clientes (Citas and Consultas, no VIP)', () => {
  assert.deepEqual(shape(buildNav(tabsFor('sales'))), [['Escritorio', ['Escritorio']], ['Inventario', ['Resumen', 'Relojes', 'Joyas y gemas', 'Coleccionables']], ['Clientes', ['Resumen', 'Por responder', 'Citas', 'Consultas', 'Perfiles']], ['Lealtad', ['Compras', 'Clientes y puntos', 'Lingotes']], ['Arcade', ['Tablas por campaña']]]);
});

test('editor: no Citas, so Clientes holds Por responder and VIP; an empty entry disappears; no role gets an empty menu', () => {
  const nav = buildNav(tabsFor('editor'));
  assert.deepEqual(nav.find((e) => e.id === 'clients').views.map((v) => v.label), ['Resumen', 'Por responder', 'Perfiles', 'Hunters']);
  assert.deepEqual(buildNav([]), []);
  assert.deepEqual(buildNav(['content']).map((e) => e.id), ['content']);
});

test('a tab no entry names lands in "Otros" instead of vanishing; the retired Fotos tab does not', () => {
  const nav = buildNav(['summary', 'photos', 'catalog']);
  assert.deepEqual(shape(nav), [['Escritorio', ['Escritorio']], ['Otros', ['catalog']]]);
});

test('locate finds the entry and view of any tab, including the old hash ids; unknown is null', () => {
  const nav = buildNav(tabsFor('owner'));
  assert.equal(locate(nav, 'gem-drafts').entry.id, 'inventory');
  assert.equal(locate(nav, 'gem-drafts').view.id, 'approve');
  assert.equal(locate(nav, 'pipeline').entry.id, 'campaigns');
  assert.equal(locate(nav, 'vip').entry.id, 'clients');
  assert.equal(locate(nav, 'private-menu').entry.id, 'inventory'); // the private menu is inventory, not a client list
  assert.equal(pageHead(nav, 'private-menu').title, 'Menú privado');
  assert.equal(locate(nav, 'photos'), null);
  assert.equal(firstTab(locate(nav, 'drafts').view), 'approve-all'); // Por aprobar opens on "Todas"
});

test('badgeCounts: pending queues add up under Inventario, requested appointments under Clientes; absent blocks are zero', () => {
  const c = badgeCounts({ drafts: { pending: 2 }, jewelryDrafts: { pending: 1, gems: 0 }, purchases: { requested: 4 }, consultas: { new: 2 } });
  assert.deepEqual(c, { approve: { drafts: 2, 'jewelry-drafts': 1, 'gem-drafts': 0, 'approve-all': 3, 'collectible-drafts': 0 }, entries: { inventory: 3, clients: 6 } });
  // the gems come as `jewelryDrafts.gems` (the shape /admin/api/summary really sends): they count in their chip, in Todas and on Inventario
  const g = badgeCounts({ drafts: { pending: 1 }, jewelryDrafts: { pending: 2, gems: 3 } });
  assert.deepEqual(g.approve, { drafts: 1, 'jewelry-drafts': 2, 'gem-drafts': 3, 'approve-all': 6, 'collectible-drafts': 0 });
  assert.equal(g.entries.inventory, 6);
  assert.deepEqual(badgeCounts(null).entries, { inventory: 0, clients: 0 });
  assert.deepEqual(badgeCounts({ drafts: { pending: 'x' } }).entries, { inventory: 0, clients: 0 });
});

test('pageHead: every screen of every role has a title and a one-line context; a tab no entry names gets its label and no line', () => {
  for (const role of ['owner', 'editor', 'sales']) {
    const nav = buildNav(tabsFor(role));
    for (const e of nav) for (const v of e.views) for (const t of v.tabs) {
      const head = pageHead(nav, t);
      assert.equal(head.title, v.title || v.label); // a view may carry its own page title (Juegos → Arcade)
      assert.ok(head.about.length > 10 && !head.about.includes('\n'), `${role}/${t} needs a context line`);
    }
  }
  assert.deepEqual(pageHead(buildNav(['summary', 'catalog']), 'catalog'), { title: 'catalog', about: '' });
  assert.equal(pageHead(buildNav(tabsFor('owner')), 'gem-drafts').title, 'Por aprobar');
});

test('the sub-screens a sidebar draws are the views of the entry: a role never gets one it lacks, and a single-view entry has none', () => {
  const clients = (role) => buildNav(tabsFor(role)).find((e) => e.id === 'clients').views.map((v) => v.id);
  assert.deepEqual(clients('owner'), ['clients-board', 'todo', 'leads', 'consultas', 'people', 'vip']);
  assert.deepEqual(clients('sales'), ['clients-board', 'todo', 'leads', 'consultas', 'people']);
  assert.deepEqual(clients('editor'), ['clients-board', 'todo', 'people', 'vip']);
  const inventory = (role) => buildNav(tabsFor(role)).find((e) => e.id === 'inventory').views.map((v) => v.id);
  assert.deepEqual(inventory('owner'), ['inventory-board', 'inventory', 'jewelry', 'collectibles', 'approve', 'sales-report', 'private-menu']);
  assert.deepEqual(inventory('editor'), ['inventory-board', 'inventory', 'jewelry', 'collectibles', 'approve', 'private-menu']);
  assert.deepEqual(inventory('sales'), ['inventory-board', 'inventory', 'jewelry', 'collectibles']); // sales never sees the private menu
  const nav = buildNav(tabsFor('owner'));
  assert.deepEqual(nav.filter((e) => e.views.length > 1).map((e) => e.id), ['inventory', 'clients', 'campaigns', 'loyalty', 'game']);
});

test('an area with several screens opens on its board; Lealtad keeps its own Resumen; one screen alone gets none', () => {
  const nav = buildNav(tabsFor('owner'));
  for (const id of ['inventory', 'clients', 'campaigns', 'game']) assert.equal(firstTab(nav.find((e) => e.id === id).views[0]), `board-${id}`);
  assert.equal(firstTab(nav.find((e) => e.id === 'loyalty').views[0]), 'loyalty-summary');
  assert.equal(pageHead(nav, 'board-clients').title, 'Clientes');
  assert.equal(locate(buildNav(tabsFor('sales')), 'board-game'), null); // sales has only the boards in Arcade
});

test('"Todas" (Por aprobar) is first and exists only for a role that has at least two of the queues', () => {
  const approve = (tabs) => buildNav(tabs).find((e) => e.id === 'inventory')?.views.find((v) => v.id === 'approve')?.tabs;
  assert.deepEqual(approve(tabsFor('owner')), ['approve-all', 'drafts', 'jewelry-drafts', 'gem-drafts', 'collectible-drafts']);
  assert.deepEqual(approve(tabsFor('editor')), ['approve-all', 'drafts', 'jewelry-drafts', 'gem-drafts', 'collectible-drafts']);
  assert.equal(approve(tabsFor('sales')), undefined);
  assert.deepEqual(approve(['inventory', 'drafts']), ['drafts']);                    // one queue alone: no point in a merged list
  assert.deepEqual(approve(['inventory', 'jewelry-drafts', 'gem-drafts']), ['approve-all', 'jewelry-drafts', 'gem-drafts']);
  assert.equal(locate(buildNav(tabsFor('owner')), 'approve-all').view.id, 'approve');
  assert.equal(pageHead(buildNav(tabsFor('owner')), 'approve-all').title, 'Por aprobar');
});

test('pageHead: the Juegos view is titled "Arcade" (its chip says Juegos); the boards view keeps its own label', () => {
  const nav = buildNav(tabsFor('owner'));
  assert.equal(pageHead(nav, 'game-launches').title, 'Arcade');
  assert.match(pageHead(nav, 'game-launches').about, /Lance uno en una campaña/);
  assert.equal(pageHead(nav, 'game-boards').title, 'Tablas por campaña');
});

test('collectible-drafts: its own count, added to the Inventario badge but not to "Todas"', () => {
  const c = badgeCounts({ drafts: { pending: 1 }, collectibleDrafts: { pending: 4 } });
  assert.equal(c.approve['collectible-drafts'], 4);
  assert.equal(c.approve['approve-all'], 1);
  assert.equal(c.entries.inventory, 5);
});

test('phone: the bottom bar is Escritorio, Campañas, Inventario, Clientes, in that order, and the rest goes under "Menú"', () => {
  const { bar, more } = phoneNav(buildNav(tabsFor('owner')));
  assert.deepEqual(bar.map((e) => e.label), ['Escritorio', 'Campañas', 'Inventario', 'Clientes']);
  assert.deepEqual(more.map((e) => e.label), ['Lealtad', 'Arcade', 'Contenido']);
});

test('phone: a role only gets what it may open; a missing one of the four leaves a shorter bar', () => {
  const labels = (role) => Object.fromEntries(Object.entries(phoneNav(buildNav(tabsFor(role)))).map(([k, v]) => [k, v.map((e) => e.label)]));
  assert.deepEqual(labels('sales'), { bar: ['Escritorio', 'Inventario', 'Clientes'], more: ['Lealtad', 'Arcade'] });
  assert.deepEqual(labels('editor').bar, ['Escritorio', 'Campañas', 'Inventario', 'Clientes']);
  assert.equal(labels('editor').more.includes('Contenido'), true);
  assert.deepEqual(phoneNav(buildNav([])), { bar: [], more: [] });
  assert.deepEqual(phoneNav(buildNav(['summary', 'inventory'])).more, []); // nothing left over: no "Menú" button
});

test('phone: between the bar and "Menú" every screen of every role is reachable exactly once, "Otros" included', () => {
  for (const tabs of [tabsFor('owner'), tabsFor('editor'), tabsFor('sales'), [...tabsFor('owner'), 'catalog']]) {
    const nav = buildNav(tabs);
    const { bar, more } = phoneNav(nav);
    const screens = (entries) => entries.flatMap((e) => e.views.map((v) => v.id)).sort();
    assert.deepEqual(screens([...bar, ...more]), screens(nav));
  }
  assert.deepEqual(phoneNav(buildNav(['summary', 'catalog'])).more.map((e) => e.label), ['Otros']);
});

test('phone menu CSS: under 960 px only the phone list shows, over it only the side list, and the sheet buttons are 48 px', () => {
  const css = readFileSync(new URL('../public/admin/admin.css', import.meta.url), 'utf8');
  assert.match(css, /@media \(max-width: 959px\) \{ \.nav \.tabs\.tabs-wide \{ display: none; \} \}/);
  assert.match(css, /@media \(min-width: 960px\) \{ \.nav \.tabs\.tabs-phone, \.more-menu \{ display: none; \} \}/);
  assert.match(css, /\.more-item \{[^}]*min-height: 48px;/);
});
