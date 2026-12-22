// The "Filtros" of the three inventories: mechanism, metal, grade, certificate.
import test from 'node:test';
import assert from 'node:assert/strict';
import { COLLECTIBLE_FACETS, JEWEL_FACETS, WATCH_FACETS, applyFacets, facetCounts, locationFacet, metalsOf } from '../public/admin/facet-format.js';
import { importPlan, TEMPLATE_CSV, parseCsv } from '../public/admin/import-parse.js';

const by = (facets, id) => facets.find((f) => f.id === id);

test('metalsOf: reads the metal from what the shop wrote; a plating is not the metal', () => {
  assert.deepEqual(metalsOf('Oro 18k'), ['Oro']);
  assert.deepEqual(metalsOf('PLATINO'), ['Platino']);
  assert.deepEqual(metalsOf('Plata bañada en oro'), ['Plata']);
  assert.deepEqual(metalsOf('Oro y plata'), ['Oro', 'Plata']);
  assert.deepEqual(metalsOf('Cuproníquel'), ['Níquel']);
  assert.deepEqual(metalsOf('Chapado en oro'), ['Otro material']);
  assert.deepEqual(metalsOf('Polímero'), ['Otro material']);
  assert.deepEqual(metalsOf(''), ['Sin anotar']);
  assert.deepEqual(metalsOf(null), ['Sin anotar']);
});

test('watches: mechanism and papers filter together; an empty choice lets everything through', () => {
  const items = [
    { id: 'a', movement: 'Automatic', hasPapers: true }, { id: 'b', movement: 'Quartz', hasPapers: false }, { id: 'c', movement: 'Automatic', hasPapers: false },
  ];
  const ids = (picks) => applyFacets(items, WATCH_FACETS, picks).map((i) => i.id);
  assert.deepEqual(ids({ movement: '', certificate: '' }), ['a', 'b', 'c']);
  assert.deepEqual(ids({ movement: 'Automatic', certificate: '' }), ['a', 'c']);
  assert.deepEqual(ids({ movement: 'Automatic', certificate: 'no' }), ['c']);
  assert.deepEqual(facetCounts(items, by(WATCH_FACETS, 'movement')), { Automatic: 2, Quartz: 1 });
});

test('coins: grade lists what there is, in grade order, with "Sin grado" last; certificate means a grader', () => {
  const items = [{ grade: 'MS 65', grader: 'PCGS', material: 'Plata' }, { grade: '', grader: 'none', material: 'Oro' }, { grade: 'AU 58', grader: 'NGC', material: 'Plata' }, { grade: 'MS 7', grader: 'none', material: '' }];
  assert.deepEqual(by(COLLECTIBLE_FACETS, 'grade').options(items).map((o) => o.value), ['AU 58', 'MS 7', 'MS 65', 'Sin grado']);
  assert.deepEqual(by(COLLECTIBLE_FACETS, 'metal').options(items).map((o) => o.value), ['Oro', 'Plata', 'Sin anotar']);
  assert.deepEqual(facetCounts(items, by(COLLECTIBLE_FACETS, 'certificate')), { yes: 2, no: 2 });
  assert.equal(applyFacets(items, COLLECTIBLE_FACETS, { grade: 'AU 58', metal: 'Plata', certificate: 'yes' }).length, 1);
});

test('jewelry: metal and certificate', () => {
  const items = [{ material: 'Oro 14k', hasCertificate: true }, { material: 'Plata 925', hasCertificate: false }];
  assert.equal(applyFacets(items, JEWEL_FACETS, { metal: 'Oro', certificate: 'yes' }).length, 1);
  assert.equal(applyFacets(items, JEWEL_FACETS, { metal: 'Plata', certificate: 'yes' }).length, 0);
});

test('watches: brand lists each one once, alphabetically, however it was typed', () => {
  const items = [{ brand: 'Rolex' }, { brand: 'Omega' }, { brand: ' OMEGA ' }, { brand: '' }];
  const brand = by(WATCH_FACETS, 'brand');
  assert.deepEqual(brand.options(items).map((o) => o.label), ['Omega', 'Rolex', 'Sin marca']);
  assert.equal(facetCounts(items, brand).OMEGA, 2);
  assert.equal(applyFacets(items, WATCH_FACETS, { brand: 'OMEGA' }).length, 2);
});

test('the location filter: each place by its id, and the pieces with none (or a deleted one)', () => {
  const facet = locationFacet(() => [{ id: 1, name: 'Vitrina' }]);
  assert.deepEqual([{ locationId: 1 }, { locationId: null }, { locationId: 9 }].map((i) => facet.values(i)[0]), ['1', 'none', 'none']);
  assert.deepEqual(facet.options([]).map((o) => o.label), ['Vitrina', 'Sin ubicación']);
});

test('the import file takes a Metal column, and the template has one', () => {
  const plan = importPlan(parseCsv(TEMPLATE_CSV));
  assert.equal(plan.rows[0].piece.material, 'Acero');
  assert.deepEqual(plan.ignored, []);
});
