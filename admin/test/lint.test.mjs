import test from 'node:test';
import assert from 'node:assert/strict';
import { lintPair, lintRecord } from '../public/admin/lint.js';

const codes = (w) => w.map((x) => x.code);

test('clean bilingual copy has no warnings', () => {
  assert.deepEqual(lintPair('Lunes a viernes de 10:00 a 17:00.', 'Monday to Friday, 10:00 to 17:00.'), []);
});

test('a missing half names the language that is missing', () => {
  const w = lintPair('Hola', '');
  assert.deepEqual([w[0].code, w[0].field], ['missing_half', 'en']);
  assert.match(w[0].message, /inglés/);
  assert.deepEqual(lintPair('', 'Hello').map((x) => x.field), ['es']);
  assert.deepEqual(lintPair('  ', ''), []); // both empty is a blank field, not a mismatch
  assert.deepEqual(lintPair('Hola', undefined, { bilingual: false }), []);
});

test('guarantee and certification wording is flagged in both languages, and only the offending side', () => {
  for (const [es, en] of [
    ['Garantizamos la calidad de cada artículo.', 'Every item is of high quality.'],
    ['Cada pieza es excelente.', 'We guarantee the quality of each item.'],
    ['Garantía de satisfacción', 'Satisfaction guarantee'],
    ['Relojes certificados.', 'Certified pre-owned.'],
    ['Con certificación de laboratorio.', 'Lab certification included.'],
    ['Con garantía de un año.', 'One-year warranty.'],
  ]) {
    assert.ok(codes(lintPair(es, en)).includes('guarantee_claim'), `${es} / ${en}`);
  }
  const one = lintPair('Garantizamos la calidad.', 'Quality is checked.');
  assert.deepEqual(one.map((x) => [x.code, x.field]), [['guarantee_claim', 'es']]);
});

test('review markup is flagged; ordinary words like "review" are not', () => {
  assert.ok(codes(lintPair('{"aggregateRating":{"ratingValue":5}}', 'x')).includes('review_markup'));
  assert.ok(codes(lintPair('x', '{"@type": "Review"}')).includes('review_markup'));
  assert.deepEqual(codes(lintPair('Revisamos cada pieza.', 'We review every piece.')), []);
});

test('hype is flagged; ordinary uses of "best"/"mejor" are not', () => {
  assert.ok(codes(lintPair('Los mejores precios de Panamá.', 'The best prices in Panama.')).includes('hype'));
  assert.ok(codes(lintPair('Número uno en Panamá', 'Number one in Panama')).includes('hype'));
  assert.ok(codes(lintPair('Relojes de clase mundial', 'World-class watches')).includes('hype'));
  assert.deepEqual(codes(lintPair('Es mejor verla en persona.', 'It is better to see it in person.')), []);
  assert.deepEqual(codes(lintPair('La mejor razón para comprar un reloj sigue siendo disfrutarlo.', 'The best reason to buy a watch is still to enjoy it.')), []);
});

test('a disclaimer is not a claim: "never guaranteed" passes, "we guarantee" does not', () => {
  assert.deepEqual(codes(lintPair('Ninguna apreciación está garantizada.', 'No appreciation is ever guaranteed.')), []);
  assert.deepEqual(codes(lintPair('No ofrecemos garantía de reventa.', 'We never promise a warranty on resale.')), []);
  assert.ok(codes(lintPair('Garantizamos la reventa.', 'x')).includes('guarantee_claim'));
  assert.ok(codes(lintPair('Ninguna apreciación está garantizada. Garantizamos la calidad.', 'x')).includes('guarantee_claim')); // a later real claim still counts
  // The negation must be close to the word; one three sentences earlier does not excuse it.
  assert.ok(codes(lintPair('No es caro. ' + 'x'.repeat(60) + ' Garantizamos la calidad.', 'x')).includes('guarantee_claim'));
});

test('[[CONFIRM: ...]] is reported as pending, not as an error', () => {
  const w = lintPair('[[CONFIRM: horario]]', 'Open daily.');
  assert.ok(codes(w).includes('confirm_pending'));
  assert.match(w.find((x) => x.code === 'confirm_pending').message, /No se publica/);
});

test('lintRecord pairs xxxEs/xxxEn fields, handles paragraph arrays, and names the field', () => {
  const w = lintRecord({
    id: 'satisfaction',
    titleEs: 'Garantía de satisfacción', titleEn: 'Satisfaction guarantee',
    descEs: 'Texto.', descEn: '',
    bodyEs: ['a', 'b', 'c'], bodyEn: ['a', 'b'],
  });
  const by = (c, f) => w.some((x) => x.code === c && x.field === f);
  assert.ok(by('guarantee_claim', 'title'));
  assert.ok(by('missing_half', 'desc'));
  assert.ok(by('paragraph_mismatch', 'body'));
  assert.ok(!w.some((x) => x.field === 'id'));
  assert.deepEqual(lintRecord(undefined), []);
  assert.deepEqual(lintRecord({ slug: 'x', tag: 'Guides' }), []);
});
