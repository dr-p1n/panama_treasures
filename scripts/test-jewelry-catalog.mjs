// Gate for the public jewelry and gems catalog (pure logic): what is listed, order, related pieces, price bands, the file
// (formula-safe, dated, BOM, CRLF), and that the shipped data holds only real rows.
//   node --test scripts/test-jewelry-catalog.mjs        # npm run test:jewelry-catalog
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO } from './content-modules.mjs';
import { materialGroup, MATERIAL_GROUPS, MATERIAL_LABEL, catalogDate, catalogJewelry, csvCell as jewelryCell, inBand, isListed, jewelryCsv, jewelryFileName, relatedJewelry, sortPieces } from '../src/lib/jewelry-catalog.ts';
import { csvCell } from '../src/lib/catalog-export.ts';
import { parseCsv } from '../src/lib/csv.ts';

const piece = (over = {}) => ({
  id: 'pj-001', slug: 'ring-anillo', category: 'ring', titleEs: 'Anillo', titleEn: 'Ring', reference: 'R-1', material: 'Oro 18k', weightG: 3.2, stones: '',
  hasCertificate: false, hasBox: true, status: 'Available', priceUsd: 1000, image: '', ...over,
});

test('A: the catalog lists Available and Reserved, not Sold; only Available has a page; order is category, title, reference', () => {
  const all = [
    piece({ id: '3', slug: 'c', category: 'necklace', titleEs: 'Collar' }),
    piece({ id: '2', slug: 'b', status: 'Sold' }),
    piece({ id: '1', slug: 'a', titleEs: 'Argolla' }),
    piece({ id: '4', slug: 'd', titleEs: 'Argolla', reference: 'A-0', status: 'Reserved' }),
    piece({ id: '5', slug: 'e', category: 'gem', titleEs: 'Esmeralda' }),
  ];
  assert.deepEqual(catalogJewelry(all).map((p) => p.id), ['4', '1', '3', '5']);
  assert.deepEqual(all.filter(isListed).map((p) => p.id), ['3', '1', '5']);
  assert.deepEqual(sortPieces(all).map((p) => p.id), ['2', '4', '1', '3', '5']);
});

test('B: related pieces are the same category, listed, never the piece itself', () => {
  const all = [piece({ slug: 'a' }), piece({ id: '2', slug: 'b' }), piece({ id: '3', slug: 'c', category: 'gem' }), piece({ id: '4', slug: 'd', status: 'Reserved' }), piece({ id: '5', slug: 'e', titleEs: 'Zeta' })];
  assert.deepEqual(relatedJewelry(all, all[0], 5).map((p) => p.slug), ['b', 'e']);
  assert.deepEqual(relatedJewelry(all, all[0], 1).map((p) => p.slug), ['b']);
});

test('C: price bands', () => {
  assert.ok(inBand(499, 'under500') && !inBand(500, 'under500'));
  assert.ok(inBand(500, '500-1499') && inBand(1499, '500-1499') && !inBand(1500, '500-1499'));
  assert.ok(inBand(1500, '1500-4999') && !inBand(5000, '1500-4999') && inBand(5000, '5000+'));
  assert.ok(inBand(1, 'All'));
});

test('D: the file: header, date column, BOM, CRLF, a link only for a listed piece, formula cells neutralised', () => {
  const csv = jewelryCsv([piece({ titleEn: '=HYPERLINK("x")', stones: 'a "b", c' }), piece({ id: '2', slug: 'r', status: 'Reserved', hasCertificate: true })], 'en', '2026-11-24');
  assert.ok(csv.startsWith('﻿Type,Piece,'));
  assert.ok(csv.endsWith('\r\n'));
  const rows = parseCsv(csv.replace(/^﻿/, ''));
  assert.equal(rows.length, 3);
  assert.equal(rows[1][1], "'=HYPERLINK(\"x\")");
  assert.equal(rows[1][5], 'a "b", c');
});

test('E: the file in Spanish carries the Spanish title and the listed link; the name and date are fixed', () => {
  const rows = parseCsv(jewelryCsv([piece({ titleEs: '=1+1' }), piece({ id: '2', slug: 'r', status: 'Reserved' })], 'es', '2026-11-24').replace(/^﻿/, ''));
  assert.equal(rows[1][1], "'=1+1");
  assert.equal(rows[1][10], 'https://panamatreasures.com/jewelry/ring-anillo');
  assert.equal(rows[2][10], '');
  assert.equal(rows[1][11], '2026-11-24');
  assert.equal(jewelryFileName('es', '2026-11-24'), 'panama-treasures-joyas-y-gemas-2026-11-24.csv');
  assert.equal(catalogDate(new Date('2026-11-24T03:00:00Z')), '2026-11-24');
});

test('F: the cell guard answers exactly like the watch catalog\'s', () => {
  for (const v of ['plain', '=1+1', '+5', '-3', '@x', '\tx', '\rx', 'a,b', 'a"b', 'a\nb', 12, 0, '']) assert.equal(jewelryCell(v), csvCell(v));
});

test('G: the shipped data holds only real rows (empty until the shop loads pieces) and its count file agrees', () => {
  const data = JSON.parse(readFileSync(join(REPO, 'src/data/jewelry.json'), 'utf8'));
  const count = JSON.parse(readFileSync(join(REPO, 'src/data/jewelry-count.json'), 'utf8'));
  assert.ok(Array.isArray(data));
  assert.equal(data.filter((p) => /demo|placeholder|sample|prueba/i.test(`${p.id} ${p.slug} ${p.titleEs}`)).length, 0);
  assert.equal(count.listed, data.filter((p) => p.status === 'Available').length);
});

test('F: material families: the shop\'s free text maps to Oro / Platino / Plata / otro; no material means no family', () => {
  for (const m of ['Oro 18k', 'oro blanco 14k', 'ORO ROSA', 'Gold 18k', '18k oro']) assert.equal(materialGroup(m), 'gold', m);
  for (const m of ['Platino', 'Platinum 950']) assert.equal(materialGroup(m), 'platinum', m);
  for (const m of ['Plata 925', 'Silver']) assert.equal(materialGroup(m), 'silver', m);
  for (const m of ['Titanio', 'Acero']) assert.equal(materialGroup(m), 'other', m);
  for (const m of ['', '   ']) assert.equal(materialGroup(m), null, JSON.stringify(m));
  assert.equal(materialGroup('Dorado'), 'other', 'a word that merely contains "oro"-like letters is not gold');
  assert.deepEqual(MATERIAL_GROUPS.filter((g) => !MATERIAL_LABEL.es[g] || !MATERIAL_LABEL.en[g]), [], 'every family has a Spanish and an English label');
});

test('the piece page prerenders a placeholder when nothing is listed (Cloudflare Pages refuses an empty dynamic route)', () => {
  // The second catalog is empty until its photos exist. With no params the route is not prerendered and the next-on-pages build
  // fails ("not configured to run with the Edge Runtime"), as /campaigns/[slug] did before its placeholder.
  const src = readFileSync(join(REPO, 'src/app/jewelry/[slug]/page.tsx'), 'utf8');
  assert.match(src, /const NO_PIECE = '__none__'/);
  assert.match(src, /listedJewelry\.length \? listedJewelry\.map\(\(p\) => \(\{ slug: p\.slug \}\)\) : \[\{ slug: NO_PIECE \}\]/);
  assert.match(src, /dynamicParams = false/);
});
