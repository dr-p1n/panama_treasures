// Round-trip gate for the content pipeline. No network, no wrangler.
//
//   seed a throwaway SQLite (same migrations as D1) from src/data/*.ts
//     -> scripts/export-content-from-d1.mjs -> prettier -> compare
//
//   A  the committed data files are prettier-canonical (otherwise the first publish would carry formatting noise);
//   B  an unchanged D1 regenerates the committed files BYTE-IDENTICAL (comments and helpers untouched);
//   C  one text edit changes exactly that line;
//   D  exporting twice is a no-op; an export with no rows is left alone; an empty D1 is refused;
//   E  the evaluated modules (what the site actually imports) are deep-equal before and after.
//
//   node --test scripts/test-content-roundtrip.mjs        # npm run test:content-roundtrip
import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { MODULES, REPO, dataPath, runPrettier } from './content-modules.mjs';

const FILES = MODULES.map((m) => m.file);
const work = mkdtempSync(join(tmpdir(), 'pt-content-'));
test.after(() => rmSync(work, { recursive: true, force: true }));

const node = (script, ...args) => spawnSync(process.execPath, [join(REPO, 'scripts', script), ...args], { encoding: 'utf8' });

function copyData(name) {
  const root = join(work, name);
  mkdirSync(join(root, 'src', 'data'), { recursive: true });
  for (const f of FILES) cpSync(dataPath(REPO, f), dataPath(root, f));
  return root;
}
function newDb(name) {
  const path = join(work, `${name}.db`);
  const db = new DatabaseSync(path);
  for (const f of readdirSync(join(REPO, 'migrations')).sort()) db.exec(readFileSync(join(REPO, 'migrations', f), 'utf8'));
  db.close();
  return path;
}
const seeded = newDb('base');
const seed = node('seed-content-from-data.mjs', '--sqlite', seeded);
assert.equal(seed.status, 0, seed.stderr);

const read = (root, f) => readFileSync(dataPath(root, f), 'utf8');
const exportTo = (root, db = seeded) => { const r = node('export-content-from-d1.mjs', '--sqlite', db, '--root', root); assert.equal(r.status, 0, r.stderr); return r; };
const dbCopy = (name) => { const p = join(work, `${name}.db`); cpSync(seeded, p); return p; };

test('A  the committed data files are prettier-canonical', () => {
  const norm = copyData('norm');
  runPrettier(FILES.map((f) => dataPath(norm, f)));
  for (const f of FILES) assert.equal(read(REPO, f), read(norm, f), `${f}.ts is not prettier-canonical: run prettier --write src/data/${f}.ts`);
});

test('B  an unchanged D1 regenerates the committed files byte-for-byte', () => {
  const out = copyData('b');
  exportTo(out);
  for (const f of FILES) assert.equal(read(out, f), read(REPO, f), `${f}.ts changed on an unchanged D1`);
});

test('B2 the seed assigns stable keys: own id/slug when there is one, else <prefix>-NN; the object is "main"', () => {
  const db = new DatabaseSync(seeded, { readOnly: true });
  const keys = (file, exp) => db.prepare('SELECT key FROM content_records WHERE file = ? AND export_name = ? ORDER BY position').all(file, exp).map((r) => r.key);
  assert.deepEqual(keys('faqs', 'FAQS').slice(0, 3), ['faq-01', 'faq-02', 'faq-03']);
  assert.deepEqual(keys('about', 'COMMITMENTS'), ['verified', 'store', 'satisfaction']);
  assert.deepEqual(keys('precious-metals', 'BUY_STEPS'), ['bring-in', 'valuation', 'offer', 'payment']);
  assert.deepEqual(keys('precious-metals', 'DESIGNER_JEWELRY'), ['main']);
  assert.ok(keys('articles', 'ARTICLES').includes('why-in-house-movements-matter'));
  assert.ok(keys('articles', 'ARTICLES').some((k) => /^article-\d\d$/.test(k)), 'articles without a slug get a positional key');
  const all = db.prepare('SELECT COUNT(*) AS n, COUNT(DISTINCT file || export_name || key) AS u FROM content_records').get();
  assert.equal(all.n, all.u);
  db.close();
});

