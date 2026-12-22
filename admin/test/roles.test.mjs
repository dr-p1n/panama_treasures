import test from 'node:test';
import assert from 'node:assert/strict';
import { allowedRoles, can, tabsFor, parseOwnerEmails, normEmail, ROLES, ROLE_LABEL } from '../src/lib/roles.js';

test('three roles, each with a Spanish label', () => {
  assert.deepEqual(ROLES, ['owner', 'editor', 'sales']);
  for (const r of ROLES) assert.ok(ROLE_LABEL[r]);
});

test('deny by default: an unknown route needs an owner, an unknown role needs nothing', () => {
  assert.deepEqual(allowedRoles('GET', '/admin/api/never-heard-of-it/x'), ['owner']);
  assert.deepEqual(allowedRoles('GET', '/anything-else'), ['owner']);
  assert.equal(can('hacker', 'GET', '/admin/api/me'), false);
  assert.equal(can(undefined, 'GET', '/admin/api/me'), false);
  assert.equal(can(null, 'GET', '/admin/api/inventory'), false);
});

test('/admin/api/me is open to every role', () => {
  for (const r of ROLES) assert.equal(can(r, 'GET', '/admin/api/me'), true);
});

test('users: owner only', () => {
  assert.equal(can('owner', 'GET', '/admin/api/users'), true);
  assert.equal(can('owner', 'POST', '/admin/api/users/7'), true);
  for (const r of ['editor', 'sales']) {
    assert.equal(can(r, 'GET', '/admin/api/users'), false, r);
    assert.equal(can(r, 'DELETE', '/admin/api/users/7'), false, r);
  }
});

test('inventory and publish: every role (sales is how Sold/Reserved gets marked from a phone)', () => {
  for (const r of ROLES) {
    assert.equal(can(r, 'GET', '/admin/api/inventory'), true, r);
    assert.equal(can(r, 'PATCH', '/admin/api/inventory/pt-001'), true, r);
    assert.equal(can(r, 'POST', '/admin/api/publish'), true, r);
  }
});

test('content and photos: owner and editor, never sales', () => {
  for (const p of ['/admin/api/content', '/admin/api/content/faqs', '/admin/api/photos', '/admin/api/upload']) {
    assert.equal(can('owner', 'POST', p), true, p);
    assert.equal(can('editor', 'POST', p), true, p);
    assert.equal(can('sales', 'POST', p), false, p);
  }
});

test('leads: owner and sales, never editor', () => {
  assert.equal(can('sales', 'GET', '/admin/api/leads'), true);
  assert.equal(can('owner', 'GET', '/admin/api/leads/3'), true);
  assert.equal(can('editor', 'GET', '/admin/api/leads'), false);
});

test('prefix matching is by path segment: "/admin/api/users-x" is not "/admin/api/users"', () => {
  assert.deepEqual(allowedRoles('GET', '/admin/api/users-x'), ['owner']); // unknown, so owner only
  assert.equal(can('editor', 'GET', '/admin/api/inventory-export'), false); // unknown, not an inventory path
  assert.equal(can('editor', 'GET', '/admin/api/me/../users'), false);
});

test('tabs follow the same rules', () => {
  assert.deepEqual(tabsFor('sales'), ['summary', 'inventory', 'jewelry', 'collectibles', 'labels', 'todo', 'leads', 'consultas', 'loyalty-purchases', 'loyalty-points', 'loyalty-cards', 'game-boards']);
  assert.deepEqual(tabsFor('editor'), ['summary', 'inventory', 'jewelry', 'collectibles', 'labels', 'drafts', 'jewelry-drafts', 'gem-drafts', 'collectible-drafts', 'content', 'campaigns', 'pipeline', 'todo', 'vip', 'private-menu', 'loyalty-purchases', 'loyalty-points', 'loyalty-cards', 'game-boards']);
  assert.deepEqual(tabsFor('owner'), ['summary', 'inventory', 'jewelry', 'collectibles', 'labels', 'sales-report', 'drafts', 'jewelry-drafts', 'gem-drafts', 'collectible-drafts', 'content', 'campaigns', 'campaign-log', 'pipeline', 'todo', 'leads', 'consultas', 'vip', 'private-menu', 'loyalty-summary', 'loyalty-purchases', 'loyalty-points', 'loyalty-cards', 'loyalty-wishlists', 'loyalty-reports', 'loyalty-settings', 'loyalty-texts', 'game-launches', 'game-boards']);
  assert.deepEqual(tabsFor('nobody'), []);
});

test('OWNER_EMAILS: comma, space or semicolon separated, lower-cased, junk dropped', () => {
  const s = parseOwnerEmails('Julio@Example.com, dario@example.com;  nope  \n x@y');
  assert.deepEqual([...s].sort(), ['dario@example.com', 'julio@example.com']);
  assert.equal(parseOwnerEmails(undefined).size, 0);
  assert.equal(normEmail('  A@B.Com '), 'a@b.com');
});

test('campaigns: owner and editor only; sales never', () => {
  for (const [m, p] of [['GET', '/admin/api/campaigns'], ['POST', '/admin/api/campaigns'], ['PATCH', '/admin/api/campaigns/cmp-001'], ['PUT', '/admin/api/campaigns/cmp-001/items']]) {
    assert.equal(can('owner', m, p), true, p);
    assert.equal(can('editor', m, p), true, p);
    assert.equal(can('sales', m, p), false, p);
  }
});

test('drafts (the approval queue): owner and editor use it, only an owner decides, sales never', () => {
  for (const [m, p] of [['GET', '/admin/api/drafts'], ['POST', '/admin/api/drafts'], ['DELETE', '/admin/api/drafts/4'], ['PUT', '/admin/api/drafts/4/photo']]) {
    assert.equal(can('owner', m, p), true, p);
    assert.equal(can('editor', m, p), true, p);
    assert.equal(can('sales', m, p), false, p);
  }
  for (const p of ['/admin/api/drafts/approve', '/admin/api/drafts/reject']) {
    assert.equal(can('owner', 'POST', p), true, p);
    assert.equal(can('editor', 'POST', p), false, p);
    assert.equal(can('sales', 'POST', p), false, p);
  }
});
