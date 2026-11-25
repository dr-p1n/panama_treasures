// Minimal rubrics for the engine tests. These are fixtures, not the product copy:
// the sentences are short and distinct so assertions can tell them apart.

export const REVIEWERS = { daniel: 'Daniel', dario: 'Dario' };

export const BURIL_TEXTS = {
  closing: 'La lectura final se confirma con la pieza en mano.',
  can_rise: 'Puede subir con la pieza en mano.',
  bring_base: 'La pieza, sin limpiar ni pulir',
  reviewer_line: '{name} confirma la lectura con la pieza en mano.',
  driver_strong: 'Su fuerza es {factor}.',
  driver_weak: 'Lo que menos pesa es {factor}.',
  limits: 'Esta lectura es preliminar: no vemos la pieza.',
};

export function burilRubric(overrides = {}) {
  const factor = (key, name, weight, sort) => ({
    key,
    name,
    weight,
    sort,
    strongText: `STRONG-${key}.`,
    weakText: `WEAK-${key}.`,
    bringText: `BRING-${key}`,
  });
  const tier = (id, sort, name, minScore, maxScore) => ({
    id,
    sort,
    name,
    description: `desc ${name}`,
    minScore,
    maxScore,
  });
  return {
    version: 1,
    category: 'joyeria',
    tierMargin: 0.03,
    factors: [
      factor('oficio', 'Oficio', 0.35, 1),
      factor('exclusividad', 'Exclusividad', 0.25, 2),
      factor('demanda', 'Demanda del momento', 0.15, 3),
      factor('historia', 'Historia', 0.25, 4),
    ],
    tiers: [
      tier(1, 1, 'Valor de metal', 0, 0.15),
      tier(2, 2, 'Prima moderada', 0.15, 0.45),
      tier(3, 3, 'Prima alta', 0.45, 0.75),
      tier(4, 4, 'Pieza de colección', 0.75, 1),
    ],
    signals: [
      { key: 'firma', label: 'Firma', readingText: 'SIGNAL-firma.', bringText: 'BRING-firma' },
      { key: 'epoca', label: 'Época', readingText: 'SIGNAL-epoca.', bringText: 'BRING-oficio' },
    ],
    allLowText: 'ALLLOW.',
    reviewerKey: 'daniel',
    reviewers: REVIEWERS,
    texts: { ...BURIL_TEXTS },
    ...overrides,
  };
}

/** Equal weights and round thresholds, so a score can land exactly on a boundary. */
export function evenBurilRubric(margin = 0) {
  const r = burilRubric({ tierMargin: margin });
  r.factors = r.factors.map((f) => ({ ...f, weight: 0.25 }));
  // score = (sum / 4 - 1) / 4 = (sum - 4) / 16, so sums 8, 12, 16 give 0.25, 0.5, 0.75.
  r.tiers = [
    { ...r.tiers[0], minScore: 0, maxScore: 0.25 },
    { ...r.tiers[1], minScore: 0.25, maxScore: 0.5 },
    { ...r.tiers[2], minScore: 0.5, maxScore: 0.75 },
    { ...r.tiers[3], minScore: 0.75, maxScore: 1 },
  ];
  return r;
}

export function scores(oficio, exclusividad, demanda, historia) {
  return { oficio, exclusividad, demanda, historia };
}

export const Q_TEXTS = {
  closing: 'La lectura final se confirma con la pieza en mano.',
  bring_base: 'La pieza, sin limpiar ni pulir',
  reviewer_line: '{name} confirma la lectura con la pieza en mano.',
  limits: 'Esta lectura es preliminar: no vemos la pieza.',
  certainty_documentada: 'Documentada',
  certainty_probable: 'Probable',
  certainty_por_identificar: 'Por identificar',
  pure_metal_bullet: 'Hay unos {grams} g de {metal} puro.',
};

export function quilateRubric(overrides = {}) {
  const materials = [
    ['oro', 'Oro', 'metal'],
    ['plata', 'Plata', 'metal'],
    ['platino', 'Platino', 'metal'],
    ['diamante', 'Diamante', 'gem'],
    ['esmeralda', 'Esmeralda', 'gem'],
    ['rubi', 'Rubí', 'gem'],
    ['zafiro', 'Zafiro', 'gem'],
    ['otra_gema', 'Otra gema', 'gem'],
    ['no_se', 'No sé', 'gem'],
  ].map(([key, name, kind]) => ({ key, name, kind, reviewerKey: 'daniel' }));

  let id = 0;
  const rule = (materialKey, condition, certainty, readingText, extra = {}) => ({
    id: ++id,
    materialKey,
    condition,
    certainty,
    readingText,
    valueBullets: [`bullet ${materialKey} 1`, `bullet ${materialKey} 2`, `bullet ${materialKey} 3`, `bullet ${materialKey} 4`],
    checks: ['Lupa 10x', 'Lupa 10x'],
    bring: ['Recibos', 'La pieza, sin limpiar ni pulir'],
    sort: id,
    ...extra,
  });

  return {
    version: 1,
    showPureMetal: true,
    materials,
    reviewers: REVIEWERS,
    texts: { ...Q_TEXTS },
    rules: [
      // Deliberately over-optimistic: claims "documentada" for any numeric hallmark rule.
      rule('oro', { hallmark: ['legible'] }, 'documentada', 'Oro de {fineness}, según su sello.'),
      rule('oro', { fineness: ['sin_sello', 'no_se'] }, 'por_identificar', 'Oro sin sello.'),
      rule('plata', { hallmark: ['legible'] }, 'documentada', 'Plata {fineness}.'),
      rule('platino', { hallmark: ['legible'] }, 'documentada', 'Platino {fineness}.'),
      // Over-optimistic on purpose: says documentada even without a certificate.
      rule('diamante', { certificate: ['ninguno'] }, 'documentada', 'Diamante sin papeles.'),
      rule('diamante', { certificate: ['laboratorio'] }, 'documentada', 'Diamante con certificado.', {
        limitText: 'Natural o de laboratorio puede requerir laboratorio.',
      }),
      rule('esmeralda', {}, 'probable', 'Esmeralda probable.'),
      rule('no_se', {}, 'documentada', 'Material por identificar.'),
      rule('*', {}, 'por_identificar', 'Sin regla propia.'),
    ],
    ...overrides,
  };
}
