// Helpers shared by the Buril and Quilate engines and their API routes.
//
// Everything here is pure: no network, no clock, no randomness. The one exception
// is makeVisitCode(), which takes its randomness as an argument so callers decide
// where it comes from (crypto in the route handler, a stub in tests).

/** No 0/O/1/I/L: nothing a customer can misread over the phone or in WhatsApp. */
export const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const CODE_PREFIX = 'PT-';
export const CODE_LENGTH = 5;

const CODE_PATTERN = new RegExp(`^${CODE_PREFIX}[${CODE_ALPHABET}]{${CODE_LENGTH}}$`);

export function isVisitCode(value: unknown): value is string {
  return typeof value === 'string' && CODE_PATTERN.test(value);
}

/**
 * Builds a visit code from CODE_LENGTH random bytes. 31 symbols does not divide
 * 256 evenly, so values at or above 248 are rejected by the caller via `bytes`
 * being long enough; here we simply skip them to keep the distribution uniform.
 */
export function makeVisitCode(bytes: Uint8Array): string {
  const limit = 256 - (256 % CODE_ALPHABET.length);
  let out = '';
  for (const b of bytes) {
    if (b >= limit) continue;
    out += CODE_ALPHABET[b % CODE_ALPHABET.length];
    if (out.length === CODE_LENGTH) return CODE_PREFIX + out;
  }
  throw new Error('makeVisitCode: not enough usable random bytes, pass at least 16');
}

/** Replaces {name} placeholders. Unknown placeholders are left visible, never blanked. */
export function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (whole, key: string) =>
    Object.prototype.hasOwnProperty.call(values, key) ? String(values[key]) : whole
  );
}

/** Removes empty strings and repeats, keeping the first occurrence and the order. */
export function dedupe(items: Array<string | null | undefined>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    const text = (item ?? '').trim();
    if (!text || seen.has(text)) continue;
    seen.add(text);
    out.push(text);
  }
  return out;
}

/** Floating point sums land a hair under or over a threshold; compare on a fixed grid. */
export function round6(n: number): number {
  return Math.round(n * 1e6) / 1e6;
}

export class RubricError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RubricError';
  }
}

export class InputError extends Error {
  field: string;
  constructor(field: string, message: string) {
    super(message);
    this.name = 'InputError';
    this.field = field;
  }
}

/**
 * A figure with a currency sign or code. The engines never produce one; this is the
 * guard the tests and the API layer use to prove it. Grams, quilates and scores are fine.
 */
export const MONEY_PATTERN = /\$|USD|US\$|B\/\.|\bPAB\b|\bbalboas?\b|\bd[oó]lares?\b|\bEUR\b|€/i;

export function containsMoney(text: string): boolean {
  return MONEY_PATTERN.test(text);
}
