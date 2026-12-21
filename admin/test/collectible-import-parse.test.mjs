// Collectibles file import: the column names a shop uses, the words it writes in them, and that every row of the starter file is accepted by the server's rules.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TEMPLATE_CSV, detectColumns, importPlan, parseDiameter, parseFineness, parseGrade, toPiece } from '../public/admin/collectible-import-parse.js';
import { parseCsv } from '../public/admin/import-parse.js';
import { parseNewCollectible, gradeText } from '../src/lib/collectibles.js';
import { parseCollectibleBatch } from '../src/lib/collectible-drafts.js';

test('the starter file is read in full and every row passes "Nuevo coleccionable" (so a shop can fill it in and import it)', () => {
  const plan = importPlan(parseCsv(TEMPLATE_CSV));
  assert.deepEqual(plan.missing, []);
  assert.deepEqual(plan.ignored, []);
  assert.equal(plan.rows.length, 3);
  assert.deepEqual(plan.rows.map((r) => r.piece.category), ['coin', 'coin', 'medal']);
  assert.equal(plan.rows[0].piece.priceUsd, '800');
  for (const { piece } of plan.rows) assert.ok(parseNewCollectible(piece, 'editor').d, JSON.stringify(piece));
  const first = parseNewCollectible(plan.rows[0].piece, 'editor').d;
  assert.deepEqual([first.issuerCountry, first.fineness, first.weightG, first.diameterMm, first.grader, first.grade, first.certNumber, first.internalCode, first.catalogRef],
    ['PA', 900, 20, 38.1, 'NGC', 'MS 63', '1001', 'M-0001', 'KM 14']);
  assert.equal(parseNewCollectible(plan.rows[1].piece, 'editor').d.grader, 'none', '"Sin certificado" means no grader');
});

test('the whole starter file goes through the queue rules in one batch', () => {
  const plan = importPlan(parseCsv(TEMPLATE_CSV));
  const batch = parseCollectibleBatch({ source: 'import', batchLabel: 'plantilla.csv', rows: plan.rows.map((r) => r.piece) }, 'editor');
  assert.equal(batch.err, undefined);
  assert.deepEqual(batch.rows.map((r) => Boolean(r.d)), [true, true, true]);
});

test('headers: Spanish, English, accents and spacing do not matter; "Título" is Spanish and "Título (inglés)" is English', () => {
  const d = detectColumns([['TIPO', 'titulo', 'Título (Inglés)', 'País', 'Año', 'Metal', 'Peso (g)', 'N.º de catálogo', 'Quién la graduó', 'N.º de certificado', 'Precio USD', 'Notas']]);
  assert.deepEqual(d.columns, { category: 0, titleEs: 1, titleEn: 2, issuerCountry: 3, year: 4, material: 5, weightG: 6, catalogRef: 7, grader: 8, certNumber: 9, priceUsd: 10 });
  assert.deepEqual(d.ignored, ['Notas']);
  assert.deepEqual(d.missing, []);
  assert.deepEqual(detectColumns([['Título', 'Precio']]).missing, ['issuerCountry', 'year', 'material', 'weightG']);
  assert.equal(detectColumns([['foo', 'bar']]).headerRow, -1);
});

test('grade, fineness and diameter are written the way a shop writes them', () => {
  assert.deepEqual(['ms63', 'MS-63', 'ms 63', 'PF_70', 'XF45', 'Muy buena'].map(parseGrade), ['MS 63', 'MS 63', 'MS 63', 'PF 70', 'XF 45', 'Muy buena']);
  assert.deepEqual(['.900', '0.925', '900', '925‰', '90%', ',999', 'plata'].map(parseFineness), ['900', '925', '900', '925', '900', '999', 'plata']);
  assert.deepEqual(['38,1 mm', '38.1', '', 'ancha'].map(parseDiameter), ['38.1', '38.1', '', 'ancha']);
});

test('the server takes a grade written without a space (MS63) and still refuses what is not on the list', () => {
  const COIN = { category: 'coin', titleEs: 'Balboa', issuerCountry: 'PA', year: '1931', material: 'Plata', weightG: 20, priceUsd: 800 };
  assert.equal(gradeText('MS63'), 'MS 63');
  assert.equal(gradeText('ms-63'), 'MS 63');
  assert.equal(parseNewCollectible({ ...COIN, grader: 'NGC', grade: 'MS63', certNumber: '1' }, 'owner').d.grade, 'MS 63');
  assert.equal(parseNewCollectible({ ...COIN, grade: 'XF45' }, 'owner').d.grade, 'XF 45');
  assert.equal(parseNewCollectible({ ...COIN, grade: 'MS71' }, 'owner').err.fields.grade, 'invalid');
  assert.equal(parseNewCollectible({ ...COIN, grade: 'casi nueva' }, 'owner').err.fields.grade, 'invalid');
});

