// File import for jewelry and gems: turns the rows of a CSV or Excel sheet into "Nueva joya" requests.
// Pure and dependency-free, like import-parse.js (watches), whose file readers it reuses: `readTable` (CSV or .xlsx), `parsePrice`.
// Only the columns, the words a shop writes in them and the starter file are different. Nothing here talks to the server; the
// server validates every row again, so this file only has to be forgiving about how a shop writes a spreadsheet, not safe.
import { parsePrice } from './import-parse.js';

export { MAX_FILE_BYTES, readTable } from './import-parse.js';

const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');

// Spanish and English names a shop might use for each column. "Título" alone is the Spanish title; the English one says "inglés".
const HEADERS = {
  category: ['tipo', 'categoria', 'category', 'type', 'clase'],
  titleEs: ['titulo', 'tituloes', 'tituloespanol', 'titulo(es)', 'nombre', 'descripcion', 'title', 'titlees', 'pieza'],
  titleEn: ['tituloingles', 'tituloen', 'titulo(en)', 'titleen', 'titleenglish', 'english', 'ingles'],
  reference: ['referencia', 'ref', 'reference', 'codigo', 'sku'],
  material: ['material', 'metal', 'materiales'],
  weightG: ['peso', 'pesog', 'pesogramos', 'gramos', 'weight', 'weightg'],
  stones: ['piedras', 'piedra', 'stones', 'stone', 'gemas', 'diamantes'],
  hasCertificate: ['certificado', 'certificate', 'concertificado', 'cert', 'hascertificate'],
  hasBox: ['estuche', 'caja', 'box', 'conestuche', 'concaja', 'hasbox'],
  priceUsd: ['precio', 'price', 'preciousd', 'priceusd', 'usd', 'precio$'],
  status: ['estado', 'status'],
};
const FIELD_OF = Object.fromEntries(Object.entries(HEADERS).flatMap(([f, names]) => names.map((n) => [fold(n), f])));
export const REQUIRED = ['category', 'titleEs', 'priceUsd'];
export const FIELD_LABEL = {
  category: 'Tipo', titleEs: 'Título', titleEn: 'Título (inglés)', reference: 'Referencia', material: 'Material', weightG: 'Peso (g)', stones: 'Piedras',
  hasCertificate: 'Certificado', hasBox: 'Estuche', priceUsd: 'Precio', status: 'Estado',
};

/**
 * Find the header row (the first of the top 10 with at least two known column names) and map each column to a field.
 * Returns { headerRow, columns: { field -> column index }, missing: [required fields not found], ignored: [unknown header texts], rows: [{ line, cells }] }
 * where `line` is the 1-based row number in the sheet, for messages ("fila 7").
 */
export function detectColumns(table, kind = 'jewelry') {
  const required = kind === 'gem' ? REQUIRED.filter((f) => f !== 'category') : REQUIRED; // in Gemas por aprobar every row is a gem: Tipo is optional
  let headerRow = -1;
  let columns = {};
  for (let r = 0; r < Math.min(10, table.length); r++) {
    const found = {};
    table[r].forEach((h, c) => { const f = FIELD_OF[fold(h)]; if (f && !(f in found)) found[f] = c; });
    if (Object.keys(found).length >= 2) { headerRow = r; columns = found; break; }
  }
  if (headerRow < 0) return { headerRow: -1, columns: {}, missing: required, ignored: [], rows: [] };
  const used = new Set(Object.values(columns));
  return {
    headerRow,
    columns,
    missing: required.filter((f) => !(f in columns)),
    ignored: table[headerRow].map((h, c) => [String(h).trim(), c]).filter(([h, c]) => h && !used.has(c)).map(([h]) => h),
    rows: table.slice(headerRow + 1).map((cells, i) => ({ line: headerRow + 2 + i, cells })),
  };
}

