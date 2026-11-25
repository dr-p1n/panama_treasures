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
