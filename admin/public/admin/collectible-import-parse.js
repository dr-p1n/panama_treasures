// File import for collectibles: turns the rows of a CSV or Excel sheet into "Nueva moneda, billete o medalla" requests.
// Pure and dependency-free, like jewelry-import-parse.js, whose file readers it reuses (`readTable`, CSV or .xlsx) and `parsePrice`.
// Only the columns, the words a shop writes in them and the starter file are different. Nothing here talks to the server; the
// server validates every row again, so this file only has to be forgiving about how a shop writes a spreadsheet, not safe.
import { parsePrice } from './import-parse.js';
import { parseWeight } from './jewelry-import-parse.js';

export { MAX_FILE_BYTES, readTable } from './import-parse.js';

const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');

// Spanish and English names a shop might use for each column. "Título" alone is the Spanish title; the English one says "inglés".
const HEADERS = {
  category: ['tipo', 'categoria', 'category', 'type', 'clase'],
  titleEs: ['titulo', 'tituloes', 'tituloespanol', 'nombre', 'descripcion', 'title', 'titlees', 'pieza'],
  titleEn: ['tituloingles', 'tituloen', 'titleen', 'titleenglish', 'english', 'ingles'],
  issuerCountry: ['pais', 'paisdeorigen', 'origen', 'country', 'emisor', 'paisemisor'],
  denomination: ['denominacion', 'valor', 'denomination', 'valornominal'],
  year: ['ano', 'year', 'fecha', 'anio', 'epoca'],
  mintMark: ['ceca', 'marcadececa', 'mint', 'mintmark', 'marca'],
  catalogRef: ['catalogo', 'ndecatalogo', 'nodecatalogo', 'numerodecatalogo', 'km', 'catalog', 'catalogref', 'referencia', 'ref'],
  material: ['metal', 'material', 'materiales'],
  fineness: ['pureza', 'ley', 'fineness', 'fino', 'finura'],
  weightG: ['peso', 'pesog', 'pesogramos', 'gramos', 'weight', 'weightg'],
  diameterMm: ['diametro', 'diametromm', 'diameter', 'mm'],
  grader: ['graduador', 'graduadopor', 'quienlagraduo', 'grader', 'certificadora', 'casagraduadora'],
  grade: ['grado', 'grade', 'calificacion'],
  certNumber: ['ndecertificado', 'nodecertificado', 'numerodecertificado', 'numcertificado', 'certificado', 'cert', 'certnumber', 'ncertificado', 'numerocertificado'],
  internalCode: ['codigo', 'codigointerno', 'internalcode', 'sku', 'codigodelatienda', 'codigotienda'],
  priceUsd: ['precio', 'price', 'preciousd', 'priceusd', 'usd', 'precio$'],
  status: ['estado', 'status'],
};
const FIELD_OF = Object.fromEntries(Object.entries(HEADERS).flatMap(([f, names]) => names.map((n) => [fold(n), f])));
/** The columns every piece needs (the server asks for the same). Tipo is not here: the screen's own choice fills it when the sheet has no such column. */
export const REQUIRED = ['titleEs', 'issuerCountry', 'year', 'material', 'weightG', 'priceUsd'];
export const FIELD_LABEL = {
  category: 'Tipo', titleEs: 'Título', titleEn: 'Título (inglés)', issuerCountry: 'País', denomination: 'Denominación', year: 'Año', mintMark: 'Marca de ceca',
  catalogRef: 'N.º de catálogo', material: 'Metal', fineness: 'Pureza', weightG: 'Peso (g)', diameterMm: 'Diámetro (mm)', grader: 'Quién la graduó', grade: 'Grado',
  certNumber: 'N.º de certificado', internalCode: 'Código interno', priceUsd: 'Precio', status: 'Estado',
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
  coin: 'coin', moneda: 'coin', monedas: 'coin',
  banknote: 'banknote', billete: 'banknote', billetes: 'banknote', papelmoneda: 'banknote',
  medal: 'medal', medalla: 'medal', medallas: 'medal',
};
const COUNTRY = {
  panama: 'PA', pa: 'PA', estadosunidos: 'US', eeuu: 'US', usa: 'US', us: 'US', unitedstates: 'US', colombia: 'CO', costarica: 'CR', mexico: 'MX', espana: 'ES', canada: 'CA',
  francia: 'FR', alemania: 'DE', reinounido: 'GB', inglaterra: 'GB', granbretana: 'GB', uk: 'GB', peru: 'PE', chile: 'CL', argentina: 'AR', brasil: 'BR', cuba: 'CU',
  italia: 'IT', suiza: 'CH', china: 'CN', japon: 'JP', australia: 'AU', sudafrica: 'ZA',
};
const GRADER = { none: 'none', ninguno: 'none', ninguna: 'none', sin: 'none', singrado: 'none', sincertificado: 'none', no: 'none', pcgs: 'PCGS', ngc: 'NGC', pmg: 'PMG', otro: 'other', otra: 'other', other: 'other' };
const STATUS = { available: 'Available', disponible: 'Available', reserved: 'Reserved', reservado: 'Reserved', reservada: 'Reserved', sold: 'Sold', vendido: 'Sold', vendida: 'Sold' };