test('C  one text edit changes exactly that line, in the right file', () => {
  const db = dbCopy('c');
  const d = new DatabaseSync(db);
  const before = JSON.parse(d.prepare("SELECT data FROM content_records WHERE file='faqs' AND key='faq-02'").get().data);
  const edited = { ...before, answerEn: 'Monday to Friday, 10:00 to 17:00. Closed on Sunday and public holidays.' };
  d.prepare("UPDATE content_records SET data = ? WHERE file='faqs' AND key='faq-02'").run(JSON.stringify(edited));
  d.close();
  const out = copyData('c');
  exportTo(out, db);
  for (const f of FILES.filter((x) => x !== 'faqs')) assert.equal(read(out, f), read(REPO, f), `${f}.ts should not change`);
  const a = read(REPO, 'faqs').split('\n');
  const b = read(out, 'faqs').split('\n');
  const changed = b.filter((line, i) => line !== a[i]);
  assert.equal(a.length, b.length, 'line count changed');
  assert.equal(changed.length, 1);
  assert.match(changed[0], /Closed on Sunday and public holidays/);
  assert.equal(readFileSync(join(out, 'src/data/faqs.ts'), 'utf8').includes('Where is the store?'), true);
});

test('C2 text with quotes, apostrophes, accents and backslashes survives the round trip', () => {
  const db = dbCopy('c2');
  const d = new DatabaseSync(db);
  const tricky = { questionEs: '¿Qué es "auténtico"?', questionEn: "What's \"authentic\"? Back\\slash — it's 100% fine", answerEs: 'Línea uno.\nLínea dos con ñ y é.', answerEn: 'Plain.' };
  d.prepare("UPDATE content_records SET data = ? WHERE file='faqs' AND key='faq-01'").run(JSON.stringify(tricky));
  d.close();
  const out = copyData('c2');
  exportTo(out, db);
  return import(`${pathToFileURL(dataPath(out, 'faqs')).href}?t=${Date.now()}`).then((ns) => assert.deepEqual(ns.FAQS[0], tricky));
});

test('D  exporting twice is a no-op', () => {
  const out = copyData('d');
  exportTo(out);
  const first = FILES.map((f) => read(out, f));
  exportTo(out);
  assert.deepEqual(FILES.map((f) => read(out, f)), first);
});

test('D2 an export with no rows is left alone; a D1 with no content at all is refused and writes nothing', () => {
  const db = dbCopy('d2');
  const d = new DatabaseSync(db);
  d.prepare("DELETE FROM content_records WHERE export_name = 'BUY_STEPS'").run();
  d.close();
  const out = copyData('d2');
  exportTo(out, db);
  assert.equal(read(out, 'precious-metals'), read(REPO, 'precious-metals'));

  const empty = newDb('empty');
  const out2 = copyData('d3');
  const r = node('export-content-from-d1.mjs', '--sqlite', empty, '--root', out2);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /0 content records/);
  for (const f of FILES) assert.equal(read(out2, f), read(REPO, f));
});

test('E  the modules the site imports are deep-equal after a round trip, including a changed record', async () => {
  const db = dbCopy('e');
  const d = new DatabaseSync(db);
  d.prepare("UPDATE content_records SET data = json_set(data, '$.titleEn', 'Verified pieces, checked in store') WHERE file='about' AND key='verified'").run();
  d.close();
  const out = copyData('e');
  exportTo(out, db);
  const load = (root, f) => import(`${pathToFileURL(dataPath(root, f)).href}?t=${Math.random()}`);
  for (const mod of MODULES) {
    const [orig, gen] = [await load(REPO, mod.file), await load(out, mod.file)];
    for (const spec of mod.exports) {
      const expected = structuredClone(orig[spec.name]);
      if (spec.name === 'COMMITMENTS') expected[0].titleEn = 'Verified pieces, checked in store';
      assert.deepEqual(gen[spec.name], expected, `${mod.file}/${spec.name}`);
    }
  }
  // Helper functions outside the literals survive.
  assert.equal(typeof (await load(out, 'articles')).getArticle, 'function');
});

test('the literal finder skips brackets inside strings and comments', async () => {
  const { findLiteral, replaceLiteral } = await import('./content-modules.mjs');
  const src = "export const X: T[] = [\n  { a: 'closing ] bracket', b: \"}\" }, // trailing ]\n  /* ] */ { c: `tpl ] ${1}` },\n];\nexport const Y = [1];\n";
  const at = findLiteral(src, 'X');
  assert.equal(src.slice(at.end, at.end + 1), ';');
  assert.equal(replaceLiteral(src, 'X', []).endsWith('= [];\nexport const Y = [1];\n'), true);
  assert.equal(findLiteral(src, 'Z'), null);
});
