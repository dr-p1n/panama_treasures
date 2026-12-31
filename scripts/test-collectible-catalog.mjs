// The pure rules of the public collectibles page (src/lib/collectible-catalog.ts).
//
//   node --test scripts/test-collectible-catalog.mjs        # npm run test:collectible-catalog
import test from 'node:test';
import assert from 'node:assert/strict';
import { NO_FILTERS, applyFilters, collectibleTitle, countryName, filterOptions, gradeLine, isListed, metalLabel, relatedCollectibles, sortPieces } from '../src/lib/collectible-catalog.ts';

const piece = (over = {}) => ({
  id: 'pc-001', slug: 'coin-balboa', category: 'coin', titleEs: 'Balboa', titleEn: '', country: 'PA', denomination: '', year: '1931', yearNum: 1931,
  mintMark: '', catalogRef: '', material: 'Plata', fineness: 900, weightG: 26.73, diameterMm: 38, grader: 'PCGS', grade: 'MS 65 RD', status: 'Available',
  priceUsd: 250, image: '/images/collectibles/coin-balboa.jpg', ...over,
});

test('labels: title falls back to Spanish, country is named, metal carries the fineness, grade carries its ending and who graded it', () => {
  assert.equal(collectibleTitle(piece(), 'en'), 'Balboa');
  assert.equal(countryName('PA', 'es'), 'Panamá');
  assert.equal(countryName('PA', 'en'), 'Panama');
  assert.equal(countryName('', 'es'), '');
  assert.equal(metalLabel(piece()), 'Plata .900');
  assert.equal(metalLabel(piece({ material: 'Papel', fineness: null })), 'Papel');
  assert.equal(gradeLine(piece(), 'es'), 'MS 65 RD · PCGS');
  assert.equal(gradeLine(piece({ grade: '', grader: 'none' }), 'es'), 'Sin certificado');
  assert.equal(gradeLine(piece({ grade: '66', grader: 'other' }), 'en'), '66 · Other grading company');
});

test('only Available pieces are listed, and related pieces share the type', () => {
  const all = [piece(), piece({ id: 'pc-002', slug: 'b', titleEs: 'Cuarto' }), piece({ id: 'pc-003', slug: 'c', status: 'Reserved' }), piece({ id: 'pc-004', slug: 'd', category: 'medal' })];
  assert.deepEqual(all.filter(isListed).map((p) => p.id), ['pc-001', 'pc-002', 'pc-004']);
  assert.deepEqual(relatedCollectibles(all, all[0]).map((p) => p.id), ['pc-002']);
  assert.deepEqual(sortPieces([all[3], all[1], all[0]]).map((p) => p.id), ['pc-001', 'pc-002', 'pc-004']);
});

test('filters are type, price, metal and grading company; only values that exist are offered', () => {
  const all = [piece(), piece({ id: 'pc-002', category: 'banknote', material: 'Papel', grader: 'PMG', priceUsd: 40 }), piece({ id: 'pc-003', material: 'Oro', grader: 'none', priceUsd: 2000 })];
  assert.deepEqual(filterOptions(all), { categories: ['coin', 'banknote'], materials: ['gold', 'silver', 'other'], graders: ['PCGS', 'PMG', 'none'] });
  const ids = (f) => applyFilters(all, { ...NO_FILTERS, ...f }).map((p) => p.id);
  assert.deepEqual(ids({}), ['pc-001', 'pc-002', 'pc-003']);
  assert.deepEqual(ids({ category: 'banknote' }), ['pc-002']);
  assert.deepEqual(ids({ price: '1500-4999' }), ['pc-003']);
  assert.deepEqual(ids({ material: 'silver' }), ['pc-001']);
  assert.deepEqual(ids({ grader: 'none' }), ['pc-003']);
  assert.deepEqual(ids({ grader: 'PCGS', material: 'gold' }), []);
});
