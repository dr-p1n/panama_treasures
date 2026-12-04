// Gate for the public catalog file: what is listed, that a cell can never run as a formula, that the file carries the date,
// and that it round-trips through the project's own CSV reader.
//   A  sold pieces are left out, order is stable; B  formula cells are neutralised, quotes survive;
//   C  header, date column, BOM, CRLF, one row per piece; D  the real catalog exports and parses back to the same count.
//
//   node --test scripts/test-catalog-export.mjs        # npm run test:catalog-export
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO } from './content-modules.mjs';
import { catalogCsv, catalogDate, catalogFileName, catalogPieces, csvCell } from '../src/lib/catalog-export.ts';
import { parseCsv } from '../src/lib/csv.ts';

const piece = (over = {}) => ({
  id: 'pt-9', slug: 'rolex-test-1', brand: 'Rolex', model: 'Datejust', reference: '116200', movement: 'Automatic', caseSizeMm: 36,
  priceUsd: 5000, hasBox: true, hasPapers: false, images: ['/x.png'], status: 'Available', ...over,
});

test('A: a sold piece is not listed; the order is brand, model, reference', () => {
  const out = catalogPieces([
    piece({ id: '3', brand: 'Tudor', model: 'Style' }),
    piece({ id: '2', brand: 'Rolex', model: 'Yachtmaster', status: 'Sold' }),
    piece({ id: '1', brand: 'Rolex', model: 'Datejust' }),
    piece({ id: '4', brand: 'Rolex', model: 'Datejust', reference: '100', status: 'Reserved' }),
  ]);
  assert.deepEqual(out.map((p) => p.id), ['4', '1', '3']);
});

test('B: a cell that starts like a formula stays text; commas and quotes are quoted', () => {
  assert.equal(csvCell('=SUM(A1)'), "'=SUM(A1)");
  assert.equal(csvCell('+1'), "'+1");
  assert.equal(csvCell('-2'), "'-2");
  assert.equal(csvCell('@x'), "'@x");
  assert.equal(csvCell('a,b'), '"a,b"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell(5000), '5000');
  const text = catalogCsv([piece({ model: '=HYPERLINK("http://x")' })], 'en', '2026-11-18');
  const row = parseCsv(text.replace('﻿', ''))[1];
  assert.equal(row[1], `'=HYPERLINK("http://x")`);
});

test('C: BOM, CRLF, header, one row per piece, the date on every row and in the name', () => {
  const text = catalogCsv([piece(), piece({ id: '8', slug: 'b', hasBox: false })], 'es', '2026-11-18');
  assert.ok(text.startsWith('﻿Marca,Modelo'));
  assert.ok(text.endsWith('\r\n'));
  const rows = parseCsv(text.replace('﻿', ''));
  assert.equal(rows.length, 3);
  assert.equal(rows[0].length, rows[1].length);
  assert.equal(rows[1].at(-1), '2026-11-18');
  assert.equal(rows[1][7], 'Sí');
  assert.equal(rows[2][7], 'No');
  assert.equal(rows[1][11], 'https://panamatreasures.com/product/rolex-test-1');
  assert.equal(catalogFileName('es', '2026-11-18'), 'panama-treasures-catalogo-2026-11-18.csv');
  assert.equal(catalogFileName('en', '2026-11-18'), 'panama-treasures-catalog-2026-11-18.csv');
  assert.equal(catalogDate(new Date('2026-11-18T23:59:00Z')), '2026-11-18');
});

test('E: only a piece for sale carries a /product/ link; a Reserved one (no page, it 404s) leaves the cell empty', () => {
  const text = catalogCsv([piece(), piece({ id: '5', slug: 'held', status: 'Reserved' })], 'en', '2026-11-18');
  const rows = parseCsv(text.replace('\ufeff', ''));
  assert.equal(rows[1][11], 'https://panamatreasures.com/product/rolex-test-1');
  assert.equal(rows[2][11], '');
  assert.ok(!text.includes('/product/held'));
});

test('D: the real catalog exports, parses back, and lists no sold piece', () => {
  const all = JSON.parse(readFileSync(join(REPO, 'src/data/watches.json'), 'utf8'));
  const pieces = catalogPieces(all);
  for (const lang of ['es', 'en']) {
    const rows = parseCsv(catalogCsv(pieces, lang, '2026-11-18').replace('﻿', ''));
    assert.equal(rows.length, pieces.length + 1);
    for (const r of rows) assert.equal(r.length, rows[0].length);
  }
  assert.ok(pieces.every((p) => p.status !== 'Sold'));
});
