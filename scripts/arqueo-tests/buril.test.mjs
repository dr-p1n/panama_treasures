import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluateBuril, assertRubric, FACTOR_KEYS } from '../../src/lib/arqueo/buril.ts';
import { containsMoney, RubricError, InputError } from '../../src/lib/arqueo/shared.ts';
import { burilRubric, evenBurilRubric, scores } from './fixtures.mjs';

const run = (s, extra = {}, rubric = burilRubric()) =>
  evaluateBuril({ category: rubric.category, scores: s, signals: [], ...extra }, rubric);

test('all-ones input uses the all_low text, no strong or weak text, lowest tier', () => {
  const r = run(scores(1, 1, 1, 1));
  assert.equal(r.score, 0);
  assert.equal(r.tier.name, 'Valor de metal');
  assert.equal(r.softened, false);
  assert.ok(r.reading.startsWith('ALLLOW.'));
  assert.ok(!r.reading.includes('STRONG') && !r.reading.includes('WEAK'));
  assert.deepEqual(r.drivers, { strongest: null, weakest: null, lines: [] });
  assert.deepEqual(r.bring, ['La pieza, sin limpiar ni pulir']);
});

test('all-fives is score 1 and lands in the top tier', () => {
  const r = run(scores(5, 5, 5, 5));
  assert.equal(r.score, 1);
  assert.equal(r.tier.name, 'Pieza de colección');
  assert.equal(r.meter.active, 4);
  assert.equal(r.meter.steps, 4);
});

test('tier boundaries are [min, max): the threshold itself belongs to the upper tier', () => {
  const rubric = evenBurilRubric(0); // no margin, so the raw tier is the shown tier
  // sums 7, 8, 11, 12, 15, 16 -> scores just below and exactly on 0.25, 0.5, 0.75
  const cases = [
    [scores(2, 2, 2, 1), 'Valor de metal'], // sum 7
    [scores(2, 2, 2, 2), 'Prima moderada'], // sum 8  -> 0.25
    [scores(3, 3, 3, 2), 'Prima moderada'], // sum 11
    [scores(3, 3, 3, 3), 'Prima alta'], // sum 12 -> 0.5
    [scores(4, 4, 4, 3), 'Prima alta'], // sum 15
    [scores(4, 4, 4, 4), 'Pieza de colección'], // sum 16 -> 0.75
  ];
  for (const [s, expected] of cases) {
    assert.equal(run(s, {}, rubric).tier.name, expected, JSON.stringify(s));
  }
});

test('B3: a score within the margin above a threshold shows the lower tier and says it can rise', () => {
  const rubric = burilRubric(); // margin 0.03, default thresholds
  // 5,4,4,2 -> 0.35*5 + 0.25*4 + 0.15*2 + 0.25*4 = 4.05 -> 0.7625, 0.0125 above 0.75
  const r = run(scores(5, 4, 2, 4), {}, rubric);
  assert.equal(r.rawTier.name, 'Pieza de colección');
  assert.equal(r.tier.name, 'Prima alta');
  assert.equal(r.softened, true);
  assert.equal(r.meter.active, 3);
  assert.ok(r.reading.includes('Puede subir con la pieza en mano.'));
  // The sentence sits before the closing line, which stays last.
  assert.ok(r.reading.endsWith(rubric.texts.closing));
});

test('B3: a score clearly above the threshold is not softened', () => {
  // 5,4,4,3 -> 4.2 -> 0.8, 0.05 above 0.75
  const r = run(scores(5, 4, 3, 4));
  assert.equal(r.tier.name, 'Pieza de colección');
  assert.equal(r.softened, false);
  assert.ok(!r.reading.includes('Puede subir'));
});

test('B3: a score exactly on a threshold is softened when the margin is positive', () => {
  const r = run(scores(4, 4, 4, 4)); // default weights: exactly 0.75
  assert.equal(r.score, 0.75);
  assert.equal(r.tier.name, 'Prima alta');
  assert.equal(r.softened, true);
});

