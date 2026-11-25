// Buril: reads the piece itself (craft, exclusivity, demand, history) and places it
// on a four-step ladder. Pure function, no network, no randomness: the same input
// and the same rubric always produce the same result.
//
// Every sentence in the result comes from the rubric (D1). The only strings in this
// file are developer error messages.
import { InputError, RubricError, dedupe, fill, round6 } from './shared.ts';

export type BurilCategory = 'joyeria' | 'reloj';
export const FACTOR_KEYS = ['oficio', 'exclusividad', 'demanda', 'historia'] as const;
export type FactorKey = (typeof FACTOR_KEYS)[number];

export interface BurilFactor {
  key: FactorKey;
  name: string;
  weight: number;
  sort: number;
  strongText: string;
  weakText: string;
  bringText: string;
}

export interface BurilTier {
  id: number;
  sort: number;
  name: string;
  description: string;
  minScore: number;
  maxScore: number;
}

export interface BurilSignal {
  key: string;
  label: string;
  readingText: string;
  bringText: string;
}

/** Everything the engine needs for one category at one rubric version. */
export interface BurilRubric {
  version: number;
  category: BurilCategory;
  /** B3: scores this close above a threshold show the lower tier. */
  tierMargin: number;
  factors: BurilFactor[];
  tiers: BurilTier[];
  signals: BurilSignal[];
  allLowText: string;
  reviewerKey: string;
  /** reviewer key -> display name, for the "confirma la lectura" line. */
  reviewers: Record<string, string>;
  /**
   * Fixed sentences, editable like everything else. Required keys:
   * closing, can_rise, bring_base, reviewer_line ({name}), driver_strong ({factor}),
   * driver_weak ({factor}), limits.
   */
  texts: Record<string, string>;
}

export interface BurilInput {
  category: BurilCategory;
  scores: Record<FactorKey, number>;
  /** Keys of the checked signals. Unknown keys are rejected. */
  signals: string[];
}

export interface BurilResult {
  index: 'buril';
  rubricVersion: number;
  category: BurilCategory;
  /** 0..1, rounded to 6 decimals. */
  score: number;
  tier: { id: number; sort: number; name: string; description: string };
  /** The tier the raw score falls in, before the B3 margin rule. */
  rawTier: { id: number; sort: number; name: string };
  /** True when the B3 margin rule lowered the tier. */
  softened: boolean;
  /** Number of rungs on the ladder and the 1-based active one, for the meter. */
  meter: { steps: number; active: number };
  reading: string;
  /** Which factors drove the reading (T1). weakest is null when the rule did not fire. */
  drivers: { strongest: FactorKey | null; weakest: FactorKey | null; lines: string[] };
  bring: string[];
  reviewer: { key: string; name: string; line: string };
  limits: string;
  closing: string;
}

const REQUIRED_TEXTS = [
  'closing',
  'can_rise',
  'bring_base',
  'reviewer_line',
  'driver_strong',
  'driver_weak',
  'limits',
] as const;

/** Throws RubricError when the rubric cannot produce a sound result. Cheap; run per call. */
export function assertRubric(r: BurilRubric): void {
  if (r.factors.length !== FACTOR_KEYS.length) {
    throw new RubricError(`expected ${FACTOR_KEYS.length} factors, got ${r.factors.length}`);
  }
  for (const key of FACTOR_KEYS) {
    if (!r.factors.some((f) => f.key === key)) throw new RubricError(`missing factor ${key}`);
  }
  const total = r.factors.reduce((sum, f) => sum + f.weight, 0);
  if (Math.abs(total - 1) > 1e-6) throw new RubricError(`weights sum to ${total}, expected 1`);
  if (r.tiers.length < 2) throw new RubricError('need at least two tiers');
  const tiers = sortedTiers(r);
  if (tiers[0].minScore !== 0) throw new RubricError('lowest tier must start at 0');
  for (let i = 1; i < tiers.length; i++) {
    if (!(tiers[i].minScore > tiers[i - 1].minScore)) {
      throw new RubricError('tier thresholds must be strictly increasing');
    }
    if (tiers[i - 1].maxScore !== tiers[i].minScore) {
      throw new RubricError('tiers must be contiguous: each max equals the next min');
    }
  }
  for (const key of REQUIRED_TEXTS) {
    if (!r.texts[key]) throw new RubricError(`missing text ${key}`);
  }
  if (!r.reviewers[r.reviewerKey]) throw new RubricError(`unknown reviewer ${r.reviewerKey}`);
}

function sortedTiers(r: BurilRubric): BurilTier[] {
  return [...r.tiers].sort((a, b) => a.sort - b.sort);
}

function sortedFactors(r: BurilRubric): BurilFactor[] {
  return [...r.factors].sort((a, b) => a.sort - b.sort);
}

