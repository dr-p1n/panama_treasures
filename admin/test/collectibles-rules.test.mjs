// Collectibles rules (pure): fixed lists, required fields, the certificate rule, who may change what, slugs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseNewCollectible, parsePatch, slugFor, yearNum, diff, fieldsFor, GRADES, FINENESSES, CATEGORIES, finenessLabel, toCollectible } from '../src/lib/collectibles.js';

const COIN = { category: 'coin', titleEs: 'Balboa 1931', priceUsd: 800, issuerCountry: 'pa', year: '1931', material: 'Plata', weightG: '20,0' };

test('categories are coin, banknote and medal; the grade list has the usual Sheldon steps', () => {
  assert.deepEqual(CATEGORIES, ['coin', 'banknote', 'medal']);
  for (const g of ['AU 58', 'MS 63', 'MS 70', 'PF 65', 'VF 20']) assert.ok(GRADES.includes(g), g);
  assert.equal(finenessLabel(900), '.900');
  assert.equal(finenessLabel(999), '.999');
});

test('a coin with only the required fields is valid; defaults and normalising', () => {
  const { d, err } = parseNewCollectible(COIN, 'owner');
  assert.equal(err, undefined);
  assert.deepEqual([d.issuerCountry, d.weightG, d.grader, d.grade, d.certNumber, d.status, d.slug], ['PA', 20, 'none', '', '', 'Available', 'coin-balboa-1931-1931']);
  assert.deepEqual([d.fineness, d.diameterMm, d.internalCode, d.titleEn], [null, 0, null, '']);
});

test('each required field is reported when missing', () => {
  const { err } = parseNewCollectible({}, 'owner');
  assert.deepEqual(Object.keys(err.fields).sort(), ['category', 'issuerCountry', 'material', 'priceUsd', 'titleEs', 'weightG', 'year']);
  assert.equal(parseNewCollectible({ ...COIN, weightG: 0 }, 'owner').err.fields.weightG, 'invalid');
  assert.equal(parseNewCollectible({ ...COIN, issuerCountry: 'Panamá' }, 'owner').err.fields.issuerCountry, 'invalid');
});

test('grade and fineness are fixed lists', () => {
  assert.equal(parseNewCollectible({ ...COIN, grader: 'NGC', grade: 'ms-63', certNumber: '55' }, 'owner').d.grade, 'MS 63');
  assert.equal(parseNewCollectible({ ...COIN, grade: 'MS 71' }, 'owner').err.fields.grade, 'invalid');
  assert.equal(parseNewCollectible({ ...COIN, grade: 'casi nueva' }, 'owner').err.fields.grade, 'invalid');
  assert.equal(parseNewCollectible({ ...COIN, fineness: 900 }, 'owner').d.fineness, 900);
  assert.equal(parseNewCollectible({ ...COIN, fineness: '' }, 'owner').d.fineness, null);
  assert.equal(parseNewCollectible({ ...COIN, fineness: 901 }, 'owner').err.fields.fineness, 'invalid');
  assert.ok(FINENESSES.includes(925));
});

test('the certificate number only applies when a grader certified the piece', () => {
  assert.equal(parseNewCollectible({ ...COIN, certNumber: '123' }, 'owner').err.fields.certNumber, 'not_applicable');
  assert.equal(parseNewCollectible({ ...COIN, grader: 'PCGS', certNumber: '123' }, 'owner').d.certNumber, '123');
  // a patch: the grader already on the piece decides
  const cur = { grader: 'none', certNumber: '' };
  assert.equal(parsePatch({ certNumber: '9' }, 'owner', cur).err.fields.certNumber, 'not_applicable');
  assert.equal(parsePatch({ certNumber: '9' }, 'owner', { grader: 'NGC', certNumber: '' }).d.certNumber, '9');
  assert.equal(parsePatch({ grader: 'NGC', certNumber: '9' }, 'owner', cur).d.grader, 'NGC');
  // turning the grader off clears the number
  assert.deepEqual(parsePatch({ grader: 'none' }, 'owner', { grader: 'NGC', certNumber: '9' }).d, { grader: 'none', certNumber: '' });
});