test('B3: the lowest tier is never softened', () => {
  // A score of 0 sits 0 above the bottom tier min, but there is nothing below it.
  const r = run(scores(1, 1, 1, 1));
  assert.equal(r.softened, false);
  assert.equal(r.tier.sort, 1);
});

test('B3 holds across all 625 inputs: tier and softening match an independent calculation', () => {
  const rubric = burilRubric();
  const w = { oficio: 0.35, exclusividad: 0.25, demanda: 0.15, historia: 0.25 };
  const mins = [0, 0.15, 0.45, 0.75];
  for (let a = 1; a <= 5; a++)
    for (let b = 1; b <= 5; b++)
      for (let c = 1; c <= 5; c++)
        for (let d = 1; d <= 5; d++) {
          const s = scores(a, b, c, d);
          const raw = (w.oficio * a + w.exclusividad * b + w.demanda * c + w.historia * d - 1) / 4;
          const score = Math.round(raw * 1e6) / 1e6;
          let idx = mins.filter((m) => score >= m).length - 1;
          const soft = idx > 0 && Math.round((score - mins[idx]) * 1e6) / 1e6 < 0.03;
          if (soft) idx -= 1;
          const r = run(s, {}, rubric);
          assert.equal(r.tier.sort, idx + 1, JSON.stringify(s));
          assert.equal(r.softened, soft, JSON.stringify(s));
          assert.ok(!containsMoney(r.reading));
        }
});

test('strongest factor wins; ties go to the earlier factor in rubric order', () => {
  // oficio and historia both 4: oficio comes first.
  const r = run(scores(4, 3, 3, 4));
  assert.equal(r.drivers.strongest, 'oficio');
  assert.ok(r.reading.startsWith('STRONG-oficio.'));
  // exclusividad and demanda both 5: exclusividad comes first.
  assert.equal(run(scores(3, 5, 5, 3)).drivers.strongest, 'exclusividad');
});

test('weak text is appended only when the lowest factor is <= 2 and a different factor', () => {
  const low = run(scores(5, 4, 4, 2));
  assert.equal(low.drivers.weakest, 'historia');
  assert.ok(low.reading.includes('WEAK-historia.'));

  const notLowEnough = run(scores(5, 4, 4, 3));
  assert.equal(notLowEnough.drivers.weakest, null);
  assert.ok(!notLowEnough.reading.includes('WEAK'));

  // All the same score: there is no weak factor to point at, even at 2.
  const flat = run(scores(2, 2, 2, 2));
  assert.equal(flat.drivers.weakest, null);
  assert.ok(!flat.reading.includes('WEAK'));
});

test('lowest-score ties pick the earlier factor that is not the strongest', () => {
  const r = run(scores(5, 2, 2, 4));
  assert.equal(r.drivers.weakest, 'exclusividad');
});

test('drivers explain the reading in plain words (T1)', () => {
  const r = run(scores(5, 4, 4, 2));
  assert.deepEqual(r.drivers.lines, ['Su fuerza es oficio.', 'Lo que menos pesa es historia.']);
});

test('signals append their reading text in rubric order, after the factor texts', () => {
  const r = run(scores(3, 3, 3, 3), { signals: ['epoca', 'firma'] });
  const i = r.reading.indexOf('SIGNAL-firma.');
  const j = r.reading.indexOf('SIGNAL-epoca.');
  assert.ok(i > 0 && j > i, r.reading);
  assert.ok(r.reading.indexOf('STRONG') < i);
});

test('bring-list: base first, factors scoring >= 3, then signals, with repeats removed', () => {
  // epoca signal brings the same text as the oficio factor.
  const r = run(scores(5, 2, 3, 2), { signals: ['epoca', 'firma'] });
  assert.deepEqual(r.bring, [
    'La pieza, sin limpiar ni pulir',
    'BRING-oficio',
    'BRING-demanda',
    'BRING-firma',
  ]);
});