const CATEGORY = {
  ring: 'ring', anillo: 'ring', anillos: 'ring', sortija: 'ring', solitario: 'ring', argolla: 'ring',
  necklace: 'necklace', collar: 'necklace', collares: 'necklace', gargantilla: 'necklace',
  bracelet: 'bracelet', pulsera: 'bracelet', pulseras: 'bracelet', brazalete: 'bracelet', esclava: 'bracelet',
  earrings: 'earrings', aretes: 'earrings', arete: 'earrings', pendientes: 'earrings', zarcillos: 'earrings', topos: 'earrings', aros: 'earrings', pendiente: 'earrings',
  pendant: 'pendant', dije: 'pendant', dijes: 'pendant', colgante: 'pendant', colgantes: 'pendant',
  chain: 'chain', cadena: 'chain', cadenas: 'chain',
  gem: 'gem', gema: 'gem', gemas: 'gem', piedra: 'gem', diamante: 'gem', esmeralda: 'gem', gemstone: 'gem',
  other: 'other', otra: 'other', otro: 'other', otras: 'other', otrajoya: 'other', otrajoyas: 'other',
};
const STATUS = { available: 'Available', disponible: 'Available', reserved: 'Reserved', reservado: 'Reserved', reservada: 'Reserved', sold: 'Sold', vendido: 'Sold', vendida: 'Sold' };
const YES = new Set(['si', 'yes', 'y', 'true', '1', 'x', 'con', 'ok', 's']);
const NO = new Set(['no', 'n', 'false', '0', 'sin', '']);

/** "3,2" / "3.2 g" / "3.2g" -> "3.2" (a decimal with a point); the text itself when it is not a number, so the server names the field. */
export function parseWeight(v) {
  const t = String(v ?? '').replace(/gramos?|grs?|g\b/gi, '').replace(/\s/g, '');
  if (!t) return '';
  return /^\d+([.,]\d+)?$/.test(t) ? t.replace(',', '.') : String(v).trim();
}

/** One row of cells -> the body "Nueva joya" takes. Unknown words are passed through so the server names the field that is wrong. */
export function toPiece(cells, columns, kind = 'jewelry') {
  const get = (f) => (f in columns ? String(cells[columns[f]] ?? '').trim() : '');
  const out = { titleEs: get('titleEs'), titleEn: get('titleEn'), reference: get('reference'), material: get('material'), stones: get('stones'), priceUsd: parsePrice(get('priceUsd')) };
  const cat = get('category');
  out.category = kind === 'gem' && !cat ? 'gem' : (CATEGORY[fold(cat)] || cat);
  const w = parseWeight(get('weightG'));
  if (w) out.weightG = w;
  for (const f of ['hasBox', 'hasCertificate']) {
    if (!(f in columns)) continue;
    const k = fold(get(f));
    out[f] = YES.has(k) ? true : NO.has(k) ? false : get(f);
  }
  const st = get('status');
  if (st) out.status = STATUS[fold(st)] || st;
  return out;
}

/** Everything the screen needs from a table: { rows: [{ line, piece }], missing, ignored, headerRow }. Fully empty rows are dropped. */
export function importPlan(table, kind = 'jewelry') {
  const d = detectColumns(table, kind);
  const rows = d.rows
    .map(({ line, cells }) => ({ line, piece: toPiece(cells, d.columns, kind) }))
    .filter(({ piece }) => (kind === 'gem' ? '' : piece.category) || piece.titleEs || piece.reference || piece.priceUsd); // a gem row gets its Tipo from the screen, so it cannot count as content
  return { headerRow: d.headerRow, missing: d.missing, ignored: d.ignored, rows };
}

/** A starter file for the shop: the columns in Spanish, three example rows (marked as examples), with a BOM so Excel reads the accents. */
export const GEM_TEMPLATE_CSV = '\ufeffTítulo,Título (inglés),Referencia,Material,Peso (g),Piedras,Certificado,Estuche,Precio,Estado\r\n'
  + 'Ejemplo: Esmeralda suelta,Example: Loose emerald,EG-001,,1.1,Esmeralda 5.2 ct,Sí,No,"3,800",Disponible\r\n'
  + 'Ejemplo: Diamante talla brillante,,EG-002,,0.4,Diamante 2.0 ct,Sí,No,"9,500",Disponible\r\n';

export const TEMPLATE_CSV = '﻿Tipo,Título,Título (inglés),Referencia,Material,Peso (g),Piedras,Certificado,Estuche,Precio,Estado\r\n'
  + 'Anillo,Ejemplo: Anillo solitario,Example: Solitaire ring,EJ-001,Oro 18k,3.2,Diamante 0.50 ct,Sí,Sí,"1,200",Disponible\r\n'
  + 'Collar,Ejemplo: Collar de perlas,,EJ-002,Plata 925,18,Perlas cultivadas,No,Sí,450,Disponible\r\n'
  + 'Gema,Ejemplo: Esmeralda suelta,Example: Loose emerald,EJ-003,,1.1,Esmeralda 5.2 ct,Sí,No,"3,800",Disponible\r\n';
