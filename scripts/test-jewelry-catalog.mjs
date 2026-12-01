// Gate for the public jewelry and gems catalog (pure logic): what is listed, order, related pieces, price bands, the file
// (formula-safe, dated, BOM, CRLF), and that the shipped data holds only real rows.
//   node --test scripts/test-jewelry-catalog.mjs        # npm run test:jewelry-catalog
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO } from './content-modules.mjs';
import { materialGroup, MATERIAL_GROUPS, MATERIAL_LABEL, catalogDate, catalogJewelry, csvCell as jewelryCell, inBand, isListed, jewelryCsv, jewelryFileName, relatedJewelry, sortPieces, purityOf, comparePurity, stoneTypes, stoneCarats, inCaratBand, inGramBand, applyFilters, filterOptions, NO_FILTERS } from '../src/lib/jewelry-catalog.ts';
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

test('I: purity is read from the material text; gold fineness shows as its karat; nothing is guessed', () => {
  assert.equal(purityOf('Oro 18k'), '18k');
  assert.equal(purityOf('Oro blanco 14 kt'), '14k');
  assert.equal(purityOf('Gold 24K'), '24k');
  assert.equal(purityOf('Oro 750'), '18k');
  assert.equal(purityOf('Plata 925'), '925');
  assert.equal(purityOf('Platino 950'), '950');
  for (const m of ['', 'Oro', 'Platino', 'Acero', 'Oro 7k', 'Oro 30k']) assert.equal(purityOf(m), null, m);
  assert.deepEqual(['925', '14k', '18k', '950', '24k'].sort(comparePurity), ['24k', '18k', '14k', '950', '925']);
});

test('J: stone type and carats come from the stone text (a loose gem falls back to its title); an unknown stone is "other"', () => {
  const g = (over) => piece({ stones: '', ...over });
  assert.deepEqual(stoneTypes(g({ stones: 'Diamante 0.50 ct' })), ['diamond']);
  assert.deepEqual(stoneTypes(g({ stones: 'Diamantes 0,30 ct; Zafiro 1,2 ct' })), ['diamond', 'sapphire']);
  assert.deepEqual(stoneTypes(g({ stones: 'Rubí' })), ['ruby']);
  assert.deepEqual(stoneTypes(g({ stones: 'Moissanita 1 ct' })), ['other']);
  assert.deepEqual(stoneTypes(g({})), []);
  assert.deepEqual(stoneTypes(g({ category: 'gem', titleEs: 'Esmeralda colombiana 1.2 ct', titleEn: 'Colombian emerald' })), ['emerald']);
  assert.deepEqual(stoneTypes(g({ category: 'ring', titleEs: 'Anillo de esmeralda' })), [], 'a ring with no stone text does not borrow its title');
  assert.equal(stoneCarats(g({ stones: 'Diamantes 0,30 ct; Zafiro 1,2 ct' })), 1.5);
  assert.equal(stoneCarats(g({ stones: 'Diamante 0.50 ct' })), 0.5);
  assert.equal(stoneCarats(g({ stones: 'Perlas' })), 0);
  assert.equal(stoneCarats(g({ category: 'gem', titleEs: 'Esmeralda 1.2 ct', titleEn: '' })), 1.2);
});

test('K: carat and gram bands include the lower edge, exclude the upper, and never match an unknown (0)', () => {
  assert.ok(inCaratBand(0.49, 'under0.5') && !inCaratBand(0.5, 'under0.5') && inCaratBand(0.5, '0.5-0.99') && inCaratBand(0.99, '0.5-0.99'));
  assert.ok(inCaratBand(1, '1-1.99') && !inCaratBand(2, '1-1.99') && inCaratBand(2, '2+'));
  assert.ok(!inCaratBand(0, 'under0.5') && !inCaratBand(0, '2+') && inCaratBand(0, 'All'));
  assert.ok(inGramBand(4.9, 'under5') && inGramBand(5, '5-14.9') && inGramBand(14.9, '5-14.9') && inGramBand(15, '15-29.9') && inGramBand(30, '30+'));
  assert.ok(!inGramBand(0, 'under5') && !inGramBand(0, '30+') && inGramBand(0, 'All'));
});

test('L: applyFilters is an AND of every filter, brand is optional, and the offered options are only values some piece has', () => {
  const all = [
    piece({ id: 'a', material: 'Oro 18k', weightG: 4, stones: 'Diamante 0.50 ct', priceUsd: 2000, brand: 'Cartier', hasCertificate: true }),
    piece({ id: 'b', material: 'Oro 14k', weightG: 12, stones: 'Zafiro 1.2 ct', priceUsd: 800 }),
    piece({ id: 'c', material: 'Plata 925', weightG: 0, stones: '', priceUsd: 150, brand: '  ' }),
    piece({ id: 'd', category: 'gem', material: '', weightG: 0, stones: '', titleEs: 'Esmeralda 2.1 ct', titleEn: '', priceUsd: 9000 }),
  ];
  const ids = (f) => applyFilters(all, { ...NO_FILTERS, ...f }).map((p) => p.id);
  assert.deepEqual(ids({}), ['a', 'b', 'c', 'd']);
  assert.deepEqual(ids({ material: 'gold' }), ['a', 'b']);
  assert.deepEqual(ids({ purity: '18k' }), ['a']);
  assert.deepEqual(ids({ stone: 'sapphire' }), ['b']);
  assert.deepEqual(ids({ stone: 'emerald', carats: '2+' }), ['d']);
  assert.deepEqual(ids({ carats: 'under0.5' }), []);
  assert.deepEqual(ids({ grams: '5-14.9' }), ['b']);
  assert.deepEqual(ids({ grams: 'under5' }), ['a']);
  assert.deepEqual(ids({ price: '5000+' }), ['d']);
  assert.deepEqual(ids({ brand: 'Cartier' }), ['a']);
  assert.deepEqual(ids({ certOnly: true }), ['a']);
  assert.deepEqual(ids({ material: 'gold', purity: '14k', price: '500-1499' }), ['b']);
  assert.deepEqual(ids({ material: 'silver', purity: '18k' }), []);
  const o = filterOptions(all);
  assert.deepEqual(o.purities, ['18k', '14k', '925']);
  assert.deepEqual(o.stones, ['diamond', 'emerald', 'sapphire']);
  assert.deepEqual(o.brands, ['Cartier']);
  assert.ok(o.carats && o.grams);
  const none = filterOptions([piece({ material: 'Oro', weightG: 0, stones: '' })]);
  assert.deepEqual([none.purities, none.stones, none.brands, none.carats, none.grams], [[], [], [], false, false]);
});