test('reading always ends with the closing line, and the result carries the limits and reviewer', () => {
  const r = run(scores(2, 3, 4, 5));
  assert.ok(r.reading.endsWith('La lectura final se confirma con la pieza en mano.'));
  assert.equal(r.reviewer.name, 'Daniel');
  assert.equal(r.reviewer.line, 'Daniel confirma la lectura con la pieza en mano.');
  assert.ok(r.limits.length > 0);
});

test('reviewer routing follows the rubric category: joyeria -> Daniel, reloj -> Dario', () => {
  assert.equal(run(scores(3, 3, 3, 3)).reviewer.name, 'Daniel');
  const watch = burilRubric({ category: 'reloj', reviewerKey: 'dario' });
  const r = evaluateBuril({ category: 'reloj', scores: scores(3, 3, 3, 3), signals: [] }, watch);
  assert.equal(r.reviewer.name, 'Dario');
  assert.equal(r.reviewer.line, 'Dario confirma la lectura con la pieza en mano.');
});

test('determinism: the same input and rubric twice give identical output', () => {
  const input = { category: 'joyeria', scores: scores(4, 2, 5, 3), signals: ['firma'] };
  const rubric = burilRubric();
  assert.deepEqual(evaluateBuril(input, rubric), evaluateBuril(input, rubric));
  assert.equal(JSON.stringify(evaluateBuril(input, rubric)), JSON.stringify(evaluateBuril(input, rubric)));
});

test('a different rubric version with a different weight changes the result', () => {
  const heavyHistory = burilRubric({ version: 2 });
  heavyHistory.factors = heavyHistory.factors.map((f) =>
    f.key === 'historia' ? { ...f, weight: 0.4 } : f.key === 'oficio' ? { ...f, weight: 0.2 } : f
  );
  const s = scores(2, 2, 2, 5);
  const before = run(s);
  const after = run(s, {}, heavyHistory);
  assert.ok(after.score > before.score);
  assert.equal(after.rubricVersion, 2);
  assert.equal(before.rubricVersion, 1);
});

test('rejects bad input: unknown category, out-of-range or fractional scores, unknown signal', () => {
  const rubric = burilRubric();
  const bad = [
    { category: 'gema', scores: scores(3, 3, 3, 3), signals: [] },
    { category: 'joyeria', scores: scores(0, 3, 3, 3), signals: [] },
    { category: 'joyeria', scores: scores(6, 3, 3, 3), signals: [] },
    { category: 'joyeria', scores: scores(2.5, 3, 3, 3), signals: [] },
    { category: 'joyeria', scores: { ...scores(3, 3, 3, 3), historia: '3' }, signals: [] },
    { category: 'joyeria', scores: { oficio: 3 }, signals: [] },
    { category: 'joyeria', scores: scores(3, 3, 3, 3), signals: ['no-existe'] },
  ];
  for (const input of bad) {
    assert.throws(() => evaluateBuril(input, rubric), InputError, JSON.stringify(input));
  }
});

test('rejects a rubric whose weights do not sum to 1, or whose thresholds do not increase', () => {
  const heavy = burilRubric();
  heavy.factors[0].weight = 0.5;
  assert.throws(() => assertRubric(heavy), RubricError);

  const flat = burilRubric();
  flat.tiers[2].minScore = 0.15;
  assert.throws(() => assertRubric(flat), RubricError);

  const gap = burilRubric();
  gap.tiers[1].maxScore = 0.4;
  assert.throws(() => assertRubric(gap), RubricError);

  const noText = burilRubric();
  delete noText.texts.closing;
  assert.throws(() => assertRubric(noText), RubricError);
});

test('FACTOR_KEYS stays in the form order', () => {
  assert.deepEqual([...FACTOR_KEYS], ['oficio', 'exclusividad', 'demanda', 'historia']);
});
