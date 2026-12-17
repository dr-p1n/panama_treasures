// File import for collectibles: turns the rows of a CSV or Excel sheet into "Nuevo coleccionable" requests.
// Pure and dependency-free, like import-parse.js (watches) and jewelry-import-parse.js, whose file readers it reuses: `readTable` (CSV or .xlsx), `parsePrice`.
// Only the columns, the words a shop writes in them and the starter file are different. Nothing here talks to the server; the
// server validates every row again, so this file only has to be forgiving about how a shop writes a spreadsheet, not safe.
import { parsePrice } from './import-parse.js';
import { parseWeight } from './jewelry-import-parse.js';

export { MAX_FILE_BYTES, readTable } from './import-parse.js';

const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');

// Spanish and English names a shop might use for each column. "Título" alone is the Spanish title; the English one says "inglés".
const HEADERS = {
  category: ['tipo', 'categoria', 'category', 'type', 'clase'],
  titleEs: ['titulo', 'tituloes', 'tituloespanol', 'titulo(es)', 'nombre', 'descripcion', 'title', 'titlees', 'pieza'],
  titleEn: ['tituloingles', 'tituloen', 'titulo(en)', 'titleen', 'titleenglish', 'english', 'ingles'],
  reference: ['referencia', 'ref', 'reference', 'codigo', 'sku', 'serie', 'numero'],
  material: ['material', 'metal', 'materiales'],
  weightG: ['peso', 'pesog', 'pesogramos', 'gramos', 'weight', 'weightg'],
  yearText: ['ano', 'anio', 'year', 'epoca', 'anoepoca', 'fecha'],
  condition: ['conservacion', 'estadodeconservacion', 'condicion', 'condition', 'grado'],
  hasCertificate: ['certificado', 'certificate', 'concertificado', 'cert', 'hascertificate', 'autenticidad'],
  hasBox: ['estuche', 'caja', 'box', 'conestuche', 'concaja', 'hasbox'],
  priceUsd: ['precio', 'price', 'preciousd', 'priceusd', 'usd', 'precio$'],
  status: ['estado', 'status', 'disponibilidad'],
};
const FIELD_OF = Object.fromEntries(Object.entries(HEADERS).flatMap(([f, names]) => names.map((n) => [fold(n), f])));
export const REQUIRED = ['category', 'titleEs', 'priceUsd'];
export const FIELD_LABEL = {
  category: 'Tipo', titleEs: 'Título', titleEn: 'Título (inglés)', reference: 'Referencia', material: 'Material', weightG: 'Peso (g)', yearText: 'Año o época',
  condition: 'Conservación', hasCertificate: 'Certificado', hasBox: 'Estuche', priceUsd: 'Precio', status: 'Estado',
};

/**
 * Find the header row (the first of the top 10 with at least two known column names) and map each column to a field.
 * Returns { headerRow, columns: { field -> column index }, missing: [required fields not found], ignored: [unknown header texts], rows: [{ line, cells }] }
 * where `line` is the 1-based row number in the sheet, for messages ("fila 7").
 */
export function detectColumns(table) {
  let headerRow = -1;
  let columns = {};
  for (let r = 0; r < Math.min(10, table.length); r++) {
    const found = {};
    table[r].forEach((h, c) => { const f = FIELD_OF[fold(h)]; if (f && !(f in found)) found[f] = c; });
    if (Object.keys(found).length >= 2) { headerRow = r; columns = found; break; }
  }
  if (headerRow < 0) return { headerRow: -1, columns: {}, missing: REQUIRED, ignored: [], rows: [] };
  const used = new Set(Object.values(columns));
  return {
    headerRow,
    columns,
    missing: REQUIRED.filter((f) => !(f in columns)),
    ignored: table[headerRow].map((h, c) => [String(h).trim(), c]).filter(([h, c]) => h && !used.has(c)).map(([h]) => h),
    rows: table.slice(headerRow + 1).map((cells, i) => ({ line: headerRow + 2 + i, cells })),
  };
}

const CATEGORY = {
  coin: 'coin', moneda: 'coin', monedas: 'coin', billete: 'coin', billetes: 'coin', numismatica: 'coin', monedasybilletes: 'coin', coins: 'coin', banknote: 'coin',
  card: 'card', carta: 'card', cartas: 'card', tarjeta: 'card', tarjetas: 'card', cartasytarjetas: 'card', cards: 'card',
  figure: 'figure', figura: 'figure', figuras: 'figure', juguete: 'figure', juguetes: 'figure', figurasyjuguetes: 'figure', toy: 'figure', sneakers: 'figure', zapatillas: 'figure',
  art: 'art', arte: 'art', memorabilia: 'art', antiguedad: 'art', antiguedades: 'art', arteymemorabilia: 'art', firmado: 'art',
};
const CONDITION = {
  new: 'new', nuevo: 'new', nueva: 'new', sellado: 'new', mint: 'new', sinuso: 'new',
  excellent: 'excellent', excelente: 'excellent', casinuevo: 'excellent', muybueno: 'excellent',
  good: 'good', bueno: 'good', buena: 'good', buenestado: 'good',
  fair: 'fair', regular: 'fair', usado: 'fair', desgastado: 'fair',
};
const STATUS = { available: 'Available', disponible: 'Available', reserved: 'Reserved', reservado: 'Reserved', reservada: 'Reserved', sold: 'Sold', vendido: 'Sold', vendida: 'Sold' };
const YES = new Set(['si', 'yes', 'y', 'true', '1', 'x', 'con', 'ok', 's']);
const NO = new Set(['no', 'n', 'false', '0', 'sin', '']);

/** One row of cells -> the body "Nuevo coleccionable" takes. Unknown words are passed through so the server names the field that is wrong. */
export function toPiece(cells, columns) {
  const get = (f) => (f in columns ? String(cells[columns[f]] ?? '').trim() : '');
  const out = { titleEs: get('titleEs'), titleEn: get('titleEn'), reference: get('reference'), material: get('material'), yearText: get('yearText'), priceUsd: parsePrice(get('priceUsd')) };
  const cat = get('category');
  out.category = CATEGORY[fold(cat)] || cat;
  const cond = get('condition');
  if (cond) out.condition = CONDITION[fold(cond)] || cond;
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
export function importPlan(table) {
  const d = detectColumns(table);
  const rows = d.rows
    .map(({ line, cells }) => ({ line, piece: toPiece(cells, d.columns) }))
    .filter(({ piece }) => piece.category || piece.titleEs || piece.reference || piece.priceUsd);
  return { headerRow: d.headerRow, missing: d.missing, ignored: d.ignored, rows };
}

/** A starter file for the shop: the columns in Spanish, three example rows (marked as examples), with a BOM so Excel reads the accents. */
export const TEMPLATE_CSV = '﻿Tipo,Título,Título (inglés),Referencia,Material,Peso (g),Año o época,Conservación,Certificado,Estuche,Precio,Estado\r\n'
  + 'Moneda,Ejemplo: Morgan Dollar,Example: Morgan Dollar,EJ-001,Plata .900,26.7,1921,Excelente,Sí,No,"85",Disponible\r\n'
  + 'Carta,Ejemplo: Carta de béisbol firmada,,EJ-002,Cartón,,1998,Buen estado,Sí,Sí,450,Disponible\r\n'
  + 'Figura,Ejemplo: Figura de acción en caja,,EJ-003,Plástico,,2004,Nuevo,No,Sí,"120",Disponible\r\n';
