// The collectibles catalog (coins, banknotes, medals), pure: its only import is another pure module, so `node --test` runs it
// (scripts/test-collectible-catalog.mjs). The pieces are whatever src/data/collectibles.json lists; the publish job writes that file
// from D1 (scripts/export-collectibles-from-d1.mjs). Nothing here adds a piece, a price or a claim.
import { MATERIAL_GROUPS, inBand, materialGroup, type Lang, type MaterialGroup, type PriceBand } from './jewelry-catalog.ts';

export type CollectibleCategory = 'coin' | 'banknote' | 'medal';

export interface CollectiblePiece {
  id: string;
  slug: string;
  category: CollectibleCategory;
  titleEs: string;
  titleEn: string;
  /** Country of origin, ISO 3166 two letters ("PA"). */
  country: string;
  denomination: string;
  /** As the shop writes it: "1931", "circa 1950". */
  year: string;
  yearNum: number | null;
  mintMark: string;
  catalogRef: string;
  /** "Plata", "Oro", "Papel": as the shop writes it. */
  material: string;
  /** Thousandths (900 = .900); null = not stated. */
  fineness: number | null;
  /** 0 = unknown. */
  weightG: number;
  diameterMm: number;
  /** 'none', 'PCGS', 'NGC', 'PMG' or 'other'. */
  grader: string;
  /** With its ending: "MS 65 RD", "PF 70 ULTRA CAMEO", "66" (banknote). Empty = not stated. */
  grade: string;
  status: 'Available' | 'Reserved' | 'Sold';
  priceUsd: number;
  /** Site path of the photo ("/images/collectibles/<slug>.jpg"). The export leaves out a piece without one. */
  image: string;
}

export const CATEGORIES: CollectibleCategory[] = ['coin', 'banknote', 'medal'];
export const CATEGORY_PLURAL: Record<Lang, Record<CollectibleCategory, string>> = {
  es: { coin: 'Monedas', banknote: 'Billetes', medal: 'Medallas' },
  en: { coin: 'Coins', banknote: 'Banknotes', medal: 'Medals' },
};
export const CATEGORY_ONE: Record<Lang, Record<CollectibleCategory, string>> = {
  es: { coin: 'Moneda', banknote: 'Billete', medal: 'Medalla' },
  en: { coin: 'Coin', banknote: 'Banknote', medal: 'Medal' },
};

export const collectibleTitle = (p: CollectiblePiece, lang: Lang): string => (lang === 'es' ? p.titleEs || p.titleEn : p.titleEn || p.titleEs);

/** "PA" -> "Panamá" / "Panama"; the code itself when the runtime does not know it, '' when there is none. */
export function countryName(code: string, lang: Lang): string {
  if (!code) return '';
  try {
    return new Intl.DisplayNames([lang], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}

export const finenessLabel = (n: number | null): string => (n ? `.${String(n).padStart(3, '0')}` : '');
/** "Plata .900" */
export const metalLabel = (p: Pick<CollectiblePiece, 'material' | 'fineness'>): string => [p.material, finenessLabel(p.fineness)].filter(Boolean).join(' ');

export function graderLabel(grader: string, lang: Lang): string {
  if (grader === 'none') return lang === 'es' ? 'Sin certificado' : 'Not certified';
  if (grader === 'other') return lang === 'es' ? 'Otra certificadora' : 'Other grading company';
  return grader;
}
/** A grading company certified the piece. */
export const isCertified = (p: Pick<CollectiblePiece, 'grader'>): boolean => p.grader !== 'none' && p.grader !== '';
/** Grade with its ending and who graded it: "MS 65 RD · PCGS", "AU 50 · Sin certificado". */
export const gradeLine = (p: Pick<CollectiblePiece, 'grade' | 'grader'>, lang: Lang): string => [p.grade, graderLabel(p.grader, lang)].filter(Boolean).join(' · ');

/** A piece with a public page: Available only (a Reserved one is held for someone, a Sold one is gone), like jewelry. */
export const isListed = (p: CollectiblePiece): boolean => p.status === 'Available';

/** Stable order by category, title, year, id. */
export function sortPieces(all: CollectiblePiece[]): CollectiblePiece[] {
  return all
    .slice()
    .sort(
      (a, b) =>
        CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category) ||
        collectibleTitle(a, 'es').localeCompare(collectibleTitle(b, 'es'), 'es') ||
        (a.yearNum ?? 0) - (b.yearNum ?? 0) ||
        a.id.localeCompare(b.id, 'en')
    );
}

/** Same category, listed, not itself. */
export const relatedCollectibles = (all: CollectiblePiece[], piece: CollectiblePiece, n = 3): CollectiblePiece[] =>
  sortPieces(all.filter((p) => isListed(p) && p.slug !== piece.slug && p.category === piece.category)).slice(0, n);

// ── gallery filters: type, price, metal and grading company ──
export interface CollectibleFilters {
  category: 'All' | CollectibleCategory;
  price: PriceBand;
  material: 'All' | MaterialGroup;
  grader: 'All' | string;
}
export const NO_FILTERS: CollectibleFilters = { category: 'All', price: 'All', material: 'All', grader: 'All' };

/** Every filter must match (AND). */
export function applyFilters(pieces: CollectiblePiece[], f: CollectibleFilters): CollectiblePiece[] {
  return pieces.filter(
    (p) =>
      (f.category === 'All' || p.category === f.category) &&
      inBand(p.priceUsd, f.price) &&
      (f.material === 'All' || materialGroup(p.material) === f.material) &&
      (f.grader === 'All' || p.grader === f.grader)
  );
}

const GRADER_ORDER = ['PCGS', 'NGC', 'PMG', 'other', 'none'];
/** Only values some listed piece really has, so no choice is ever empty. */
export function filterOptions(pieces: CollectiblePiece[]) {
  return {
    categories: CATEGORIES.filter((c) => pieces.some((p) => p.category === c)),
    materials: MATERIAL_GROUPS.filter((g) => pieces.some((p) => materialGroup(p.material) === g)),
    graders: GRADER_ORDER.filter((g) => pieces.some((p) => p.grader === g)),
  };
}
