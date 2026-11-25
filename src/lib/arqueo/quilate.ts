// Quilate: reads what a piece is made of (metal or stone), how certain that is, and
// what Daniel will check in person. Pure function, no network, no randomness.
//
// Rules live in the rubric (D1): the first rule whose condition matches the input
// wins. This file decides only two things itself, both safety rails:
//   1. A reading is never "documentada" without a certificate or a legible hallmark.
//   2. A reading is never more certain than "por_identificar" when the material is unknown.
import { InputError, RubricError, dedupe, fill } from './shared.ts';

export const Q_MATERIALS = [
  'oro',
  'plata',
  'platino',
  'diamante',
  'esmeralda',
  'rubi',
  'zafiro',
  'otra_gema',
  'no_se',
] as const;
export type QMaterialKey = (typeof Q_MATERIALS)[number];

export type Certainty = 'documentada' | 'probable' | 'por_identificar';
const CERTAINTY_RANK: Record<Certainty, number> = { por_identificar: 0, probable: 1, documentada: 2 };

/** Hallmarks the form offers, and the metal each one can belong to. */
export const HALLMARKS: Record<string, { material: QMaterialKey; purity: number }> = {
  '417': { material: 'oro', purity: 0.417 },
  '585': { material: 'oro', purity: 0.585 },
  '750': { material: 'oro', purity: 0.75 },
  '916': { material: 'oro', purity: 0.916 },
  '999': { material: 'oro', purity: 0.999 },
  '925': { material: 'plata', purity: 0.925 },
  '950': { material: 'platino', purity: 0.95 },
};

/** Gold fineness in thousandths -> karats, for the reading sentence. */
const KARATS: Record<string, string> = { '417': '10', '585': '14', '750': '18', '916': '22', '999': '24' };

/** Input fields that can add a "what defines its value" sentence, in display order. */
const BULLET_FIELDS = ['certificate', 'treatment', 'origin', 'size_band', 'condition', 'weight', 'mounting'] as const;

const METALS: QMaterialKey[] = ['oro', 'plata', 'platino'];
const GEMS: QMaterialKey[] = ['diamante', 'esmeralda', 'rubi', 'zafiro', 'otra_gema'];

export interface QMaterial {
  key: QMaterialKey;
  name: string;
  kind: 'metal' | 'gem';
  reviewerKey: string;
}

export interface QRule {
  id: number;
  /** A material key, or '*' for the catch-all. */
  materialKey: string;
  /** field -> allowed values. Every listed field must match; omitted fields match anything. */
  condition: Record<string, string[]>;
  certainty: Certainty;
  /** May use {metal}, {fineness}. */
  readingText: string;
  valueBullets: string[];
  checks: string[];
  bring: string[];
  /** Extra sentence about what this tool cannot settle (T3), e.g. lab-grown diamonds. */
  limitText?: string;
  sort: number;
}

export interface QuilateRubric {
  version: number;
  showPureMetal: boolean;
  materials: QMaterial[];
  rules: QRule[];
  reviewers: Record<string, string>;
  /**
   * Required keys: closing, bring_base, reviewer_line ({name}), limits,
   * certainty_documentada, certainty_probable, certainty_por_identificar,
   * pure_metal_bullet ({grams}, {metal}).
   */
  texts: Record<string, string>;
}

export interface QuilateInput {
  material: QMaterialKey;
  /** '417'...'950', 'sin_sello' or 'no_se'. Metals only. */
  fineness?: string;
  grams?: number | null;
  condition?: 'entera' | 'danada' | 'fragmentos';
  sizeBand?: 'menos_05' | '05_1' | '1_2' | 'mas_2' | 'no_se';
  certificate?: 'ninguno' | 'laboratorio';
  certificateLab?: string;
  treatment?: 'si' | 'no' | 'no_se';
  origin?: 'si' | 'no';
  originNote?: string;
  mounting?: 'montada' | 'suelta';
}

