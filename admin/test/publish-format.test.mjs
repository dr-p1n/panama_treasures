import test from 'node:test';
import assert from 'node:assert/strict';
import { changeLine, previewSections, publishButton, PUBLISH_TEXT } from '../public/admin/publish-format.js';

const pv = {
  known: true,
  newPieces: [{ id: 'pt-2', title: 'Rolex Datejust 1', priceUsd: 2500, status: 'Available' }],
  changed: [
    { id: 'pt-3', title: 'Omega Seamaster', changes: [{ field: 'priceUsd', from: 1000, to: 800 }] },
    { id: 'pt-4', title: 'Cartier Tank', changes: [{ field: 'status', from: 'Available', to: 'Sold' }, { field: 'priceUsd', from: 4100, to: 4000 }] },
    { id: 'pt-5', title: 'Tudor Black Bay', changes: [{ field: 'hasBox', from: false, to: true }] },
  ],
  removed: [{ id: 'pt-7', title: 'Casio F', reasons: ['price_out_of_range'] }],
  leftOut: [{ id: 'pt-6', title: 'Hamilton Khaki', reasons: ['no_photo'] }],
};

test('changeLine words each kind of change in Spanish', () => {
  assert.equal(changeLine({ field: 'priceUsd', from: 9000, to: 8500 }), 'Precio: $9,000 → $8,500');
  assert.equal(changeLine({ field: 'status', from: 'Available', to: 'Sold' }), 'Estado: Disponible → Vendido');
  assert.equal(changeLine({ field: 'hasBox', from: false, to: true }), 'Caja: no → sí');
  assert.equal(changeLine({ field: 'hasPapers', from: true, to: false }), 'Papeles: sí → no');
});

test('previewSections: groups in reading order with counts; a sold piece with a new price shows in both lists', () => {
  const s = previewSections(pv);
  assert.deepEqual(s.map((x) => x.title), ['Piezas nuevas (1)', 'Piezas vendidas (1)', 'Cambios de precio (2)', 'Otros cambios (1)', 'Salen del sitio (1)', 'Quedan fuera del sitio (1)']);
  const byKey = Object.fromEntries(s.map((x) => [x.key, x.rows]));
  assert.equal(byKey.new[0].detail, '$2,500');
  assert.equal(byKey.sold[0].detail, 'Estado: Disponible → Vendido');
  assert.deepEqual(byKey.price.map((r) => r.detail), ['Precio: $1,000 → $800', 'Precio: $4,100 → $4,000']);
  assert.equal(byKey.removed[0].detail, 'precio menor a $50 (casi siempre es un error de captura)');
  assert.equal(byKey.leftOut[0].detail, 'sin foto');
});

test('previewSections: empty sections vanish; unknown preview draws nothing', () => {
  assert.deepEqual(previewSections({ known: true, newPieces: [], changed: [], removed: [], leftOut: [] }), []);
  assert.deepEqual(previewSections({ known: false, newPieces: [], changed: [], removed: [], leftOut: [] }), []);
  assert.deepEqual(previewSections(undefined), []);
  assert.match(PUBLISH_TEXT.open, /Revisar y publicar/);
});

test('publishButton: main action with changes; a quiet "Publicar de nuevo" when up to date; nothing without a token', () => {
  assert.equal(publishButton(null), null);
  assert.deepEqual(publishButton({ unpublished: true, configured: true }), { label: 'Revisar y publicar', primary: true, disabled: false });
  assert.deepEqual(publishButton({ unpublished: true, configured: false }), { label: 'Revisar y publicar', primary: true, disabled: true });
  assert.deepEqual(publishButton({ unpublished: false, configured: true }), { label: 'Publicar de nuevo', primary: false, disabled: false });
  assert.equal(publishButton({ unpublished: false, configured: false }), null);
});
