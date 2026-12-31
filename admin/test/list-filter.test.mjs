import test from 'node:test';
import assert from 'node:assert/strict';
import { countBy, filterItems, filtersLabel, norm, shownLine, textMatch } from '../public/admin/filter-format.js';

test('norm: case, accents and spaces do not matter', () => {
  assert.equal(norm('  Ana   PÉREZ '), 'ana perez');
  assert.equal(norm(null), '');
});

test('textMatch: every word must appear, in any field, ignoring accents; an empty query matches all', () => {
  const f = ['Ejemplo: Ana Pérez', 'ana@example.com', 'Rolex Submariner'];
  assert.equal(textMatch(f, 'perez'), true);
  assert.equal(textMatch(f, 'ANA rolex'), true);
  assert.equal(textMatch(f, 'ana omega'), false);
  assert.equal(textMatch(f, '   '), true);
  assert.equal(textMatch([], 'x'), false);
  assert.equal(textMatch([null, undefined, ''], ''), true);
});

test('textMatch: a phone typed any way finds the number stored any way, but short digit runs do not match by accident', () => {
  assert.equal(textMatch(['+507 6000-1111'], '60001111'), true);
  assert.equal(textMatch(['50760001111'], '6000-1111'), true);
  assert.equal(textMatch(['50760001111'], '+507 6000'), true);
  assert.equal(textMatch(['50760001111'], '99'), false);   // two digits: only a plain text match counts
  assert.equal(textMatch(['50760001111'], '6000 2222'), false);
});

test('filterItems: chips and text work together', () => {
  const rows = [{ n: 'Ana', s: 'new' }, { n: 'Beto', s: 'new' }, { n: 'Ana Ruiz', s: 'closed' }];
  const text = (r) => [r.n];
  assert.deepEqual(filterItems(rows, { query: 'ana', text }).map((r) => r.n), ['Ana', 'Ana Ruiz']);
  assert.deepEqual(filterItems(rows, { query: 'ana', text, checks: [(r) => r.s === 'new'] }).map((r) => r.n), ['Ana']);
  assert.deepEqual(filterItems(rows, { text }).length, 3);
});

test('countBy: counts per value plus the total under "", and an item may carry several values', () => {
  assert.deepEqual(countBy([{ s: 'a' }, { s: 'b' }, { s: 'a' }], (r) => r.s), { '': 3, a: 2, b: 1 });
  assert.deepEqual(countBy([{ i: ['watch', 'gem'] }, { i: ['watch'] }, { i: [] }], (r) => r.i), { '': 3, watch: 2, gem: 1 });
  assert.deepEqual(countBy([], () => 'x'), { '': 0 });
});

test('shownLine: total, filtered, empty result, and nothing at all', () => {
  assert.equal(shownLine(5, 5, false), '');
  assert.equal(shownLine(2, 5, true), 'Mostrando 2 de 5.');
  assert.match(shownLine(0, 5, true), /Ninguno coincide/);
  assert.equal(shownLine(0, 0, false), '');
});

test('filtersLabel: the folded button names what is chosen, and only that', () => {
  const groups = [{ id: 'status', options: [{ value: 'requested', label: 'Por confirmar' }] }, { id: 'kind', options: [{ value: 'sell', label: 'Vender una pieza' }] }];
  assert.equal(filtersLabel(groups, { status: '', kind: '' }), 'Filtros');
  assert.equal(filtersLabel(groups, { status: 'requested', kind: '' }), 'Filtros · Por confirmar');
  assert.equal(filtersLabel(groups, { status: 'requested', kind: 'sell' }), 'Filtros · Por confirmar, Vender una pieza');
});
