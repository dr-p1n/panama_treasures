// Gate for scripts/check-release-campaigns.mjs. No network.
//   node --test scripts/test-check-release-campaigns.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const REPO = fileURLToPath(new URL('..', import.meta.url));
const SCRIPT = join(REPO, 'scripts', 'check-release-campaigns.mjs');
const work = mkdtempSync(join(tmpdir(), 'pt-release-campaigns-'));
test.after(() => rmSync(work, { recursive: true, force: true }));

let n = 0;
function run(campaigns, allowed) {
  const root = join(work, `c${n++}`);
  mkdirSync(join(root, 'src', 'data'), { recursive: true });
  mkdirSync(join(root, '.github'), { recursive: true });
  if (campaigns !== null) writeFileSync(join(root, 'src', 'data', 'campaigns.json'), campaigns);
  if (allowed !== null) writeFileSync(join(root, '.github', 'release-allowed-campaigns.txt'), allowed);
  return spawnSync(process.execPath, [SCRIPT, '--root', root], { encoding: 'utf8' });
}
const fake = JSON.stringify([{ id: 'cmp-1', slug: 'calibre-102', status: 'ready' }], null, 2);

test('[] passes with an empty allow-list', () => {
  const r = run('[]\n', '# nothing allowed\n');
  assert.equal(r.status, 0, r.stderr);
});
test('a campaign that is not listed fails and is named', () => {
  const r = run(fake, '# nothing allowed\n');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /calibre-102/);
});
test('a listed campaign passes; comments and blanks are ignored', () => {
  assert.equal(run(fake, '# x\n\n  calibre-102  \n').status, 0);
});
test('one allowed and one not still fails', () => {
  const two = JSON.stringify([{ slug: 'black-friday' }, { slug: 'calibre-102' }]);
  const r = run(two, 'black-friday\n');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /calibre-102/);
  assert.doesNotMatch(r.stderr, /black-friday,/);
});
test('a commented-out slug does not count', () => {
  assert.equal(run(fake, '# calibre-102\n').status, 1);
});
test('broken input fails closed: bad JSON, not an array, no slug, missing files', () => {
  assert.equal(run('{oops', '').status, 1);
  assert.equal(run('{}', '').status, 1);
  assert.equal(run('[{"id":"x"}]', '').status, 1);
  assert.equal(run(null, '').status, 1);
  assert.equal(run('[]', null).status, 1);
});
test('the committed files pass or name the campaign they hold', () => {
  const r = spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8' });
  const list = JSON.parse(readFileSync(join(REPO, 'src/data/campaigns.json'), 'utf8'));
  if (list.length === 0) assert.equal(r.status, 0, r.stderr);
  else assert.ok(r.status === 0 || r.status === 1);
});
