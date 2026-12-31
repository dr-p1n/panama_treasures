// File import for the catalog: reads a CSV or an Excel (.xlsx) sheet and turns its rows into "Nueva pieza" requests.
// Pure and dependency-free (the admin has no build and no npm runtime): the .xlsx reader below is a small zip + XML reader
// built on DecompressionStream, which browsers and Node 18+ both have. Nothing here talks to the server; the server validates
// every row again, so this file only has to be forgiving about how a shop writes a spreadsheet, not safe.

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_XML_BYTES = 20 * 1024 * 1024; // what one part of an .xlsx may inflate to (a zip bomb stops here)

// ── CSV ──
/** Drop empty rows at the end only: a blank row in the middle keeps its place, so a row number in a message is the number the shop sees in its file. */
const trimEnd = (rows) => { while (rows.length && rows[rows.length - 1].every((v) => String(v).trim() === '')) rows.pop(); return rows; };

/** Rows of cells from CSV text. Handles a BOM, quotes ("" inside quotes), CRLF, and , ; or tab as the separator (Excel in Spanish writes ;). */
export function parseCsv(text) {
  let s = String(text ?? '');
  if (s.charCodeAt(0) === 0xfeff) s = s.slice(1);
  const head = s.split(/\r?\n/, 1)[0] || '';
  const sep = [',', ';', '\t'].map((c) => [c, head.split(c).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += c;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return trimEnd(rows);
}

// ── XLSX (a zip of XML parts) ──
const u16 = (b, o) => b[o] | (b[o + 1] << 8);
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const utf8 = (bytes) => new TextDecoder('utf-8').decode(bytes);

/** { name -> { method, csize, usize, offset } } from the zip's central directory. */
function zipEntries(b) {
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 22 - 65535); i--) if (u32(b, i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('not_zip');
  const count = u16(b, eocd + 10);
  let p = u32(b, eocd + 16);
  const out = {};
  for (let n = 0; n < count; n++) {
    if (u32(b, p) !== 0x02014b50) throw new Error('not_zip');
    const nameLen = u16(b, p + 28);
    const extraLen = u16(b, p + 30);
    const commentLen = u16(b, p + 32);
    const name = utf8(b.subarray(p + 46, p + 46 + nameLen));
    out[name] = { method: u16(b, p + 10), csize: u32(b, p + 20), usize: u32(b, p + 24), offset: u32(b, p + 42) };
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

async function zipRead(b, e) {
  if (e.usize > MAX_XML_BYTES) throw new Error('too_big');
  if (u32(b, e.offset) !== 0x04034b50) throw new Error('not_zip');
  const start = e.offset + 30 + u16(b, e.offset + 26) + u16(b, e.offset + 28);
  const data = b.subarray(start, start + e.csize);
  if (e.method === 0) return data;
  if (e.method !== 8) throw new Error('not_zip');
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const reader = stream.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > MAX_XML_BYTES) { await reader.cancel(); throw new Error('too_big'); }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}

const unxml = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|lt|gt|amp|quot|apos);/gi, (m, g) => {
  const k = g.toLowerCase();
  if (k === 'lt') return '<'; if (k === 'gt') return '>'; if (k === 'amp') return '&'; if (k === 'quot') return '"'; if (k === 'apos') return "'";
  const code = k[1] === 'x' ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10);
  return Number.isFinite(code) && code <= 0x10ffff ? String.fromCodePoint(code) : m;
});
/** Text of every <t> in a fragment (rich text splits a string across runs). */
const textOf = (xml) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => unxml(m[1])).join('');
const colIndex = (ref) => [...ref.replace(/\d+/g, '')].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;