/** Validates and normalizes user input. Throws InputError naming the bad field. */
export function parseBurilInput(raw: unknown, rubric: BurilRubric): BurilInput {
  const input = (raw ?? {}) as Record<string, unknown>;
  if (input.category !== rubric.category) {
    throw new InputError('category', 'categoría no válida');
  }
  const scoresIn = (input.scores ?? {}) as Record<string, unknown>;
  const scores = {} as Record<FactorKey, number>;
  for (const key of FACTOR_KEYS) {
    const v = scoresIn[key];
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 1 || v > 5) {
      throw new InputError(`scores.${key}`, 'cada factor debe ser un entero de 1 a 5');
    }
    scores[key] = v;
  }
  const signalsIn = input.signals ?? [];
  if (!Array.isArray(signalsIn)) throw new InputError('signals', 'señales no válidas');
  const known = new Set(rubric.signals.map((s) => s.key));
  const signals: string[] = [];
  for (const s of signalsIn) {
    if (typeof s !== 'string' || !known.has(s)) throw new InputError('signals', 'señal desconocida');
    if (!signals.includes(s)) signals.push(s);
  }
  return { category: rubric.category, scores, signals };
}

export function evaluateBuril(rawInput: BurilInput, rubric: BurilRubric): BurilResult {
  assertRubric(rubric);
  const input = parseBurilInput(rawInput, rubric);
  const factors = sortedFactors(rubric);
  const tiers = sortedTiers(rubric);

  // s = (sum(weight * score) - 1) / 4, so all-ones is 0 and all-fives is 1.
  const weighted = factors.reduce((sum, f) => sum + f.weight * input.scores[f.key], 0);
  const score = round6((weighted - 1) / 4);

  // [min, max): the top tier also owns its upper bound so a perfect 1 has a home.
  let index = tiers.findIndex(
    (t, i) => score >= t.minScore && (score < t.maxScore || i === tiers.length - 1)
  );
  if (index === -1) throw new RubricError(`score ${score} falls in no tier`);
  const rawTier = tiers[index];

  // B3: just above a threshold, show the rung below and say it can rise in person.
  let softened = false;
  if (index > 0 && round6(score - rawTier.minScore) < rubric.tierMargin) {
    index -= 1;
    softened = true;
  }
  const tier = tiers[index];

  const allLow = factors.every((f) => input.scores[f.key] === 1);
  const parts: string[] = [];
  let strongest: BurilFactor | null = null;
  let weakest: BurilFactor | null = null;

  if (allLow) {
    parts.push(rubric.allLowText);
  } else {
    // Highest score wins; ties go to the earlier factor in rubric order.
    strongest = factors.reduce((best, f) => (input.scores[f.key] > input.scores[best.key] ? f : best));
    parts.push(strongest.strongText);

    // Skipped when every factor scores the same: there is no weak one to point at.
    const lowScore = Math.min(...factors.map((f) => input.scores[f.key]));
    const highScore = input.scores[strongest.key];
    if (lowScore <= 2 && lowScore < highScore) {
      weakest = factors.find((f) => input.scores[f.key] === lowScore && f.key !== strongest!.key) ?? null;
      if (weakest) parts.push(weakest.weakText);
    }
  }

  const signalRows = input.signals
    .map((key) => rubric.signals.find((s) => s.key === key)!)
    .sort((a, b) => rubric.signals.indexOf(a) - rubric.signals.indexOf(b));
  for (const s of signalRows) parts.push(s.readingText);

  if (softened) parts.push(rubric.texts.can_rise);
  parts.push(rubric.texts.closing);

  const bring = dedupe([
    rubric.texts.bring_base,
    ...factors.filter((f) => input.scores[f.key] >= 3).map((f) => f.bringText),
    ...signalRows.map((s) => s.bringText),
  ]);

  const lines: string[] = [];
  if (strongest) lines.push(fill(rubric.texts.driver_strong, { factor: strongest.name.toLowerCase() }));
  if (weakest) lines.push(fill(rubric.texts.driver_weak, { factor: weakest.name.toLowerCase() }));

  const reviewerName = rubric.reviewers[rubric.reviewerKey];

  return {
    index: 'buril',
    rubricVersion: rubric.version,
    category: rubric.category,
    score,
    tier: { id: tier.id, sort: tier.sort, name: tier.name, description: tier.description },
    rawTier: { id: rawTier.id, sort: rawTier.sort, name: rawTier.name },
    softened,
    meter: { steps: tiers.length, active: index + 1 },
    reading: parts.join(' '),
    drivers: { strongest: strongest?.key ?? null, weakest: weakest?.key ?? null, lines },
    bring,
    reviewer: {
      key: rubric.reviewerKey,
      name: reviewerName,
      line: fill(rubric.texts.reviewer_line, { name: reviewerName }),
    },
    limits: rubric.texts.limits,
    closing: rubric.texts.closing,
  };
}
