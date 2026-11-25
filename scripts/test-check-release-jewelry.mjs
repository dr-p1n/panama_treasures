// Gate for scripts/check-release-jewelry.mjs. No network.
//   node --test scripts/test-check-release-jewelry.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const REPO = fileURLToPath(new URL('..', import.meta.url));
const SCRIPT = join(REPO, 'scripts', 'check-release-jewelry.mjs');
const work = mkdtempSync(join(tmpdir(), 'pt-release-jewelry-'));
test.after(() => rmSync(work, { recursive: true, force: true }));

let n = 0;
function run(pieces, allowed) {
  const root = join(work, `c${n++}`);
  mkdirSync(join(root, 'src', 'data'), { recursive: true });
  mkdirSync(join(root, '.github'), { recursive: true });
  if (pieces !== null) writeFileSync(join(root, 'src', 'data', 'jewelry.json'), pieces);
  if (allowed !== null) writeFileSync(join(root, '.github', 'release-allowed-jewelry.txt'), allowed);
  return spawnSync(process.execPath, [SCRIPT, '--root', root], { encoding: 'utf8' });
}
const one = JSON.stringify([{ id: 'pj-001', slug: 'ring-x', status: 'Available' }]);
const sold = JSON.stringify([{ id: 'pj-002', slug: 'ring-y', status: 'Sold' }]);

test('[] passes while the catalog is private', () => {
  assert.equal(run('[]\n', '# private\n').status, 0);
});
test('any piece (even a Sold or Reserved one) fails while the catalog is private, and says how to open it', () => {
  for (const data of [one, sold]) {
    const r = run(data, '# private\n');
    assert.equal(r.status, 1);
    assert.match(r.stderr, /release-allowed-jewelry\.txt/);
  }
});
test('the line `public` opens it; comments, blanks and spaces are ignored', () => {
  assert.equal(run(one, '# x\n\n  public  \n').status, 0);
});
test('a commented-out or longer word does not count', () => {
  assert.equal(run(one, '# public\n').status, 1);
  assert.equal(run(one, 'public-ish\n').status, 1);
  assert.equal(run(one, 'publicado\n').status, 1);
});
test('broken input fails closed: bad JSON, not an array, missing files', () => {
  assert.equal(run('{oops', 'public\n').status, 1);
  assert.equal(run('{"a":1}', 'public\n').status, 1);
  assert.equal(run(null, 'public\n').status, 1);
  assert.equal(run('[]', null).status, 1);
});
test('the file shipped in the repo keeps the catalog private and the shipped data passes', () => {
  const allowed = readFileSync(join(REPO, '.github', 'release-allowed-jewelry.txt'), 'utf8');
  assert.ok(!allowed.split('\n').some((l) => l.trim() === 'public'), 'the repo must not ship the catalog as public: Julio opens it');
  const r = spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
});
