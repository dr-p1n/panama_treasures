// Pure helpers of the Coleccionables screens: card line, filter, history, error texts.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  collectibleDetail, collectibleEventLine, collectibleFieldErrors, collectibleNo, collectibleRowProblem, collectibleTitle, collectibleApprovalFailure, filterCollectibles, finenessLabel,
} from '../public/admin/collectible-format.js';

const COIN = { id: 'pc-007', slug: 's', status: 'Available', category: 'coin', titleEs: 'Balboa 1931', titleEn: '', issuerCountry: 'PA', denomination: '1 balboa', year: '1931', mintMark: '', catalogRef: 'KM 14', material: 'Plata', fineness: 900, weightG: 20, grader: 'NGC', grade: 'MS 63', certNumber: '1001', internalCode: 'M-7' };

test('number, title and the second line of a card', () => {
  assert.equal(collectibleNo(COIN), 'PC-007');
  assert.equal(collectibleTitle(COIN), 'Balboa 1931 · 1 balboa');
  assert.equal(collectibleDetail(COIN), 'PA · 1931 · Plata .900 · 20 g · NGC MS 63');
  assert.equal(collectibleDetail({ ...COIN, grader: 'none', grade: '', fineness: null }), 'PA · 1931 · Plata · 20 g');
  assert.equal(collectibleDetail({ ...COIN, grader: 'none', grade: 'VF 20' }), 'PA · 1931 · Plata .900 · 20 g · VF 20');
  assert.equal(finenessLabel(999), '.999');
  assert.equal(finenessLabel(null), '');
});

test('search by number, certificate, internal code, grade or country; status and category filters', () => {
  const items = [COIN, { ...COIN, id: 'pc-008', status: 'Sold', category: 'medal', titleEs: 'Medalla Canal', certNumber: '', internalCode: null, grade: '', issuerCountry: 'US' }];
  assert.deepEqual(filterCollectibles(items, { q: '1001' }).map((i) => i.id), ['pc-007']);
  assert.deepEqual(filterCollectibles(items, { q: 'm-7' }).map((i) => i.id), ['pc-007']);
  assert.deepEqual(filterCollectibles(items, { q: 'ms 63 pa' }).map((i) => i.id), ['pc-007']);
  assert.deepEqual(filterCollectibles(items, { status: 'Sold' }).map((i) => i.id), ['pc-008']);
  assert.deepEqual(filterCollectibles(items, { category: 'medal' }).map((i) => i.id), ['pc-008']);
  assert.equal(filterCollectibles(items, {}).length, 2);
});

test('history lines and error texts are in Spanish', () => {
  const at = 1_700_000_000_000;
  assert.match(collectibleEventLine({ field: 'grade', old: 'MS 63', new: 'MS 64', actor: 'a@x.com', at }), /a@x\.com · Grado: MS 63 → MS 64$/);
  assert.match(collectibleEventLine({ field: 'grader', old: 'none', new: 'PCGS', actor: 'a@x.com', at }), /Quién la graduó: Sin certificado → PCGS$/);
  assert.match(collectibleEventLine({ field: 'fineness', old: '900', new: '925', actor: 'a@x.com', at }), /Pureza: \.900 → \.925$/);
  assert.match(collectibleEventLine({ field: 'created', actor: 'a@x.com', at }), /Alta del registro$/);
  assert.equal(collectibleFieldErrors({ certNumber: 'not_applicable', grade: 'invalid' }), 'N.º de certificado: Solo aplica si la moneda tiene certificado (elija quién la graduó) · Grado: Valor no válido');
  assert.match(collectibleRowProblem({ code: 'exists', fields: { certNumber: 'taken' } }), /Ya está en el catálogo: N\.º de certificado: Ya está registrado/);
  assert.match(collectibleRowProblem({ code: 'duplicate_in_file', fields: {} }), /Repetida en el archivo/);
  assert.equal(collectibleApprovalFailure('certificate'), 'ese certificado ya está en otra pieza');
});