test('roles: sales changes only status and price; editor and owner change the rest; unknown fields are refused', () => {
  assert.deepEqual(fieldsFor('sales'), ['status', 'priceUsd']);
  assert.equal(parsePatch({ priceUsd: '900' }, 'sales').d.priceUsd, 900);
  assert.equal(parsePatch({ titleEs: 'x' }, 'sales').err.status, 403);
  assert.equal(parsePatch({ priceUsd: 1 }, 'viewer').err.status, 403);
  assert.equal(parsePatch({ color: 'rojo' }, 'owner').err.fields.color, 'unknown');
  assert.equal(parsePatch({}, 'owner').err.fields.body, 'empty');
  assert.equal(parseNewCollectible(COIN, 'sales').err.status, 403);
});

test('optional measures, codes and descriptive fields', () => {
  const { d } = parseNewCollectible({ ...COIN, diameterMm: '38,1', internalCode: ' M-0001 ', mintMark: 'S', catalogRef: 'KM 14', denomination: '1 balboa' }, 'editor');
  assert.deepEqual([d.diameterMm, d.internalCode, d.mintMark, d.catalogRef, d.denomination], [38.1, 'M-0001', 'S', 'KM 14', '1 balboa']);
  assert.equal(parseNewCollectible({ ...COIN, diameterMm: -2 }, 'owner').err.fields.diameterMm, 'invalid');
  assert.equal(parsePatch({ internalCode: '' }, 'owner').d.internalCode, null);
});

test('year numbers and slugs: units of the same coin and grade share a base slug (the route adds -2, -3)', () => {
  assert.equal(yearNum('1931'), 1931);
  assert.equal(yearNum('circa 1950'), 1950);
  assert.equal(yearNum('1998 a 2001'), 1998);
  assert.equal(yearNum('sin año'), null);
  assert.equal(slugFor({ category: 'coin', titleEs: 'Balboa 1931', year: '1931', grade: 'MS 63' }), 'coin-balboa-1931-1931-ms-63');
  assert.equal(slugFor({ category: 'medal', titleEs: 'Medalla Canal', year: '', grade: '' }), 'medal-medalla-canal');
});

test('diff drops no-ops and names the D1 column; toCollectible maps a row', () => {
  const item = { priceUsd: 800, grade: 'MS 63', year: '1931' };
  assert.deepEqual(diff(item, { priceUsd: 800, grade: 'MS 64' }), [{ field: 'grade', column: 'grade', old: 'MS 63', new: 'MS 64' }]);
  assert.deepEqual(diff(item, { year: '1932' }), [{ field: 'year', column: 'year_text', old: '1931', new: '1932' }]);
  const c = toCollectible({ id: 'pc-001', slug: 's', kind: 'jewelry', status: 'Available', price_usd: 5, sort_order: 1, updated_at: 1, category: 'coin', title_es: 'B', weight_g: 20, issuer_country: 'PA', year_text: '1931', year_num: 1931, grader: 'NGC', cert_number: '7' });
  assert.deepEqual([c.grader, c.certNumber, c.yearNum, c.internalCode, c.photo], ['NGC', '7', 1931, null, null]);
});

test('grade endings, banknote grades, PMG and .400', () => {
  const grade = (g, extra = {}) => parseNewCollectible({ ...COIN, grader: 'NGC', grade: g, ...extra }, 'owner');
  for (const [typed, stored] of [['MS 65 RD', 'MS 65 RD'], ['ms65rb', 'MS 65 RB'], ['PF-68 ultra cameo', 'PF 68 ULTRA CAMEO'], ['MS 65 PL', 'MS 65 PL'], ['au 55 bn', 'AU 55 BN'], ['66', '66'], ['65.0', '65']]) {
    assert.equal(grade(typed).d.grade, stored, typed);
  }
  for (const wrong of ['VF 20 CAMEO', 'MS 63 ULTRA CAMEO', 'PF 65 PL', '66 RD', '99', 'MS 65 XYZ']) assert.equal(grade(wrong).err.fields.grade, 'invalid', wrong);
  assert.equal(grade('66', { category: 'banknote', grader: 'PMG', certNumber: '7' }).d.grader, 'PMG');
  assert.equal(parseNewCollectible({ ...COIN, fineness: 400 }, 'owner').d.fineness, 400);
});
