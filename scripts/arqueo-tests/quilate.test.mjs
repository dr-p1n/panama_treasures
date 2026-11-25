import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluateQuilate, parseQuilateInput, Q_MATERIALS } from '../../src/lib/arqueo/quilate.ts';
import { containsMoney, InputError, RubricError } from '../../src/lib/arqueo/shared.ts';
import { quilateRubric } from './fixtures.mjs';

const run = (input, rubric = quilateRubric()) => evaluateQuilate(input, rubric);

test('a legible hallmark gives a documented reading and names the metal', () => {
  const r = run({ material: 'oro', fineness: '750', grams: 10 });
  assert.equal(r.certainty.level, 'documentada');
  assert.equal(r.certainty.downgraded, false);
  assert.equal(r.reading, 'Oro de 750, según su sello. La lectura final se confirma con la pieza en mano.');
});

test('no hallmark: never documented, even if the rule says so', () => {
  // The fixture's first oro rule claims "documentada" but needs a legible hallmark.
  const r = run({ material: 'oro', fineness: 'sin_sello' });
  assert.notEqual(r.certainty.level, 'documentada');
  assert.equal(r.certainty.level, 'por_identificar');
});

test('an over-optimistic rule is downgraded to probable when there is nothing on paper', () => {
  const r = run({ material: 'diamante', certificate: 'ninguno' });
  assert.equal(r.certainty.level, 'probable');
  assert.equal(r.certainty.downgraded, true);
  assert.equal(r.certainty.label, 'Probable');
});

test('a laboratory certificate allows documented, and adds the honest limit (T3)', () => {
  const r = run({ material: 'diamante', certificate: 'laboratorio', certificateLab: 'GIA' });
  assert.equal(r.certainty.level, 'documentada');
  assert.ok(r.limits.includes('puede requerir laboratorio'));
});

test('an unknown material is capped at por_identificar whatever the rule says', () => {
  const r = run({ material: 'no_se' });
  assert.equal(r.certainty.level, 'por_identificar');
  assert.equal(r.certainty.downgraded, true);
});

test('across every material and hallmark, documentada always has paper or a hallmark behind it', () => {
  const finenesses = ['417', '585', '750', '916', '999', '925', '950', 'sin_sello', 'no_se'];
  for (const material of Q_MATERIALS) {
    for (const fineness of finenesses) {
      for (const certificate of ['ninguno', 'laboratorio']) {
        let r;
        try {
          r = run({ material, fineness, certificate });
        } catch (e) {
          assert.ok(e instanceof InputError, `${material}/${fineness}: ${e.message}`);
          continue;
        }
        if (r.certainty.level === 'documentada') {
          const hallmarked = r.material.kind === 'metal' && !['sin_sello', 'no_se'].includes(fineness);
          const certified = r.material.kind === 'gem' && certificate === 'laboratorio';
          assert.ok(hallmarked || certified, `${material}/${fineness}/${certificate}`);
        }
      }
    }
  }
});

test('a hallmark that does not belong to the metal is rejected', () => {
  assert.throws(() => run({ material: 'oro', fineness: '925' }), InputError);
  assert.throws(() => run({ material: 'plata', fineness: '750' }), InputError);
  assert.throws(() => run({ material: 'platino', fineness: '585' }), InputError);
});

test('pure metal grams: weight times fineness, behind the flag', () => {
  const on = run({ material: 'oro', fineness: '750', grams: 10 });
  assert.equal(on.pureMetalGrams, 7.5);
  assert.equal(on.valueBullets.at(-1), 'Hay unos 7.5 g de oro puro.');
  assert.equal(on.valueBullets.length, 4);

  const off = run({ material: 'oro', fineness: '750', grams: 10 }, quilateRubric({ showPureMetal: false }));
  assert.equal(off.pureMetalGrams, null);
  assert.ok(!off.valueBullets.some((b) => b.includes('puro')));

  assert.equal(run({ material: 'oro', fineness: '750' }).pureMetalGrams, null);
  assert.equal(run({ material: 'oro', fineness: 'sin_sello', grams: 10 }).pureMetalGrams, null);
  assert.equal(run({ material: 'platino', fineness: '950', grams: 20 }).pureMetalGrams, 19);
});

test('the first matching rule wins, in sort order', () => {
  const rubric = quilateRubric();
  const early = rubric.rules.find((r) => r.materialKey === 'esmeralda');
  rubric.rules.push({ ...early, id: 99, sort: 0, readingText: 'Gana por orden.' });
  assert.ok(run({ material: 'esmeralda' }, rubric).reading.startsWith('Gana por orden.'));
});

