#!/usr/bin/env node
// Verifies src/lib/csv.ts round-trips the real catalog CSV byte-identically and
// agrees with Python's csv module on the quoting edge cases that matter.
//
// The admin edit endpoint (src/app/admin/api/watches/[id]/route.ts) rewrites the
// whole CSV to change one cell, so any parser divergence silently corrupts rows
// nobody edited. Run: node scripts/test-csv-roundtrip.mjs
//
// Requires Node >= 22.6 (TypeScript type stripping) and python3.
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const REPO = dirname(dirname(fileURLToPath(import.meta.url)));
// The live catalog source, plus the older April file whose quoted ' $1,700.00 '
// cells are the trickier quoting case.
const LIVE_CSV = JSON.parse(readFileSync(join(REPO, 'scripts/_catalog-source.json'), 'utf8')).csv;
const CSV_PATH = join(REPO, 'catalogo mayo', 'CATALOGO RELOJES(Hoja1)Abril29');

const { parseCsv, serializeCsv } = await import(join(REPO, 'src', 'lib', 'csv.ts'));

const PY_WRITER = `
import csv, io, json, sys
rows = json.load(sys.stdin)
buf = io.StringIO(newline='')
csv.writer(buf).writerows(rows)
sys.stdout.write(buf.getvalue())
`;

const PY_READER = `
import csv, io, json, sys
sys.stdout.write(json.dumps(list(csv.reader(io.StringIO(sys.stdin.read(), newline='')))))
`;

let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `\n      ${detail}`}`);
  if (!ok) failures++;
}

// 1. Byte-identical round-trip of every catalog file in the repo, live one first.
for (const rel of [LIVE_CSV, 'catalogo mayo/CATALOGO RELOJES(Hoja1)Abril29', 'catalogo mayo/CATALOGO RELOJES 5.21.2026', 'catalogo junio/CATALOGO RELOJES 6.1.2026']) {
  const text = readFileSync(join(REPO, rel), 'utf8');
  const back = serializeCsv(parseCsv(text));
  check(`${rel} round-trips byte-identically`, back === text, back === text ? '' : firstDiff(text, back));
}

const original = readFileSync(CSV_PATH, 'utf8');
const rows = parseCsv(original);
check('parsed the expected row count (header + data + totals row)', rows.length === 96, `got ${rows.length}`);
check(
  'header matches the importer contract',
  rows[0].join('|') === 'Marca|Referencia|Modelo|Size (MM)|Movement|Caja|Papeles|Precio',
  rows[0].join('|')
);
check(
  'quoted price cell keeps its surrounding spaces and comma',
  rows[1][7] === ' $1,700.00 ',
  JSON.stringify(rows[1][7])
);
check(
  'unquoted price cell keeps its surrounding spaces',
  rows[2][7] === ' $400.00 ',
  JSON.stringify(rows[2][7])
);

// 2. Agreement with Python's csv module on quoting edge cases.
const cases = [
  [['a', 'b'], ['plain', 'value']],
  [['has,comma', 'plain']],
  [['has"quote', 'has ""two"" quotes']],
  [['has\nnewline', 'x']],
  [['', '', ''], [',,,,,,,', ' $228,875.00 ']],
  [[' leading and trailing ', 'BAUME & MERCIER']],
];
for (const [i, rowsIn] of cases.entries()) {
  const js = serializeCsv(rowsIn);
  const py = execFileSync('python3', ['-c', PY_WRITER], { input: JSON.stringify(rowsIn), encoding: 'utf8' });
  check(`writer matches Python csv.writer (case ${i + 1})`, js === py, `js=${JSON.stringify(js)}\n      py=${JSON.stringify(py)}`);

  const jsBack = parseCsv(js);
  const pyBack = JSON.parse(execFileSync('python3', ['-c', PY_READER], { input: js, encoding: 'utf8' }));
  check(
    `reader matches Python csv.reader (case ${i + 1})`,
    JSON.stringify(jsBack) === JSON.stringify(pyBack),
    `js=${JSON.stringify(jsBack)}\n      py=${JSON.stringify(pyBack)}`
  );
}

// 3. Editing one cell changes exactly that cell's line.
const edited = parseCsv(original);
edited[1][7] = ' $1,750.00 ';
const editedText = serializeCsv(edited);
const changedLines = diffLines(original, editedText);
check(
  'a single-cell edit rewrites exactly one line',
  changedLines.length === 1 && changedLines[0].includes('1,750.00'),
  JSON.stringify(changedLines)
);

console.log(failures === 0 ? '\nAll checks passed.' : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);

function firstDiff(a, b) {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (a[i] !== b[i]) {
      return `first difference at byte ${i}: original=${JSON.stringify(a.slice(i - 40, i + 40))} rebuilt=${JSON.stringify(b.slice(i - 40, i + 40))}`;
    }
  }
  return 'lengths differ';
}

function diffLines(a, b) {
  const al = a.split('\r\n');
  const bl = b.split('\r\n');
  const out = [];
  for (let i = 0; i < Math.max(al.length, bl.length); i++) {
    if (al[i] !== bl[i]) out.push(`${i}: ${al[i]} -> ${bl[i]}`);
  }
  return out;
}