export interface QuilateResult {
  index: 'quilate';
  rubricVersion: number;
  material: { key: QMaterialKey; name: string; kind: 'metal' | 'gem' };
  certainty: { level: Certainty; label: string; downgraded: boolean };
  reading: string;
  valueBullets: string[];
  /** Grams of pure metal. Null unless SHOW_PURE_METAL, grams and a numeric hallmark are all present. */
  pureMetalGrams: number | null;
  checks: string[];
  bring: string[];
  reviewer: { key: string; name: string; line: string };
  limits: string;
  closing: string;
}

const REQUIRED_TEXTS = [
  'closing',
  'bring_base',
  'reviewer_line',
  'limits',
  'certainty_documentada',
  'certainty_probable',
  'certainty_por_identificar',
  'pure_metal_bullet',
] as const;

export function assertQuilateRubric(r: QuilateRubric): void {
  for (const key of REQUIRED_TEXTS) {
    if (!r.texts[key]) throw new RubricError(`missing text ${key}`);
  }
  for (const m of r.materials) {
    if (!r.reviewers[m.reviewerKey]) throw new RubricError(`unknown reviewer ${m.reviewerKey}`);
  }
  for (const rule of r.rules) {
    if (!(rule.certainty in CERTAINTY_RANK)) throw new RubricError(`rule ${rule.id}: bad certainty`);
  }
}

function oneOf<T extends string>(field: string, value: unknown, allowed: readonly T[]): T {
  if (typeof value !== 'string' || !allowed.includes(value as T)) {
    throw new InputError(field, `${field} no válido`);
  }
  return value as T;
}

/** Free text is kept short and must not look like contact details (Ley 81). */
function parseFreeText(field: string, value: unknown): string | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string') throw new InputError(field, `${field} no válido`);
  const text = value.trim();
  if (text.length > 60) throw new InputError(field, `${field} demasiado largo`);
  if (/@|https?:|www\./i.test(text) || /\d[\d\s().-]{6,}\d/.test(text)) {
    throw new InputError(field, 'no escribas datos de contacto aquí');
  }
  return text;
}

export function parseQuilateInput(raw: unknown): QuilateInput {
  const i = (raw ?? {}) as Record<string, unknown>;
  const material = oneOf('material', i.material, Q_MATERIALS);
  const out: QuilateInput = { material };

  if (METALS.includes(material)) {
    const fineness = oneOf('fineness', i.fineness ?? 'no_se', [
      ...Object.keys(HALLMARKS),
      'sin_sello',
      'no_se',
    ] as const);
    const hallmark = HALLMARKS[fineness];
    if (hallmark && hallmark.material !== material) {
      throw new InputError('fineness', 'ese sello no corresponde a ese metal');
    }
    out.fineness = fineness;
    out.condition = oneOf('condition', i.condition ?? 'entera', ['entera', 'danada', 'fragmentos'] as const);
    if (i.grams !== undefined && i.grams !== null && i.grams !== '') {
      if (typeof i.grams !== 'number' || !Number.isFinite(i.grams) || i.grams <= 0 || i.grams > 100000) {
        throw new InputError('grams', 'el peso debe ser un número mayor que cero');
      }
      out.grams = i.grams;
    } else {
      out.grams = null;
    }
  }

  if (GEMS.includes(material)) {
    out.sizeBand = oneOf('sizeBand', i.sizeBand ?? 'no_se', ['menos_05', '05_1', '1_2', 'mas_2', 'no_se'] as const);
    out.certificate = oneOf('certificate', i.certificate ?? 'ninguno', ['ninguno', 'laboratorio'] as const);
    if (out.certificate === 'laboratorio') out.certificateLab = parseFreeText('certificateLab', i.certificateLab);
    out.treatment = oneOf('treatment', i.treatment ?? 'no_se', ['si', 'no', 'no_se'] as const);
    out.origin = oneOf('origin', i.origin ?? 'no', ['si', 'no'] as const);
    if (out.origin === 'si') out.originNote = parseFreeText('originNote', i.originNote);
    out.mounting = oneOf('mounting', i.mounting ?? 'suelta', ['montada', 'suelta'] as const);
  }
  return out;
}