test('toPiece: country names, type words, grader words, status; unknown words pass through for the server to name', () => {
  const cols = { category: 0, titleEs: 1, issuerCountry: 2, year: 3, material: 4, weightG: 5, priceUsd: 6, grader: 7, certNumber: 8, status: 9 };
  const piece = (cells) => toPiece(cells, cols);
  assert.equal(piece(['Billete', 'x', 'Panamá', '1941', 'Papel', '1', '5', '', '', '']).category, 'banknote');
  assert.equal(piece(['Medalla', 'x', 'EE.UU.', '1914', 'Bronce', '45', '65', '', '', '']).issuerCountry, 'US');
  assert.equal(piece(['Moneda', 'x', 'Panamá', '1931', 'Plata', '20 g', '800', '', '', '']).issuerCountry, 'PA');
  assert.equal(piece(['Moneda', 'x', 'Panamá', '1931', 'Plata', '20 g', '800', '', '', '']).weightG, '20');
  assert.equal(piece(['Reloj', 'x', 'PA', '1931', 'Plata', '20', '800', '', '', '']).category, 'Reloj', 'passed through: the server refuses it');
  assert.equal(piece(['Moneda', 'x', 'Atlantida', '1931', 'Plata', '20', '800', '', '', '']).issuerCountry, 'Atlantida');
  assert.deepEqual(parseNewCollectible(piece(['Moneda', 'x', 'Atlantida', '1931', 'Plata', '20', '800', '', '', '']), 'editor').err.fields, { issuerCountry: 'invalid' });
  assert.equal(piece(['Moneda', 'x', 'PA', '1931', 'Plata', '20', '800', 'ngc', '77.0', 'vendida']).grader, 'NGC');
  assert.equal(piece(['Moneda', 'x', 'PA', '1931', 'Plata', '20', '800', 'ngc', '77.0', 'vendida']).certNumber, '77', 'Excel hands "77.0" over: a certificate is text');
  assert.equal(piece(['Moneda', 'x', 'PA', '1931', 'Plata', '20', '800', 'ngc', '77', 'vendida']).status, 'Sold');
  assert.equal(piece(['Moneda', 'x', 'PA', '1931', 'Plata', '20', '800', '', '55', '']).grader, 'other', 'a certificate with no grader named: "Otro", not lost');
  assert.equal(piece(['Moneda', 'x', 'PA', '1931.0', 'Plata', '20', '800', '', '', '']).year, '1931');
});

test('a row without a Tipo takes the screen\'s choice; one with a Tipo keeps its own', () => {
  const csv = 'Título,País,Año,Metal,Peso,Precio\r\nBalboa,PA,1931,Plata,20,800\r\n';
  assert.equal(importPlan(parseCsv(csv)).rows[0].piece.category, 'coin');
  assert.equal(importPlan(parseCsv(csv), 'banknote').rows[0].piece.category, 'banknote');
  const withTipo = 'Tipo,Título,País,Año,Metal,Peso,Precio\r\nMedalla,Canal,US,1914,Bronce,45,65\r\n';
  assert.equal(importPlan(parseCsv(withTipo), 'banknote').rows[0].piece.category, 'medal');
});

test('importPlan drops fully empty rows and keeps the sheet\'s own row numbers; semicolon CSV from Spanish Excel works', () => {
  const csv = 'Título;País;Año;Metal;Peso;Precio\r\nBalboa;PA;1931;Plata;20;800\r\n\r\n;;;;;\r\nCentésimo;PA;1904;Cobre;5;40\r\n';
  const plan = importPlan(parseCsv(csv));
  assert.deepEqual(plan.rows.map((r) => [r.line, r.piece.titleEs, r.piece.priceUsd]), [[2, 'Balboa', '800'], [5, 'Centésimo', '40']]);
});

test('a sheet missing required columns says which', () => {
  const plan = importPlan(parseCsv('Título,Precio\r\nBalboa,800\r\n'));
  assert.deepEqual(plan.missing, ['issuerCountry', 'year', 'material', 'weightG']);
});
