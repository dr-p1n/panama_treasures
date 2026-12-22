import test from 'node:test';
import assert from 'node:assert/strict';
import { vipAddedMessage, vipCandidates, vipCode, vipMissing, vipMissingItems, vipBarText, approvedMessage, catalogCards, groupBatches, indexItems, keyOf, kindLabel, mergeDecided, mergePending, missingCount, onlyMissing, photoPath, splitSelection } from '../public/admin/drafts-all-format.js';

const w = (id, at, extra = {}) => ({ id, submittedAt: at, batch: '', ...extra });

test('mergePending: ids of the two tables never collide, and the order is oldest first', () => {
  const rows = mergePending([w(5, 300), w(6, 100)], [w(5, 200, { category: 'ring' })]);
  assert.deepEqual(rows.map((d) => d.key), ['w:6', 'j:5', 'w:5']);
  assert.deepEqual(rows.map((d) => d.type), ['watch', 'jewel', 'watch']);
  assert.deepEqual(mergePending(), []);
});

test('mergeDecided: newest decision first; a row never decided falls back to its submission date', () => {
  const rows = mergeDecided([{ id: 1, decidedAt: 100, submittedAt: 1 }], [{ id: 1, decidedAt: 300, submittedAt: 2 }, { id: 2, decidedAt: null, submittedAt: 200 }]);
  assert.deepEqual(rows.map((d) => d.key), ['j:1', 'j:2', 'w:1']);
});

test('groupBatches: a file stays together (even with jewelry and gems), a hand-typed piece is alone, two tables never share a batch name', () => {
  const rows = mergePending(
    [w(1, 1, { batch: 'imp-9' }), w(2, 2, { batch: 'imp-9' }), w(3, 3)],
    [w(1, 4, { batch: 'imp-9', category: 'ring' }), w(2, 5, { batch: 'imp-9', category: 'gem' })],
  );
  assert.deepEqual(groupBatches(rows).map((g) => g.map((d) => d.key)), [['w:1', 'w:2'], ['w:3'], ['j:1', 'j:2']]);
});

test('splitSelection: the keys become one id list per endpoint; a key no longer in the list is dropped', () => {
  const rows = mergePending([w(5, 1), w(6, 2)], [w(5, 3), w(9, 4)]);
  assert.deepEqual(splitSelection(new Set(['w:5', 'j:5', 'j:9', 'w:99']), rows), { watch: [5], jewel: [5, 9] });
  assert.deepEqual(splitSelection(new Set(), rows), { watch: [], jewel: [] });
  assert.equal(keyOf('watch', 7), 'w:7');
  assert.equal(keyOf('jewel', 7), 'j:7');
});

test('kindLabel: Reloj, Gema, the category of a jewel, and "Joya" when the category is unknown', () => {
  assert.equal(kindLabel({ type: 'watch' }), 'Reloj');
  assert.equal(kindLabel({ type: 'jewel', category: 'gem' }), 'Gema');
  assert.equal(kindLabel({ type: 'jewel', category: 'ring' }, { ring: 'Anillo' }), 'Anillo');
  assert.equal(kindLabel({ type: 'jewel', category: 'xx' }), 'Joya');
});

test('approvedMessage: says where the pieces went, and only watches ask for Publicar', () => {
  assert.equal(approvedMessage({ watch: 0, jewel: 0 }), '');
  assert.match(approvedMessage({ watch: 1, jewel: 0 }), /^1 pieza aprobada y ya está en Inventario\. Pulse Publicar/);
  assert.match(approvedMessage({ watch: 0, jewel: 2 }), /^2 piezas aprobadas y ya están en Joyas y gemas\. Todavía no hay publicación/);
  assert.match(approvedMessage({ watch: 2, jewel: 1 }), /^3 piezas aprobadas y ya están en Inventario y en Joyas y gemas\. Pulse Publicar/);
});

test('catalogCards: pending first, then the approved ones with the photo the piece has now; deleted and sold pieces are left out', () => {
  const pending = mergePending([{ id: 1, submittedAt: 1, photo: { url: 'https://m/a.jpg' } }], [{ id: 2, submittedAt: 2, photo: null }]);
  const decided = mergeDecided([{ id: 7, status: 'approved', itemId: 'pt-100', decidedAt: 5 }, { id: 8, status: 'rejected', itemId: null, decidedAt: 6 }],
    [{ id: 3, status: 'approved', itemId: 'pj-001', decidedAt: 9 }, { id: 4, status: 'approved', itemId: 'pj-002', decidedAt: 8 }, { id: 5, status: 'approved', itemId: 'pj-003', decidedAt: 7 }]);
  const items = indexItems([{ id: 'pt-100', status: 'Available', photo: { url: 'https://m/w.jpg' } }],
    [{ id: 'pj-001', status: 'Available', photo: null }, { id: 'pj-002', status: 'Sold', photo: { url: 'https://m/s.jpg' } }]);
  const cards = catalogCards(pending, decided, items);
  assert.deepEqual(cards.map((c) => `${c.key}:${c.state}`), ['w:1:pending', 'j:2:pending', 'j:3:approved', 'w:7:approved']);
  assert.deepEqual(cards.map((c) => c.missingPhoto), [false, true, true, false]);
  assert.equal(cards[3].photoUrl, 'https://m/w.jpg'); // the item's photo, not the draft's
  assert.equal(missingCount(cards), 2);
  assert.deepEqual(onlyMissing(cards, true).map((c) => c.key), ['j:2', 'j:3']);
  assert.equal(onlyMissing(cards, false).length, 4);
  assert.deepEqual(catalogCards(), []);
});