/** Rows of cells from the FIRST worksheet of an .xlsx file (an ArrayBuffer or Uint8Array). Cells come back as text. */
export async function readXlsx(input) {
  const b = input instanceof Uint8Array ? input : new Uint8Array(input);
  const entries = zipEntries(b);
  const part = async (name) => (entries[name] ? utf8(await zipRead(b, entries[name])) : null);
  const workbook = await part('xl/workbook.xml');
  if (!workbook) throw new Error('not_xlsx');
  let sheetPath = 'xl/worksheets/sheet1.xml';
  const first = workbook.match(/<sheet\b[^>]*?r:id="([^"]+)"/);
  const rels = await part('xl/_rels/workbook.xml.rels');
  if (first && rels) {
    for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) {
      if (new RegExp(`\\bId="${first[1]}"`).test(m[0])) {
        const t = m[0].match(/\bTarget="([^"]+)"/)?.[1];
        if (t) sheetPath = t.startsWith('/') ? t.slice(1) : `xl/${t}`;
      }
    }
  }
  const sheet = await part(sheetPath);
  if (!sheet) throw new Error('not_xlsx');
  const sst = await part('xl/sharedStrings.xml');
  const shared = sst ? [...sst.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map((m) => textOf(m[1])) : [];

  const rows = [];
  let nextRow = 0;
  for (const rm of sheet.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const at = Number(rm[1].match(/\br="(\d+)"/)?.[1] || nextRow + 1) - 1; // rows the sheet skips stay as empty rows
    nextRow = at + 1;
    if (at >= 100000) throw new Error('too_big');
    const cells = [];
    let next = 0;
    for (const cm of (rm[2] || '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cm[1];
      const ref = attrs.match(/\br="([A-Z]+)\d+"/)?.[1];
      const col = ref ? colIndex(ref) : next;
      const type = attrs.match(/\bt="([^"]+)"/)?.[1] || 'n';
      const body = cm[2] || '';
      let value = '';
      if (type === 'inlineStr') value = textOf(body);
      else {
        const v = body.match(/<v>([\s\S]*?)<\/v>/)?.[1];
        if (v !== undefined) value = type === 's' ? (shared[Number(v)] ?? '') : unxml(v);
      }
      if (col >= 1000) throw new Error('too_big');
      cells[col] = value;
      next = col + 1;
    }
    for (let i = 0; i < cells.length; i++) if (cells[i] === undefined) cells[i] = '';
    rows[at] = cells;
  }
  for (let i = 0; i < rows.length; i++) if (rows[i] === undefined) rows[i] = [];
  return trimEnd(rows);
}

/** Rows of cells from a File or Blob: .xlsx is read as a zip, anything else as CSV text. Throws an Error with a Spanish message. */
export async function readTable(file) {
  if (file.size > MAX_FILE_BYTES) throw new Error('El archivo pesa más de 5 MB. Divídalo en partes.');
  const name = String(file.name || '').toLowerCase();
  if (/\.xls$/.test(name)) throw new Error('Los archivos .xls antiguos no se pueden leer. En Excel use Guardar como… y elija .xlsx o CSV.');
  if (/\.xlsx$/.test(name)) {
    try { return await readXlsx(await file.arrayBuffer()); } catch { throw new Error('No se pudo leer el archivo de Excel. Guárdelo de nuevo como .xlsx o CSV.'); }
  }
  return parseCsv(await file.text());
}

// ── headers and cells ──
const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
// Spanish and English names a shop might use; "caja" alone is the box (as in the legacy CSV), "tamaño de caja" is the case size.
const HEADERS = {
  brand: ['marca', 'brand'],
  model: ['modelo', 'model'],
  reference: ['referencia', 'ref', 'reference', 'refno'],
  priceUsd: ['precio', 'price', 'preciousd', 'priceusd', 'usd', 'precio$'],
  movement: ['movimiento', 'movement', 'mecanismo'],
  caseSizeMm: ['size', 'tamano', 'tamanomm', 'tamanodecaja', 'tamanodecajamm', 'casesize', 'casesizemm', 'diametro', 'mm'],
  hasBox: ['caja', 'box', 'concaja', 'conbox', 'hasbox'],
  hasPapers: ['papeles', 'papers', 'conpapeles', 'conpapers', 'haspapers'],
  status: ['estado', 'status'],
  material: ['metal', 'material'],
};
const FIELD_OF = Object.fromEntries(Object.entries(HEADERS).flatMap(([f, names]) => names.map((n) => [fold(n), f])));
export const REQUIRED = ['brand', 'model', 'priceUsd'];
export const FIELD_LABEL = { brand: 'Marca', model: 'Modelo', reference: 'Referencia', priceUsd: 'Precio', movement: 'Movimiento', caseSizeMm: 'Tamaño', hasBox: 'Caja', hasPapers: 'Papeles', status: 'Estado', material: 'Metal' };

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

