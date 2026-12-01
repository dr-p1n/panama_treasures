// The jewelry and gems catalog, pure: no runtime imports, so `node --test` runs it (scripts/test-jewelry-catalog.mjs).
// The pieces are whatever src/data/jewelry.json lists; the publish job writes that file from D1 (scripts/export-jewelry-from-d1.mjs)
// and it stays [] until the shop has loaded real pieces. Nothing here adds a piece, a price or a claim.
// The watch catalog is src/lib/catalog-export.ts; the two catalogs share nothing but the CSV cell guard (repeated below, and tested equal).

export type Lang = 'es' | 'en';
export const SITE_ORIGIN = 'https://panamatreasures.com';

export type JewelryCategory = 'ring' | 'necklace' | 'bracelet' | 'earrings' | 'pendant' | 'chain' | 'gem' | 'other';

export interface JewelryPiece {
  id: string;
  slug: string;
  category: JewelryCategory;
  titleEs: string;
  titleEn: string;
  reference: string;
  /** "Oro 18k", "Platino": as the shop writes it. */
  material: string;
  /** 0 = unknown. */
  weightG: number;
  /** "Diamante 0.50 ct"; empty = no stone. */
  stones: string;
  hasCertificate: boolean;
  hasBox: boolean;
  status: 'Available' | 'Reserved' | 'Sold';
  priceUsd: number;
  /** Maker or designer, when the piece has one ("Cartier", "Tiffany & Co."); empty or missing = not applicable. */
  brand?: string;
  /** Site path of the photo ("/images/jewelry/<slug>.jpg"), or "" when the piece has none yet. */
  image: string;
}

export const CATEGORIES: JewelryCategory[] = ['ring', 'necklace', 'bracelet', 'earrings', 'pendant', 'chain', 'gem', 'other'];

export const CATEGORY_PLURAL: Record<Lang, Record<JewelryCategory, string>> = {
  es: { ring: 'Anillos', necklace: 'Collares', bracelet: 'Pulseras', earrings: 'Aretes', pendant: 'Dijes', chain: 'Cadenas', gem: 'Gemas', other: 'Otras joyas' },
  en: { ring: 'Rings', necklace: 'Necklaces', bracelet: 'Bracelets', earrings: 'Earrings', pendant: 'Pendants', chain: 'Chains', gem: 'Gems', other: 'Other jewelry' },
};
export const CATEGORY_ONE: Record<Lang, Record<JewelryCategory, string>> = {
  es: { ring: 'Anillo', necklace: 'Collar', bracelet: 'Pulsera', earrings: 'Aretes', pendant: 'Dije', chain: 'Cadena', gem: 'Gema', other: 'Joya' },
  en: { ring: 'Ring', necklace: 'Necklace', bracelet: 'Bracelet', earrings: 'Earrings', pendant: 'Pendant', chain: 'Chain', gem: 'Gem', other: 'Jewelry' },
};

export const jewelryTitle = (p: JewelryPiece, lang: Lang): string => (lang === 'es' ? p.titleEs || p.titleEn : p.titleEn || p.titleEs);

/** A piece with a public page: Available only (a Reserved one is held for someone, a Sold one is gone), like the watches. */
export const isListed = (p: JewelryPiece): boolean => p.status === 'Available';

/** Listed pieces, dearest first within no group: the gallery sorts them itself. Stable order by category, title, reference. */
export function sortPieces(all: JewelryPiece[]): JewelryPiece[] {
  return all
    .slice()
    .sort(
      (a, b) =>
        CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category) ||
        jewelryTitle(a, 'es').localeCompare(jewelryTitle(b, 'es'), 'es') ||
        a.reference.localeCompare(b.reference, 'en')
    );
}

/** What the sheet, the PDF and the file list: pieces still for sale (Available and Reserved), in the catalog's own order. */
export const catalogJewelry = (all: JewelryPiece[]): JewelryPiece[] => sortPieces(all.filter((p) => p.status !== 'Sold'));

/** Same category, listed, not itself: the "you may also like" row. */
export const relatedJewelry = (all: JewelryPiece[], piece: JewelryPiece, n = 3): JewelryPiece[] =>
  sortPieces(all.filter((p) => isListed(p) && p.slug !== piece.slug && p.category === piece.category)).slice(0, n);

