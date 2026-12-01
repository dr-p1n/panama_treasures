import test from 'node:test';
import assert from 'node:assert/strict';
import { approvedMessage, groupBatches, keyOf, kindLabel, mergeDecided, mergePending, splitSelection } from '../public/admin/drafts-all-format.js';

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
