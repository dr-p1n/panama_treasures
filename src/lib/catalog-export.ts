// The public catalog's file and sheet, pure: no imports beyond a type, so `node --test` runs it (see scripts/test-catalog-export.mjs).
// The catalog is whatever the site lists today (src/data/watches.ts, regenerated on every Publicar); nothing here adds a piece, a price or a claim.
import type { Watch } from '@/data/watches';

export type Lang = 'es' | 'en';

export const SITE_ORIGIN = 'https://panamatreasures.com';

const HEADERS: Record<Lang, string[]> = {
  es: ['Marca', 'Modelo', 'Referencia', 'Año', 'Estado', 'Movimiento', 'Caja (mm)', 'Caja y estuche', 'Papeles', 'Disponibilidad', 'Precio (USD)', 'Enlace', 'Fecha del catálogo'],
  en: ['Brand', 'Model', 'Reference', 'Year', 'Condition', 'Movement', 'Case (mm)', 'Box', 'Papers', 'Availability', 'Price (USD)', 'Link', 'Catalog date'],
};

const MOVEMENT: Record<Lang, Record<string, string>> = {
  es: { Automatic: 'Automático', Quartz: 'Cuarzo', Mechanic: 'Mecánico' },
  en: { Automatic: 'Automatic', Quartz: 'Quartz', Mechanic: 'Mechanical' },
};
const STATUS: Record<Lang, Record<string, string>> = {
  es: { Available: 'Disponible', Reserved: 'Reservado', Sold: 'Vendido' },
  en: { Available: 'Available', Reserved: 'Reserved', Sold: 'Sold' },
};
const CONDITION: Record<Lang, Record<string, string>> = {
  es: { Mint: 'Impecable', Excellent: 'Excelente', Good: 'Bueno' },
  en: { Mint: 'Mint', Excellent: 'Excellent', Good: 'Good' },
};

/** A spreadsheet runs a cell that starts with one of these as a formula; a leading apostrophe keeps it text. */
const FORMULA_START = /^[=+\-@\t\r]/;

export function csvCell(value: string | number): string {
  let s = String(value);
  if (FORMULA_START.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function catalogDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** What the sheet and the file list: pieces still for sale, in the site's own order (brand, then model). */
export function catalogPieces(all: Watch[]): Watch[] {
  return all
    .filter((w) => w.status !== 'Sold')
    .slice()
    .sort((a, b) => a.brand.localeCompare(b.brand, 'en') || a.model.localeCompare(b.model, 'en') || a.reference.localeCompare(b.reference, 'en'));
}

export function catalogCsv(pieces: Watch[], lang: Lang, date: string): string {
  const yes = lang === 'es' ? 'Sí' : 'Yes';
  const no = 'No';
  const lines = [HEADERS[lang].map(csvCell).join(',')];
  for (const w of pieces) {
    lines.push(
      [
        w.brand,
        w.model,
        w.reference,
        w.year ?? '',
        w.condition ? (CONDITION[lang][w.condition] ?? w.condition) : '',
        MOVEMENT[lang][w.movement] ?? w.movement,
        w.caseSizeMm,
        w.hasBox ? yes : no,
        w.hasPapers ? yes : no,
        STATUS[lang][w.status] ?? w.status,
        w.priceUsd,
        // Only a piece for sale has a page: a Reserved one 404s, so its link cell stays empty.
        w.status === 'Available' ? `${SITE_ORIGIN}/product/${w.slug}` : '',
        date,
      ]
        .map(csvCell)
        .join(',')
    );
  }
  // A BOM so Excel opens the accents as UTF-8; CRLF like the rest of the project's CSV.
  return '﻿' + lines.join('\r\n') + '\r\n';
}

export function catalogFileName(lang: Lang, date: string): string {
  return `panama-treasures-${lang === 'es' ? 'catalogo' : 'catalog'}-${date}.csv`;
}
