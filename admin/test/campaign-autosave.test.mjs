import test from 'node:test';
import assert from 'node:assert/strict';
import { DRAFT_TTL_MS, browserStore, clearDraft, clearPart, listDrafts, loadDraft, sameData, saveDraft, usefulDraft } from '../public/admin/campaign-autosave.js';

/** A minimal localStorage stand-in, with optional failure modes. */
function fakeStore({ failWrites = false } = {}) {
  const m = new Map();
  return {
    get length() { return m.size; },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { if (failWrites) throw new Error('QuotaExceededError'); m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
    raw: m,
  };
}

const form = { status: 'draft', startsAt: '2026-11-27T00:00', endsAt: '2026-11-30T23:59', titleEs: 'Black Friday Weekend' };
const pieces = [{ itemId: 'pt-001', priceUsd: 1500, wasPriceUsd: null, label: 'Bvlgari Diagono', catalogPriceUsd: 1800 }];
const NOW = 1_800_000_000_000;

test('a saved copy comes back as it was left, with its time and base version', () => {
  const s = fakeStore();
  assert.equal(saveDraft(s, 'c1', { baseUpdatedAt: 111, form, pieces }, NOW), true);
  const d = loadDraft(s, 'c1', NOW + 1000);
  assert.deepEqual(d, { savedAt: NOW, baseUpdatedAt: 111, form, pieces });
  assert.equal(loadDraft(s, 'other', NOW), null);
});

test('with nothing unsaved the copy is removed; an emptied piece list still counts as a change', () => {
  const s = fakeStore();
  saveDraft(s, 'c1', { baseUpdatedAt: 1, form, pieces: null }, NOW);
  assert.ok(loadDraft(s, 'c1', NOW));
  assert.equal(saveDraft(s, 'c1', { baseUpdatedAt: 1, form: null, pieces: null }, NOW), false);
  assert.equal(loadDraft(s, 'c1', NOW), null);
  assert.equal(saveDraft(s, 'c1', { baseUpdatedAt: 1, form: null, pieces: [] }, NOW), true);
  assert.deepEqual(loadDraft(s, 'c1', NOW).pieces, []);
});

test('clearPart keeps the other part and drops the copy when nothing is left', () => {
  const s = fakeStore();
  saveDraft(s, 'c1', { baseUpdatedAt: 1, form, pieces }, NOW);
  clearPart(s, 'c1', 'form', NOW);
  const d = loadDraft(s, 'c1', NOW);
  assert.equal(d.form, null);
  assert.deepEqual(d.pieces, pieces);
  assert.equal(d.savedAt, NOW);
  clearPart(s, 'c1', 'pieces', NOW);
  assert.equal(loadDraft(s, 'c1', NOW), null);
  assert.equal(s.raw.size, 0);
  clearPart(s, 'missing', 'form', NOW); // nothing to clear: no error
});

test('a copy older than 14 days is dropped, not offered', () => {
  const s = fakeStore();
  saveDraft(s, 'c1', { baseUpdatedAt: 1, form }, NOW);
  assert.ok(loadDraft(s, 'c1', NOW + DRAFT_TTL_MS - 1));
  assert.equal(loadDraft(s, 'c1', NOW + DRAFT_TTL_MS + 1), null);
  assert.equal(s.raw.size, 0);
});

test('damaged or foreign storage content is ignored, never thrown', () => {
  const s = fakeStore();
  for (const raw of ['not json', '{}', '{"v":2,"savedAt":1}', `{"v":1,"savedAt":${NOW},"form":null,"pieces":null}`, `{"v":1,"savedAt":${NOW},"pieces":[1,2]}`, 'null', '[]']) {
    s.raw.set('pt-admin:campaign-draft:c1', raw);
    assert.equal(loadDraft(s, 'c1', NOW), null, raw);
  }
});

test('storage that is missing, blocked or full never breaks the editor', () => {
  assert.equal(saveDraft(null, 'c1', { baseUpdatedAt: 1, form }), false);
  assert.equal(loadDraft(null, 'c1'), null);
  assert.equal(saveDraft(fakeStore({ failWrites: true }), 'c1', { baseUpdatedAt: 1, form }), false);
  assert.deepEqual(listDrafts(null), []);
  clearDraft(null, 'c1');
  assert.equal(browserStore(), null); // node has no localStorage
  const hostile = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() { throw new Error('blocked'); }, get length() { throw new Error('blocked'); } };
  assert.equal(loadDraft(hostile, 'c1'), null);
  assert.equal(saveDraft(hostile, 'c1', { baseUpdatedAt: 1, form }), false);
  assert.deepEqual(listDrafts(hostile), []);
});

test('an oversized copy is not written', () => {
  const s = fakeStore();
  const huge = Array.from({ length: 3000 }, (_, i) => ({ itemId: `pt-${i}`, priceUsd: 1, label: 'x'.repeat(200) }));
  assert.equal(saveDraft(s, 'c1', { baseUpdatedAt: 1, pieces: huge }, NOW), false);
  assert.equal(s.raw.size, 0);
});

test('listDrafts shows every campaign with an unsaved copy, newest first, ignoring other keys', () => {
  const s = fakeStore();
  saveDraft(s, 'a', { baseUpdatedAt: 1, form }, NOW);
  saveDraft(s, 'b', { baseUpdatedAt: 1, pieces }, NOW + 5000);
  saveDraft(s, 'old', { baseUpdatedAt: 1, form }, NOW - DRAFT_TTL_MS - 1);
  s.setItem('something-else', 'x');
  assert.deepEqual(listDrafts(s, NOW + 6000), [{ id: 'b', savedAt: NOW + 5000 }, { id: 'a', savedAt: NOW }]);
});

test('sameData ignores key order but not values', () => {
  assert.equal(sameData({ a: 1, b: { c: 2, d: [1, 2] } }, { b: { d: [1, 2], c: 2 }, a: 1 }), true);
  assert.equal(sameData({ a: 1 }, { a: 2 }), false);
  assert.equal(sameData([1, 2], [2, 1]), false);
});

test('usefulDraft offers only what still differs from what is saved', () => {
  const saved = [{ itemId: 'pt-001', priceUsd: 1500, wasPriceUsd: null }];
  const d = { savedAt: NOW, baseUpdatedAt: 1, form, pieces };
  // same form and same prices as saved: nothing to restore
  assert.equal(usefulDraft(d, form, saved), null);
  // the form differs: only the form is offered (labels on the pieces do not count as a difference)
  const u = usefulDraft(d, { ...form, titleEs: 'Otro' }, saved);
  assert.deepEqual(u.form, form);
  assert.equal(u.pieces, null);
  // prices differ: only the pieces are offered
  const v = usefulDraft(d, form, [{ itemId: 'pt-001', priceUsd: 1700, wasPriceUsd: null }]);
  assert.equal(v.form, null);
  assert.deepEqual(v.pieces, pieces);
  // a piece added after the copy was left also counts as different
  assert.ok(usefulDraft(d, form, [...saved, { itemId: 'pt-002', priceUsd: null, wasPriceUsd: null }]).pieces);
  assert.equal(usefulDraft(null, form, saved), null);
});