/** "ms63" / "MS-63" / "ms 63" -> "MS 63"; anything else is passed through for the server to refuse by name. */
export function parseGrade(v) {
  const t = String(v ?? '').trim();
  const m = /^([A-Za-z]{1,2})[\s_-]*(\d{1,2})$/.exec(t);
  return m ? `${m[1].toUpperCase()} ${m[2]}` : t;
}

/** ".900" / "0.925" / "900" / "925‰" -> "900" / "925" (thousandths); the text itself when it is not a number. */
export function parseFineness(v) {
  const t = String(v ?? '').replace(/[‰\s]/g, '').replace(',', '.');
  if (!t) return '';
  if (/^0?\.\d{1,3}$/.test(t)) return String(Math.round(Number(t) * 1000));
  if (/^\d{3}$/.test(t)) return t;
  if (/^\d{1,3}(\.\d+)?%$/.test(t)) return String(Math.round(parseFloat(t) * 10));
  return String(v).trim();
}

/** "38,1 mm" -> "38.1". */
export function parseDiameter(v) {
  const t = String(v ?? '').replace(/mm/gi, '').replace(/\s/g, '');
  if (!t) return '';
  return /^\d+([.,]\d+)?$/.test(t) ? t.replace(',', '.') : String(v).trim();
}

/** A cell that Excel may hand over as "1001.0" or 1001: a certificate or code is text, so a trailing ".0" goes. */
const code = (v) => String(v ?? '').trim().replace(/^(\d+)\.0+$/, '$1');

/** One row of cells -> the body "Nueva moneda..." takes. Unknown words are passed through so the server names the field that is wrong. */
export function toPiece(cells, columns, defaultCategory = 'coin') {
  const get = (f) => (f in columns ? String(cells[columns[f]] ?? '').trim() : '');
  const out = {
    titleEs: get('titleEs'), titleEn: get('titleEn'), denomination: get('denomination'), year: get('year').replace(/\.0+$/, ''), mintMark: get('mintMark'), catalogRef: get('catalogRef'),
    material: get('material'), priceUsd: parsePrice(get('priceUsd')), certNumber: code(get('certNumber')), internalCode: code(get('internalCode')),
  };
  const cat = get('category');
  out.category = !cat ? defaultCategory : (CATEGORY[fold(cat)] || cat);
  const country = get('issuerCountry');
  out.issuerCountry = COUNTRY[fold(country)] || country;
  const w = parseWeight(get('weightG')); if (w) out.weightG = w;
  const d = parseDiameter(get('diameterMm')); if (d) out.diameterMm = d;
  const f = parseFineness(get('fineness')); if (f) out.fineness = f;
  const g = get('grader');
  out.grader = g ? (GRADER[fold(g)] || g) : (out.certNumber ? 'other' : 'none');
  const grade = parseGrade(get('grade')); if (grade) out.grade = grade;
  const st = get('status');
  if (st) out.status = STATUS[fold(st)] || st;
  return out;
}

/** Everything the screen needs from a table: { rows: [{ line, piece }], missing, ignored, headerRow }. Fully empty rows are dropped. */
export function importPlan(table, defaultCategory = 'coin') {
  const d = detectColumns(table);
  const rows = d.rows
    .map(({ line, cells }) => ({ line, piece: toPiece(cells, d.columns, defaultCategory) }))
    .filter(({ piece }) => piece.titleEs || piece.year || piece.priceUsd || piece.internalCode || piece.certNumber);
  return { headerRow: d.headerRow, missing: d.missing, ignored: d.ignored, rows };
}

/** A starter file for the shop: the columns in Spanish, three example rows (marked as examples), with a BOM so Excel reads the accents. */
export const TEMPLATE_CSV = '\ufeffTipo,Título,País,Denominación,Año,Ceca,N.º de catálogo,Metal,Pureza,Peso (g),Diámetro (mm),Quién la graduó,Grado,N.º de certificado,Código interno,Precio,Estado\r\n'
  + 'Moneda,Ejemplo: Balboa 1931,PA,1 balboa,1931,,KM 14,Plata,.900,20,38.1,NGC,MS 63,1001,M-0001,"800",Disponible\r\n'
  + 'Moneda,Ejemplo: Onza de plata,US,1 onza,2019,,,Plata,.999,31.1,,Sin certificado,,,M-0002,38,Disponible\r\n'
  + 'Medalla,Ejemplo: Medalla del Canal,US,,1914,,,Bronce,,45,51,Sin certificado,,,,65,Disponible\r\n';
