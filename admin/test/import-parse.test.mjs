// CSV and Excel import: the file reader and the column / cell rules. The .xlsx fixtures are built here byte by byte
// (a stored or deflated zip of XML parts), so the reader is tested against the real format without a spreadsheet library.
import test from 'node:test';
import assert from 'node:assert/strict';
import { crc32, deflateRawSync } from 'node:zlib';
import { TEMPLATE_CSV, detectColumns, importPlan, parseCsv, parsePrice, readTable, readXlsx, toPiece } from '../public/admin/import-parse.js';
import { parseNewItem } from '../src/lib/inventory.js';

/** A minimal zip: entries [{ name, data: string, deflate }]. */
function zip(entries) {
  const enc = new TextEncoder();
  const parts = [];
  const central = [];
  let offset = 0;
  const u16 = (n) => Uint8Array.of(n & 255, (n >> 8) & 255);
  const u32 = (n) => Uint8Array.of(n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255);
  for (const e of entries) {
    const name = enc.encode(e.name);
    const raw = enc.encode(e.data);
    const body = e.deflate === false ? raw : deflateRawSync(raw);
    const method = e.deflate === false ? 0 : 8;
    const crc = crc32(raw);
    const local = [u32(0x04034b50), u16(20), u16(0), u16(method), u16(0), u16(0), u32(crc), u32(body.length), u32(raw.length), u16(name.length), u16(0), name, body];
    central.push([u32(0x02014b50), u16(20), u16(20), u16(0), u16(method), u16(0), u16(0), u32(crc), u32(body.length), u32(raw.length), u16(name.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(offset), name]);
    for (const p of local) { parts.push(p); offset += p.length; }
  }
  const cdStart = offset;
  for (const c of central) for (const p of c) { parts.push(p); offset += p.length; }
  parts.push(u32(0x06054b50), u16(0), u16(0), u16(entries.length), u16(entries.length), u32(offset - cdStart), u32(cdStart), u16(0));
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
/** An .xlsx whose first sheet holds `rows` (strings via sharedStrings, numbers as numbers, null = empty cell). */
function xlsx(rows, { shared = true, deflate = true } = {}) {
  const strings = [];
  const col = (i) => String.fromCharCode(65 + i);
  const sheetRows = rows.map((r, ri) => `<row r="${ri + 1}">${r.map((v, ci) => {
    if (v === null) return '';
    const ref = `${col(ci)}${ri + 1}`;
    if (typeof v === 'number') return `<c r="${ref}"><v>${v}</v></c>`;
    if (!shared) return `<c r="${ref}" t="inlineStr"><is><t>${esc(v)}</t></is></c>`;
    strings.push(v);
    return `<c r="${ref}" t="s"><v>${strings.length - 1}</v></c>`;
  }).join('')}</row>`).join('');
  return zip([
    { name: '[Content_Types].xml', data: '<Types/>', deflate },
    { name: 'xl/workbook.xml', data: '<workbook><sheets><sheet name="Relojes" sheetId="1" r:id="rId7"/></sheets></workbook>', deflate },
    { name: 'xl/_rels/workbook.xml.rels', data: '<Relationships><Relationship Id="rId7" Type="x" Target="worksheets/sheet9.xml"/></Relationships>', deflate },
    { name: 'xl/worksheets/sheet9.xml', data: `<worksheet><sheetData>${sheetRows}</sheetData></worksheet>`, deflate },
    ...(shared ? [{ name: 'xl/sharedStrings.xml', data: `<sst>${strings.map((s) => `<si><t>${esc(s)}</t></si>`).join('')}</sst>`, deflate }] : []),
  ]);
}

test('parseCsv: quotes, doubled quotes, CRLF, BOM, blank lines, and the separator Excel in Spanish uses', () => {
  assert.deepEqual(parseCsv('﻿a,b\r\n"x, y","say ""hi"""\r\n\r\n1,2'), [['a', 'b'], ['x, y', 'say "hi"'], [''], ['1', '2']]);
  assert.deepEqual(parseCsv('Marca;Precio\nRolex;1.200,50\n'), [['Marca', 'Precio'], ['Rolex', '1.200,50']]);
  assert.deepEqual(parseCsv('a\tb\n1\t2'), [['a', 'b'], ['1', '2']]);
  assert.deepEqual(parseCsv('a,b\n"line\nbreak",2'), [['a', 'b'], ['line\nbreak', '2']]);
  assert.deepEqual(parseCsv(''), []);
  assert.deepEqual(parseCsv('a,b\n1,2\n\n\n'), [['a', 'b'], ['1', '2']], 'blank rows at the end are dropped');
});

test('parsePrice: thousands separators either way, decimals rounded, junk left for the server to name', () => {
  for (const [input, want] of [['$1,200', '1200'], ['1.200', '1200'], ['12,500,000', '12500000'], ['USD 3 400', '3400'], ['1200.50', '1201'], ['1200,5', '1201'], ['950', '950'], ['', ''], ['  ', '']]) {
    assert.equal(parsePrice(input), want, input);
  }
  assert.equal(parsePrice('consultar'), 'consultar');
});

test('toPiece: Spanish and English words become the values the server takes', () => {
  const columns = { brand: 0, model: 1, reference: 2, priceUsd: 3, movement: 4, caseSizeMm: 5, hasBox: 6, hasPapers: 7, status: 8 };
  assert.deepEqual(toPiece(['Rolex', 'Datejust', '116200', '$8,500', 'Automático', '36,5 mm', 'Sí', 'no', 'Vendido'], columns),
    { brand: 'Rolex', model: 'Datejust', reference: '116200', priceUsd: '8500', movement: 'Automatic', caseSizeMm: '36.5', hasBox: true, hasPapers: false, status: 'Sold' });
  assert.equal(toPiece(['a', 'b', '', '10', 'Cuarzo', '', 'X', '1', ''], columns).movement, 'Quartz');
  assert.equal(toPiece(['a', 'b', '', '10', 'Manual', '', '', '', ''], columns).movement, 'Mechanic');
  assert.equal(toPiece(['a', 'b', '', '10', 'steam', '', 'quizá', '', ''], columns).movement, 'steam', 'unknown words go through so the server can name the field');
  assert.equal(toPiece(['a', 'b', '', '10', '', '', 'quizá', '', ''], columns).hasBox, 'quizá');
  assert.equal('movement' in toPiece(['a', 'b', '', '10', '', '', '', '', ''], columns), false, 'empty means "use the default"');
});

test('detectColumns: finds the header row under a title, folds accents and case, reports what is missing and what is ignored', () => {
  const table = [['Inventario mayo'], ['MARCA', 'Modelo', 'Ref.', 'Precio USD', 'Notas', 'Tamaño de caja'], ['Rolex', 'Datejust', '1', '9000', 'x', '36']];
  const d = detectColumns(table);
  assert.equal(d.headerRow, 1);
  assert.deepEqual(d.columns, { brand: 0, model: 1, reference: 2, priceUsd: 3, caseSizeMm: 5 });
  assert.deepEqual(d.missing, []);
  assert.deepEqual(d.ignored, ['Notas']);
  assert.deepEqual(d.rows.map((r) => r.line), [3]);
  assert.deepEqual(detectColumns([['Marca', 'Modelo'], ['a', 'b']]).missing, ['priceUsd']);
  assert.equal(detectColumns([['foo', 'bar'], ['1', '2']]).headerRow, -1);
  // "Caja" alone is the box, "Tamaño de caja" is the size (the legacy CSV and the admin both use the words that way)
  assert.deepEqual(detectColumns([['Marca', 'Caja', 'Papeles']]).columns, { brand: 0, hasBox: 1, hasPapers: 2 });
});

test('the legacy catalog CSV columns (Marca, Referencia, Modelo, Size, Movement, Caja, Papeles, Precio) import as they are', () => {
  const csv = 'Marca,Referencia,Modelo,Size,Movement,Caja,Papeles,Precio\nOmega,2531.80,Seamaster,36,Quartz,Si,No,$3200\n,,,,,,,\nTAG Heuer,WAY111A,Carrera,41,Automatic,No,No,"1,950"\n';
  const plan = importPlan(parseCsv(csv));
  assert.deepEqual(plan.missing, []);
  assert.equal(plan.rows.length, 2, 'the empty line is not a piece');
  assert.deepEqual(plan.rows.map((r) => r.line), [2, 4], 'a blank row keeps its place: lines are the numbers in the shop\'s file, for "fila 4" messages');
  assert.deepEqual(plan.rows[1].piece, { brand: 'TAG Heuer', model: 'Carrera', reference: 'WAY111A', priceUsd: '1950', movement: 'Automatic', caseSizeMm: '41', hasBox: false, hasPapers: false });
  // and the server accepts what the importer produced
  for (const r of plan.rows) assert.ok(parseNewItem(r.piece, 'editor').d, JSON.stringify(r.piece));
});

test('the downloadable template imports cleanly through the same path', () => {
  const plan = importPlan(parseCsv(TEMPLATE_CSV));
  assert.deepEqual(plan.missing, []);
  assert.equal(plan.rows.length, 2);
  for (const r of plan.rows) assert.ok(parseNewItem(r.piece, 'editor').d, JSON.stringify(r.piece));
  assert.equal(plan.rows[0].piece.priceUsd, '8500');
  assert.equal(plan.rows[0].piece.hasBox, true);
});

test('readXlsx: first sheet by its relationship, shared strings, numbers, gaps, inline strings, entities', async () => {
  const rows = [['Marca', 'Modelo', 'Precio', 'Caja'], ['Rolex', 'Day & Date <18k>', 9000, 'Sí'], ['Omega', null, 3200.5, 'No']];
  for (const opts of [{}, { shared: false }, { deflate: false }]) {
    const got = await readXlsx(xlsx(rows, opts));
    assert.deepEqual(got, [['Marca', 'Modelo', 'Precio', 'Caja'], ['Rolex', 'Day & Date <18k>', '9000', 'Sí'], ['Omega', '', '3200.5', 'No']], JSON.stringify(opts));
  }
  const plan = importPlan(await readXlsx(xlsx(rows)));
  assert.equal(plan.rows[1].piece.priceUsd, '3201');
});

test('readXlsx: rich-text strings, self-closing rows and cells skipped by column letter', async () => {
  const sheet = '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row><row r="2"/><row r="3"><c r="B3"><v>7</v></c></row></sheetData></worksheet>';
  const sst = '<sst><si><r><t>Mar</t></r><r><t>ca</t></r></si><si><t xml:space="preserve"> Precio </t></si></sst>';
  const bytes = zip([
    { name: 'xl/workbook.xml', data: '<workbook><sheets><sheet name="a" r:id="rId1"/></sheets></workbook>' },
    { name: 'xl/_rels/workbook.xml.rels', data: '<Relationships><Relationship Id="rId1" Type="x" Target="worksheets/sheet1.xml"/></Relationships>' },
    { name: 'xl/worksheets/sheet1.xml', data: sheet },
    { name: 'xl/sharedStrings.xml', data: sst },
  ]);
  assert.deepEqual(await readXlsx(bytes), [['Marca', '', ' Precio '], [], ['', '7']], 'a skipped row keeps its number');
});

test('readXlsx and readTable refuse what they cannot read, in Spanish', async () => {
  await assert.rejects(readXlsx(new Uint8Array(100)), /not_zip/);
  await assert.rejects(readXlsx(zip([{ name: 'hello.txt', data: 'hi' }])), /not_xlsx/);
  const file = (name, data) => ({ name, size: data.length, arrayBuffer: async () => data.buffer.slice(data.byteOffset, data.byteOffset + data.length), text: async () => new TextDecoder().decode(data) });
  await assert.rejects(readTable(file('viejo.xls', new Uint8Array(10))), /\.xls antiguos/);
  await assert.rejects(readTable(file('roto.xlsx', new Uint8Array(100))), /No se pudo leer el archivo de Excel/);
  await assert.rejects(readTable({ name: 'x.csv', size: 6 * 1024 * 1024 }), /más de 5 MB/);
  assert.deepEqual(await readTable(file('a.csv', new TextEncoder().encode('Marca,Modelo\nA,B'))), [['Marca', 'Modelo'], ['A', 'B']]);
  assert.deepEqual((await readTable(file('a.xlsx', xlsx([['Marca', 'Modelo'], ['A', 'B']])))).length, 2);
});

test('a zip bomb stops at the inflate cap instead of filling memory', async () => {
  const huge = 'x'.repeat(21 * 1024 * 1024);
  const bytes = zip([
    { name: 'xl/workbook.xml', data: '<workbook><sheets><sheet name="a" r:id="rId1"/></sheets></workbook>' },
    { name: 'xl/_rels/workbook.xml.rels', data: '<Relationships><Relationship Id="rId1" Type="x" Target="worksheets/sheet1.xml"/></Relationships>' },
    { name: 'xl/worksheets/sheet1.xml', data: huge },
  ]);
  await assert.rejects(readXlsx(bytes), /too_big/);
});