test('photoPath: a pending draft takes its own endpoint, an approved piece the item one', () => {
  assert.equal(photoPath({ state: 'pending', type: 'watch', id: 4 }), '/admin/api/drafts/4/photo');
  assert.equal(photoPath({ state: 'pending', type: 'jewel', id: 4 }), '/admin/api/jewelry-drafts/4/photo');
  assert.equal(photoPath({ state: 'approved', type: 'watch', id: 4, itemId: 'pt-100' }), '/admin/api/photos/pt-100');
  assert.equal(photoPath({ state: 'approved', type: 'jewel', id: 4, itemId: 'pj-001' }), '/admin/api/photos/jewelry/pj-001');
});

test('photoPath: the back of a watch is ?side=back; jewelry has one photo and ignores the side', () => {
  assert.equal(photoPath({ state: 'pending', type: 'watch', id: 4 }, 'back'), '/admin/api/drafts/4/photo?side=back');
  assert.equal(photoPath({ state: 'approved', type: 'watch', id: 4, itemId: 'pt-100' }, 'back'), '/admin/api/photos/pt-100?side=back');
  assert.equal(photoPath({ state: 'pending', type: 'watch', id: 4 }, 'front'), '/admin/api/drafts/4/photo');
  assert.equal(photoPath({ state: 'pending', type: 'watch', id: 4 }, 'side'), '/admin/api/drafts/4/photo?side=side');
  assert.equal(photoPath({ state: 'approved', type: 'watch', id: 4, itemId: 'pt-100' }, 'detail'), '/admin/api/photos/pt-100?side=detail');
  assert.equal(photoPath({ state: 'approved', type: 'jewel', id: 4, itemId: 'pj-001' }, 'detail'), '/admin/api/photos/jewelry/pj-001');
  assert.equal(photoPath({ state: 'pending', type: 'jewel', id: 4 }, 'back'), '/admin/api/jewelry-drafts/4/photo');
  assert.equal(photoPath({ state: 'approved', type: 'jewel', id: 4, itemId: 'pj-001' }, 'back'), '/admin/api/photos/jewelry/pj-001');
});

test('menú privado: only approved jewelry and gems are candidates; the ones already in the menu are not offered again', () => {
  const cards = [
    { key: 'j:1', type: 'jewel', state: 'approved', itemId: 'pj-001' },
    { key: 'j:2', type: 'jewel', state: 'approved', itemId: 'pg-001' },
    { key: 'j:3', type: 'jewel', state: 'pending', itemId: null },
    { key: 'w:1', type: 'watch', state: 'approved', itemId: 'pt-001' },
  ];
  assert.equal(vipCode('pg-007'), 'PG-007');
  assert.deepEqual(vipCandidates(cards).map((c) => c.key), ['j:1', 'j:2']);
  assert.deepEqual(vipMissing(cards, new Set(['PJ-001'])).map((c) => c.key), ['j:2']);
  assert.deepEqual(vipMissing(cards).map((c) => c.key), ['j:1', 'j:2']);
  assert.deepEqual(vipMissing([]), []);
});

test('vipAddedMessage: says what was added, what was already there and what could not be', () => {
  assert.equal(vipAddedMessage({ added: ['PJ-001'], existing: [], skipped: [] }), '1 pieza agregada al menú privado.');
  assert.equal(vipAddedMessage({ added: ['A', 'B'], existing: ['C'], skipped: [] }), '2 piezas agregadas al menú privado; 1 ya estaba.');
  assert.equal(vipAddedMessage({ added: [], existing: ['A', 'B'], skipped: ['C'] }), '2 ya estaban; 1 no se pudo agregar.');
  assert.equal(vipAddedMessage({}), 'No había nada que agregar.');
});

test('vipMissingItems: what "Agregar todas" would copy (not Sold, not there yet) and the words of the bar', () => {
  const items = [{ id: 'pj-001', status: 'Available' }, { id: 'pj-002', status: 'Reserved' }, { id: 'pg-003', status: 'Sold' }, { id: 'pg-004', status: 'Available' }];
  assert.deepEqual(vipMissingItems(items, new Set(['PJ-001'])).map((i) => i.id), ['pj-002', 'pg-004']);
  assert.deepEqual(vipMissingItems(items).map((i) => i.id), ['pj-001', 'pj-002', 'pg-004']);
  assert.deepEqual(vipMissingItems(), []);
  assert.equal(vipBarText(0, 0), '');
  assert.equal(vipBarText(5, 0), 'Menú privado: todas las joyas y gemas ya están.');
  assert.equal(vipBarText(5, 1), 'Menú privado: 1 pieza todavía no está (de 5).');
  assert.equal(vipBarText(5, 3), 'Menú privado: 3 piezas todavía no están (de 5).');
});