/** The fields a rule condition can test, derived from the input. */
function facts(input: QuilateInput): Record<string, string> {
  const f: Record<string, string> = { material: input.material };
  if (input.fineness !== undefined) {
    f.fineness = input.fineness;
    f.hallmark = HALLMARKS[input.fineness] ? 'legible' : 'ninguno';
  }
  if (input.condition) f.condition = input.condition;
  if (METALS.includes(input.material)) f.weight = input.grams ? 'dado' : 'no';
  if (input.sizeBand) f.size_band = input.sizeBand;
  if (input.certificate) f.certificate = input.certificate;
  if (input.treatment) f.treatment = input.treatment;
  if (input.origin) f.origin = input.origin;
  if (input.mounting) f.mounting = input.mounting;
  return f;
}

function matches(rule: QRule, f: Record<string, string>): boolean {
  return Object.entries(rule.condition).every(([field, allowed]) => allowed.includes(f[field]));
}

function formatGrams(n: number): string {
  return String(Math.round(n * 100) / 100);
}

export function evaluateQuilate(rawInput: QuilateInput, rubric: QuilateRubric): QuilateResult {
  assertQuilateRubric(rubric);
  const input = parseQuilateInput(rawInput);
  const material = rubric.materials.find((m) => m.key === input.material);
  if (!material) throw new RubricError(`material ${input.material} is not in the rubric`);

  const f = facts(input);
  const rule = rubric.rules
    .filter((r) => r.materialKey === input.material || r.materialKey === '*')
    .sort((a, b) => a.sort - b.sort)
    .find((r) => matches(r, f));
  if (!rule) throw new RubricError(`no rule matches ${input.material}; add a catch-all rule`);

  // Safety rails. Documented means something on paper or stamped on the piece.
  const documented = f.hallmark === 'legible' || f.certificate === 'laboratorio';
  let level: Certainty = rule.certainty;
  if (level === 'documentada' && !documented) level = 'probable';
  if (input.material === 'no_se' && CERTAINTY_RANK[level] > CERTAINTY_RANK.por_identificar) {
    level = 'por_identificar';
  }
  const downgraded = level !== rule.certainty;

  const hallmark = input.fineness ? HALLMARKS[input.fineness] : undefined;
  let pureMetalGrams: number | null = null;
  if (rubric.showPureMetal && hallmark && input.grams) {
    pureMetalGrams = Math.round(input.grams * hallmark.purity * 100) / 100;
  }

  const vars = {
    metal: material.name.toLowerCase(),
    fineness: input.fineness ?? '',
    karat: input.material === 'oro' && input.fineness ? (KARATS[input.fineness] ?? '') : '',
  };

  // What defines the value (T1): the rule's own bullets first, then one sentence per
  // answer the visitor gave, when the rubric has one for it (texts vb_<field>_<value>).
  const given = dedupe([
    ...rule.valueBullets.map((b) => fill(b, vars)),
    ...BULLET_FIELDS.map((field) => (f[field] ? rubric.texts[`vb_${field}_${f[field]}`] : undefined)),
  ]);
  const room = pureMetalGrams !== null ? 3 : 4;
  const bullets = given.slice(0, room);
  if (pureMetalGrams !== null) {
    bullets.push(fill(rubric.texts.pure_metal_bullet, { grams: formatGrams(pureMetalGrams), metal: vars.metal }));
  }

  const reviewerName = rubric.reviewers[material.reviewerKey];

  return {
    index: 'quilate',
    rubricVersion: rubric.version,
    material: { key: material.key, name: material.name, kind: material.kind },
    certainty: { level, label: rubric.texts[`certainty_${level}`], downgraded },
    reading: `${fill(rule.readingText, vars)} ${rubric.texts.closing}`,
    valueBullets: bullets,
    pureMetalGrams,
    checks: dedupe(rule.checks),
    bring: dedupe([rubric.texts.bring_base, ...rule.bring]),
    reviewer: {
      key: material.reviewerKey,
      name: reviewerName,
      line: fill(rubric.texts.reviewer_line, { name: reviewerName }),
    },
    limits: dedupe([rubric.texts.limits, rule.limitText]).join(' '),
    closing: rubric.texts.closing,
  };
}