test('the catch-all rule serves materials with no rule of their own', () => {
  const r = run({ material: 'rubi' });
  assert.ok(r.reading.startsWith('Sin regla propia.'));
  assert.equal(r.certainty.level, 'por_identificar');
});

test('with no matching rule and no catch-all the rubric is reported as broken', () => {
  const rubric = quilateRubric();
  rubric.rules = rubric.rules.filter((r) => r.materialKey !== '*');
  assert.throws(() => run({ material: 'rubi' }, rubric), RubricError);
});

test('checks and bring-list are deduplicated, with the base item first', () => {
  const r = run({ material: 'esmeralda' });
  assert.deepEqual(r.checks, ['Lupa 10x']);
  assert.deepEqual(r.bring, ['La pieza, sin limpiar ni pulir', 'Recibos']);
});

test('value bullets are capped at four', () => {
  assert.equal(run({ material: 'esmeralda' }).valueBullets.length, 4);
});

test('every material is reviewed by Daniel and the line names him', () => {
  for (const material of Q_MATERIALS) {
    const r = run({ material });
    assert.equal(r.reviewer.name, 'Daniel');
    assert.equal(r.reviewer.line, 'Daniel confirma la lectura con la pieza en mano.');
    assert.ok(r.limits.length > 0);
  }
});

test('determinism: the same input and rubric twice give identical output', () => {
  const input = { material: 'oro', fineness: '585', grams: 12.5, condition: 'danada' };
  assert.equal(JSON.stringify(run(input)), JSON.stringify(run(input)));
});

test('input validation: unknown material, bad grams, bad enums', () => {
  const bad = [
    { material: 'cobre' },
    { material: 'oro', fineness: '123' },
    { material: 'oro', fineness: '750', grams: -1 },
    { material: 'oro', fineness: '750', grams: 'diez' },
    { material: 'oro', fineness: '750', grams: Infinity },
    { material: 'oro', fineness: '750', condition: 'rota' },
    { material: 'diamante', sizeBand: 'enorme' },
    { material: 'diamante', treatment: 'quizas' },
    {},
    null,
  ];
  for (const input of bad) {
    assert.throws(() => parseQuilateInput(input), InputError, JSON.stringify(input));
  }
});

test('free text must not carry contact details (Ley 81)', () => {
  const base = { material: 'diamante', certificate: 'laboratorio' };
  for (const lab of ['juan@correo.com', 'llamame 6731 3004', 'https://x.example', 'www.x.com', 'a'.repeat(61)]) {
    assert.throws(() => parseQuilateInput({ ...base, certificateLab: lab }), InputError, lab);
  }
  assert.equal(parseQuilateInput({ ...base, certificateLab: 'GIA' }).certificateLab, 'GIA');
});

test('no output contains a currency symbol or amount', () => {
  for (const material of Q_MATERIALS) {
    const r = run({ material, fineness: material === 'oro' ? '750' : undefined, grams: 8 });
    assert.ok(!containsMoney(JSON.stringify(r)), material);
  }
});

test('karat is available to the reading sentence for gold', () => {
  const rubric = quilateRubric();
  rubric.rules[0].readingText = 'Oro de {karat} quilates.';
  assert.ok(run({ material: 'oro', fineness: '750' }, rubric).reading.startsWith('Oro de 18 quilates.'));
  assert.ok(run({ material: 'oro', fineness: '585' }, rubric).reading.startsWith('Oro de 14 quilates.'));
});

test('answers the visitor gave add one value sentence each, after the rule bullets, capped at four', () => {
  const rubric = quilateRubric();
  rubric.rules.find((r) => r.materialKey === 'esmeralda').valueBullets = ['Regla.'];
  rubric.texts.vb_treatment_si = 'Tiene tratamiento declarado.';
  rubric.texts.vb_certificate_ninguno = 'No hay certificado.';
  rubric.texts.vb_size_band_1_2 = 'Entre uno y dos quilates.';
  rubric.texts.vb_origin_no = 'Origen sin dato.';
  rubric.texts.vb_mounting_suelta = 'Piedra suelta.';
  const r = run({ material: 'esmeralda', treatment: 'si', sizeBand: '1_2', certificate: 'ninguno' }, rubric);
  assert.deepEqual(r.valueBullets, [
    'Regla.',
    'No hay certificado.',
    'Tiene tratamiento declarado.',
    'Origen sin dato.',
  ]);
});