// ── file ──
const HEADERS: Record<Lang, string[]> = {
  es: ['Tipo', 'Pieza', 'Referencia', 'Material', 'Peso (g)', 'Piedras', 'Certificado', 'Estuche', 'Disponibilidad', 'Precio (USD)', 'Enlace', 'Fecha del catálogo'],
  en: ['Type', 'Piece', 'Reference', 'Material', 'Weight (g)', 'Stones', 'Certificate', 'Box', 'Availability', 'Price (USD)', 'Link', 'Catalog date'],
};
const STATUS: Record<Lang, Record<string, string>> = {
  es: { Available: 'Disponible', Reserved: 'Reservado', Sold: 'Vendido' },
  en: { Available: 'Available', Reserved: 'Reserved', Sold: 'Sold' },
};

/** A spreadsheet runs a cell that starts with one of these as a formula; a leading apostrophe keeps it text. */
const FORMULA_START = /^[=+\-@\t\r]/;
export function csvCell(value: string | number): string {
  let s = String(value);
  if (FORMULA_START.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function jewelryCsv(pieces: JewelryPiece[], lang: Lang, date: string): string {
  const yes = lang === 'es' ? 'Sí' : 'Yes';
  const lines = [HEADERS[lang].map(csvCell).join(',')];
  for (const p of pieces) {
    lines.push(
      [
        CATEGORY_ONE[lang][p.category] ?? p.category,
        jewelryTitle(p, lang),
        p.reference,
        p.material,
        p.weightG || '',
        p.stones,
        p.hasCertificate ? yes : 'No',
        p.hasBox ? yes : 'No',
        STATUS[lang][p.status] ?? p.status,
        p.priceUsd,
        // Only a listed piece has a page.
        isListed(p) ? `${SITE_ORIGIN}/jewelry/${p.slug}` : '',
        date,
      ]
        .map(csvCell)
        .join(',')
    );
  }
  // A BOM so Excel opens the accents as UTF-8; CRLF like the rest of the project's CSV.
  return '﻿' + lines.join('\r\n') + '\r\n';
}

export const jewelryFileName = (lang: Lang, date: string): string => `panama-treasures-${lang === 'es' ? 'joyas-y-gemas' : 'jewelry-and-gems'}-${date}.csv`;

export const catalogDate = (d: Date): string => d.toISOString().slice(0, 10);

// ── gallery filters (pure, so they are tested) ──
export type PriceBand = 'All' | 'under500' | '500-1499' | '1500-4999' | '5000+';
export const inBand = (price: number, band: PriceBand): boolean =>
  band === 'All' || (band === 'under500' ? price < 500 : band === '500-1499' ? price >= 500 && price < 1500 : band === '1500-4999' ? price >= 1500 && price < 5000 : price >= 5000);

// ── material filter ──
// `material` is free text as the shop writes it ("Oro 18k", "Oro blanco 14k", "Platino", "Plata 925"). The gallery filters by family,
// not by the exact text, so "Oro 18k" and "Oro rosa 14k" both answer to "Oro". A piece with no material (a loose gem) has no family.
export type MaterialGroup = 'gold' | 'platinum' | 'silver' | 'other';
export const MATERIAL_GROUPS: MaterialGroup[] = ['gold', 'platinum', 'silver', 'other'];
export const MATERIAL_LABEL: Record<Lang, Record<MaterialGroup, string>> = {
  es: { gold: 'Oro', platinum: 'Platino', silver: 'Plata', other: 'Otro material' },
  en: { gold: 'Gold', platinum: 'Platinum', silver: 'Silver', other: 'Other material' },
};
const fold = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export function materialGroup(material: string): MaterialGroup | null {
  const m = fold(material).trim();
  if (!m) return null;
  if (/\b(oro|gold)\b/.test(m)) return 'gold';
  if (/\b(platino|platinum)\b/.test(m)) return 'platinum';
  if (/\b(plata|silver)\b/.test(m)) return 'silver';
  return 'other';
}

// ── more qualitative filters, read from the text the shop already writes ──
// Nothing here adds data: purity comes from `material` ("Oro 18k", "Plata 925"), the stone type and carats from `stones`
// ("Diamante 0.50 ct"), the weight from `weightG`. A piece whose text does not say it has no value and never matches that filter.

// Purity: "18k", "14 kt", or a fineness number. On gold a fineness is shown as the karat it stands for (750 = 18k).
const GOLD_FINENESS: Record<string, string> = { '999': '24k', '916': '22k', '750': '18k', '585': '14k', '417': '10k', '375': '9k' };
export function purityOf(material: string): string | null {
  const m = fold(material);
  const k = m.match(/\b(\d{1,2})\s*(?:k|kt|kts|quilates?)\b/);
  if (k && Number(k[1]) >= 8 && Number(k[1]) <= 24) return `${Number(k[1])}k`;
  const f = m.match(/\b(375|417|585|750|875|916|925|950|958|999)\b/);
  if (!f) return null;
  return materialGroup(material) === 'gold' && GOLD_FINENESS[f[1]] ? GOLD_FINENESS[f[1]] : f[1];
}
/** Highest purity first: 24k, 18k, 14k … then fineness numbers high to low. */
export const comparePurity = (a: string, b: string): number => {
  const ka = a.endsWith('k'), kb = b.endsWith('k');
  if (ka !== kb) return ka ? -1 : 1;
  return parseInt(b, 10) - parseInt(a, 10);
};

export type StoneType = 'diamond' | 'emerald' | 'ruby' | 'sapphire' | 'pearl' | 'amethyst' | 'topaz' | 'opal' | 'aquamarine' | 'tanzanite' | 'turquoise' | 'garnet' | 'tourmaline' | 'other';
export const STONE_TYPES: StoneType[] = ['diamond', 'emerald', 'ruby', 'sapphire', 'pearl', 'amethyst', 'topaz', 'opal', 'aquamarine', 'tanzanite', 'turquoise', 'garnet', 'tourmaline', 'other'];
export const STONE_LABEL: Record<Lang, Record<StoneType, string>> = {
  es: { diamond: 'Diamante', emerald: 'Esmeralda', ruby: 'Rubí', sapphire: 'Zafiro', pearl: 'Perla', amethyst: 'Amatista', topaz: 'Topacio', opal: 'Ópalo', aquamarine: 'Aguamarina', tanzanite: 'Tanzanita', turquoise: 'Turquesa', garnet: 'Granate', tourmaline: 'Turmalina', other: 'Otra piedra' },
  en: { diamond: 'Diamond', emerald: 'Emerald', ruby: 'Ruby', sapphire: 'Sapphire', pearl: 'Pearl', amethyst: 'Amethyst', topaz: 'Topaz', opal: 'Opal', aquamarine: 'Aquamarine', tanzanite: 'Tanzanite', turquoise: 'Turquoise', garnet: 'Garnet', tourmaline: 'Tourmaline', other: 'Other stone' },
};
const STONE_WORDS: [StoneType, RegExp][] = [
  ['diamond', /\b(diamante|diamantes|diamond|diamonds)\b/], ['emerald', /\b(esmeralda|esmeraldas|emerald|emeralds)\b/], ['ruby', /\b(rubi|rubies|ruby)\b/],
  ['sapphire', /\b(zafiro|zafiros|sapphire|sapphires)\b/], ['pearl', /\b(perla|perlas|pearl|pearls)\b/], ['amethyst', /\b(amatista|amatistas|amethyst|amethysts)\b/],
  ['topaz', /\b(topacio|topacios|topaz)\b/], ['opal', /\b(opalo|opalos|opal|opals)\b/], ['aquamarine', /\b(aguamarina|aguamarinas|aquamarine|aquamarines)\b/],
  ['tanzanite', /\b(tanzanita|tanzanitas|tanzanite)\b/], ['turquoise', /\b(turquesa|turquesas|turquoise)\b/], ['garnet', /\b(granate|granates|garnet|garnets)\b/],
  ['tourmaline', /\b(turmalina|turmalinas|tourmaline)\b/],
];
/** The text a piece's stones are read from: its `stones`; a loose gem with none falls back to its title ("Esmeralda colombiana 1.2 ct"). */
const stoneText = (p: Pick<JewelryPiece, 'stones' | 'category' | 'titleEs' | 'titleEn'>): string => p.stones.trim() || (p.category === 'gem' ? `${p.titleEs} ${p.titleEn}` : '');
export function stoneTypes(p: Pick<JewelryPiece, 'stones' | 'category' | 'titleEs' | 'titleEn'>): StoneType[] {
  const text = fold(stoneText(p));
  if (!text.trim()) return [];
  const found = STONE_WORDS.filter(([, re]) => re.test(text)).map(([k]) => k);
  return found.length ? found : ['other'];
}
/** Total carats written in the stone text ("Diamante 0.50 ct, Zafiro 1,2 ct" = 1.7); 0 when it gives none. */
export function stoneCarats(p: Pick<JewelryPiece, 'stones' | 'category' | 'titleEs' | 'titleEn'>): number {
  const text = fold(stoneText(p));
  let total = 0;
  for (const m of text.matchAll(/(\d+(?:[.,]\d+)?)\s*(?:ct|cts|carat|carats|quilate|quilates)\b/g)) total += Number(m[1].replace(',', '.'));
  return Math.round(total * 1000) / 1000;
}

export type CaratBand = 'All' | 'under0.5' | '0.5-0.99' | '1-1.99' | '2+';
export const inCaratBand = (ct: number, band: CaratBand): boolean =>
  band === 'All' || (ct > 0 && (band === 'under0.5' ? ct < 0.5 : band === '0.5-0.99' ? ct >= 0.5 && ct < 1 : band === '1-1.99' ? ct >= 1 && ct < 2 : ct >= 2));
export type GramBand = 'All' | 'under5' | '5-14.9' | '15-29.9' | '30+';
export const inGramBand = (g: number, band: GramBand): boolean =>
  band === 'All' || (g > 0 && (band === 'under5' ? g < 5 : band === '5-14.9' ? g >= 5 && g < 15 : band === '15-29.9' ? g >= 15 && g < 30 : g >= 30));

export interface JewelryFilters {
  category: 'All' | JewelryCategory;
  price: PriceBand;
  material: 'All' | MaterialGroup;
  purity: 'All' | string;
  stone: 'All' | StoneType;
  carats: CaratBand;
  grams: GramBand;
  brand: 'All' | string;
  certOnly: boolean;
}
export const NO_FILTERS: JewelryFilters = { category: 'All', price: 'All', material: 'All', purity: 'All', stone: 'All', carats: 'All', grams: 'All', brand: 'All', certOnly: false };

/** Every filter must match (AND). A piece that does not state the thing being filtered never matches it. */
export function applyFilters(pieces: JewelryPiece[], f: JewelryFilters): JewelryPiece[] {
  return pieces.filter(
    (p) =>
      (f.category === 'All' || p.category === f.category) &&
      inBand(p.priceUsd, f.price) &&
      (f.material === 'All' || materialGroup(p.material) === f.material) &&
      (f.purity === 'All' || purityOf(p.material) === f.purity) &&
      (f.stone === 'All' || stoneTypes(p).includes(f.stone)) &&
      inCaratBand(stoneCarats(p), f.carats) &&
      inGramBand(p.weightG, f.grams) &&
      (f.brand === 'All' || (p.brand ?? '').trim() === f.brand) &&
      (!f.certOnly || p.hasCertificate)
  );
}

/** The options a filter should offer: only values some listed piece really has, so no choice is ever empty. */
export function filterOptions(pieces: JewelryPiece[]) {
  const purities = Array.from(new Set(pieces.map((p) => purityOf(p.material)).filter((x): x is string => x != null))).sort(comparePurity);
  const stones = STONE_TYPES.filter((k) => pieces.some((p) => stoneTypes(p).includes(k)));
  const brands = Array.from(new Set(pieces.map((p) => (p.brand ?? '').trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'en'));
  return { purities, stones, brands, carats: pieces.some((p) => stoneCarats(p) > 0), grams: pieces.some((p) => p.weightG > 0) };
}
