// Jewelry file import: the column names a shop uses, the words it writes in them, and that every row of the starter file is accepted by the server's rules.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TEMPLATE_CSV, detectColumns, importPlan, parseWeight, toPiece } from '../public/admin/jewelry-import-parse.js';
import { parseCsv } from '../public/admin/import-parse.js';
import { parseNewJewel } from '../src/lib/jewelry.js';

test('the starter file is read in full and every row passes "Nueva joya" (so a shop can fill it in and import it)', () => {
  const plan = importPlan(parseCsv(TEMPLATE_CSV));
  assert.deepEqual(plan.missing, []);
  assert.deepEqual(plan.ignored, []);
  assert.equal(plan.rows.length, 3);
  assert.deepEqual(plan.rows.map((r) => r.piece.category), ['ring', 'necklace', 'gem']);
  assert.equal(plan.rows[0].piece.priceUsd, '1200');
  for (const { piece } of plan.rows) assert.ok(parseNewJewel(piece, 'editor').d, JSON.stringify(piece));
  assert.equal(parseNewJewel(plan.rows[0].piece, 'editor').d.hasCertificate, true);
});

test('headers: Spanish, English, accents and spacing do not matter; "Título" is Spanish and "Título (inglés)" is English', () => {
  const d = detectColumns([['TIPO', 'titulo', 'Título (Inglés)', 'Ref.', 'Peso (g)', 'Con estuche', 'Precio USD', 'Notas']]);
  assert.deepEqual(d.columns, { category: 0, titleEs: 1, titleEn: 2, reference: 3, weightG: 4, hasBox: 5, priceUsd: 6 });
  assert.deepEqual(d.ignored, ['Notas']);
  assert.deepEqual(d.missing, []);
  assert.deepEqual(detectColumns([['Título', 'Referencia']]).missing, ['category', 'priceUsd']);
  assert.equal(detectColumns([['foo', 'bar']]).headerRow, -1);
});

test('toPiece: category words, weights, yes/no and status; unknown words pass through for the server to name', () => {
  const cols = { category: 0, titleEs: 1, weightG: 2, hasBox: 3, hasCertificate: 4, priceUsd: 5, status: 6 };
  const piece = (cells) => toPiece(cells, cols);
  assert.equal(piece(['Pendientes', 'x', '', '', '', '1', '']).category, 'earrings');
  assert.equal(piece(['Sortija', 'x', '', '', '', '1', '']).category, 'ring');
  assert.equal(piece(['Colgante', 'x', '', '', '', '1', '']).category, 'pendant');
  assert.equal(piece(['Esmeralda', 'x', '', '', '', '1', '']).category, 'gem');
  assert.equal(piece(['Reloj', 'x', '', '', '', '1', '']).category, 'Reloj', 'a watch is not jewelry: passed through, the server refuses it');
  assert.deepEqual(parseNewJewel(piece(['Reloj', 'x', '', '', '', '1', '']), 'editor').err.fields, { category: 'invalid' });
  assert.equal(piece(['anillo', 'x', '3,2 g', 'Sí', 'No', '$1,200', 'vendido']).weightG, '3.2');
  const full = piece(['anillo', 'x', '3,2 g', 'Sí', 'No', '$1,200', 'vendido']);
  assert.deepEqual([full.hasBox, full.hasCertificate, full.priceUsd, full.status], [true, false, '1200', 'Sold']);
  assert.equal(piece(['anillo', 'x', '', 'quizás', '', '1', '']).hasBox, 'quizás');
  assert.equal(parseWeight('18 gramos'), '18');
  assert.equal(parseWeight('mucho'), 'mucho');
});

test('importPlan drops fully empty rows and keeps the sheet\'s own row numbers; semicolon CSV from Spanish Excel works', () => {
  const csv = 'Tipo;Título;Precio\r\nAnillo;Solitario;1200\r\n\r\n;;\r\nCollar;Perlas;450\r\n';
  const plan = importPlan(parseCsv(csv));
  assert.deepEqual(plan.rows.map((r) => [r.line, r.piece.category, r.piece.priceUsd]), [[2, 'ring', '1200'], [5, 'necklace', '450']]);
});

test('Gemas por aprobar: Tipo is optional and every row is a gem; Joyas por aprobar still needs it', async () => {
  const { GEM_TEMPLATE_CSV } = await import('../public/admin/jewelry-import-parse.js');
  const plan = importPlan(parseCsv(GEM_TEMPLATE_CSV), 'gem');
  assert.deepEqual(plan.missing, []);
  assert.deepEqual(plan.rows.map((r) => r.piece.category), ['gem', 'gem']);
  for (const { piece } of plan.rows) assert.ok(parseNewJewel(piece, 'editor').d, JSON.stringify(piece));
  assert.deepEqual(importPlan(parseCsv(GEM_TEMPLATE_CSV), 'jewelry').missing, ['category']);
  // a Tipo column in a gem file is still honoured, so a ring in it can be refused by the server
  assert.equal(importPlan(parseCsv('Tipo;Título;Precio\r\nAnillo;X;5\r\n;Y;6\r\n'), 'gem').rows.map((r) => r.piece.category).join(), 'ring,gem');
  // a blank row is not a gem
  assert.equal(importPlan(parseCsv('Título;Precio\r\nA;1\r\n;\r\n'), 'gem').rows.length, 1);
});