/** "$1,200", "1.200", "1200.50", "USD 3 400" -> "1200" / "1200" / "1201" / "3400" (a whole-dollar string); '' when empty; the text itself when it is not a number. */
export function parsePrice(v) {
  const t = String(v ?? '').replace(/usd|us\$|\$|\s/gi, '');
  if (!t) return '';
  if (/^\d{1,3}([.,]\d{3})+$/.test(t)) return t.replace(/[.,]/g, '');         // 1,200 / 1.200 / 12,500,000: thousands separators
  if (/^\d+([.,]\d{1,2})?$/.test(t)) return String(Math.round(Number(t.replace(',', '.'))));  // 1200 / 1200.50 / 1200,5
  return String(v).trim();
}

const MOVEMENT = {
  automatic: 'Automatic', automatico: 'Automatic', auto: 'Automatic', automatica: 'Automatic',
  quartz: 'Quartz', cuarzo: 'Quartz', quarzo: 'Quartz', bateria: 'Quartz',
  mechanic: 'Mechanic', mecanico: 'Mechanic', manual: 'Mechanic', mechanical: 'Mechanic', cuerda: 'Mechanic',
};
const STATUS = { available: 'Available', disponible: 'Available', reserved: 'Reserved', reservado: 'Reserved', reservada: 'Reserved', sold: 'Sold', vendido: 'Sold', vendida: 'Sold' };
const YES = new Set(['si', 'yes', 'y', 'true', '1', 'x', 'con', 'ok', 's']);
const NO = new Set(['no', 'n', 'false', '0', 'sin', '']);

/** One row of cells -> the body "Nueva pieza" takes. Unknown words are passed through so the server names the field that is wrong. */
export function toPiece(cells, columns) {
  const get = (f) => (f in columns ? String(cells[columns[f]] ?? '').trim() : '');
  const out = { brand: get('brand'), model: get('model'), reference: get('reference'), priceUsd: parsePrice(get('priceUsd')) };
  const mov = get('movement');
  if (mov) out.movement = MOVEMENT[fold(mov)] || mov;
  const size = get('caseSizeMm').replace(/mm/i, '').trim();
  if (size) out.caseSizeMm = size.replace(',', '.');
  for (const f of ['hasBox', 'hasPapers']) {
    if (!(f in columns)) continue;
    const k = fold(get(f));
    out[f] = YES.has(k) ? true : NO.has(k) ? false : get(f);
  }
  if (get('material')) out.material = get('material');
  const st = get('status');
  if (st) out.status = STATUS[fold(st)] || st;
  return out;
}

/** Everything the screen needs from a table: { rows: [{ line, piece }], missing, ignored, headerRow }. Fully empty rows are dropped. */
export function importPlan(table) {
  const d = detectColumns(table);
  const rows = d.rows
    .map(({ line, cells }) => ({ line, piece: toPiece(cells, d.columns) }))
    .filter(({ piece }) => piece.brand || piece.model || piece.reference || piece.priceUsd);
  return { headerRow: d.headerRow, missing: d.missing, ignored: d.ignored, rows };
}

/** A starter file for the shop: the legacy CSV's columns in Spanish, two example rows, with a BOM so Excel reads the accents. */
export const TEMPLATE_CSV = '﻿Marca,Modelo,Referencia,Precio,Movimiento,Tamaño (mm),Metal,Caja,Papeles,Estado\r\n'
  + 'Rolex,Datejust,116200,"8,500",Automático,36,Acero,Sí,Sí,Disponible\r\n'
  + 'Omega,Seamaster,2531.80,3200,Cuarzo,36,Acero,No,No,Disponible\r\n';
