// Static guard for .github/workflows/publish-inventory.yml: a run on `staging` must never be able to push to
// main, dispatch the production deploy, or touch the production Cloudflare account. This reads the workflow
// text; it cannot run GitHub Actions, so it fails on the patterns that would make that possible.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const file = fileURLToPath(new URL('../.github/workflows/publish-inventory.yml', import.meta.url));
const text = readFileSync(file, 'utf8');
const lines = text.split('\n');
const PROD_ACCOUNT = '33dbf148af67da679f786bb131f21914';

test('it checks out and pushes the branch it ran on, never a literal main', () => {
  assert.ok(!/ref:\s*main\b/.test(text), 'checkout must not be pinned to main');
  assert.ok(/ref:\s*\$\{\{\s*github\.ref_name\s*\}\}/.test(text), 'checkout must use github.ref_name');
  assert.ok(!/HEAD:main\b/.test(text), 'must not push to a literal main');
  assert.ok(/git push origin "HEAD:\$BRANCH"/.test(text), 'must push HEAD:$BRANCH');
  assert.ok(/git pull --rebase origin "\$BRANCH"/.test(text), 'must rebase on $BRANCH');
  assert.ok(!/origin main\b/.test(text), 'no remote operation may name main');
});

test('the production deploy is dispatched only inside a branch == main condition', () => {
  const i = lines.findIndex((l) => /gh workflow run deploy\.yml/.test(l));
  assert.ok(i > 0, 'the deploy dispatch is missing');
  // Walk back to the nearest if/elif/else that owns this line.
  let owner = null;
  for (let k = i - 1; k >= 0; k--) {
    if (/^\s*(if|elif)\s/.test(lines[k])) { owner = lines[k]; break; }
    if (/^\s*else\b/.test(lines[k]) || /^\s*fi\b/.test(lines[k])) break;
  }
  assert.ok(owner && /"\$BRANCH"\s*=\s*"main"/.test(owner), `deploy dispatch is not guarded by BRANCH = main (owner: ${owner})`);
  assert.equal((text.match(/gh workflow run deploy\.yml/g) || []).length, 1);
});

test('the production Cloudflare account is only ever chosen by the main condition', () => {
  const withProd = lines.filter((l) => l.includes(PROD_ACCOUNT));
  for (const l of withProd) {
    // allowed: the guard that refuses it for staging, and the conditional expression for main
    const ok = /github\.ref_name == 'main' && '33dbf/.test(l) || /STG_ACCOUNT" = "33dbf/.test(l);
    assert.ok(ok, `production account id used outside the main condition: ${l.trim()}`);
  }
  const accountLines = lines.filter((l) => /CLOUDFLARE_ACCOUNT_ID:/.test(l));
  assert.ok(accountLines.length >= 3);
  for (const l of accountLines) assert.ok(/github\.ref_name == 'main' &&.*\|\| vars\.STAGING_CLOUDFLARE_ACCOUNT_ID/.test(l), `account not branch-scoped: ${l.trim()}`);
});

test('token and database follow the branch the same way', () => {
  for (const l of lines.filter((l) => /CLOUDFLARE_API_TOKEN:/.test(l))) assert.ok(/github\.ref_name == 'main' && secrets\.CLOUDFLARE_API_TOKEN \|\| secrets\.STAGING_CLOUDFLARE_API_TOKEN/.test(l), l.trim());
  for (const l of lines.filter((l) => /D1_DATABASE_ID:/.test(l))) assert.ok(/github\.ref_name == 'main' && vars\.D1_DATABASE_ID \|\| vars\.STAGING_D1_DATABASE_ID/.test(l), l.trim());
});

test('a guard step runs first: only main and staging, staging fully configured, never on production', () => {
  const stepsAt = lines.findIndex((l) => /^\s{4}steps:/.test(l));
  const firstStep = lines.slice(stepsAt + 1).find((l) => /^\s{6}- /.test(l));
  assert.match(firstStep, /Refuse unknown branches/);
  for (const needle of ['staging) ;;', 'main) exit 0 ;;', '*) echo "::error::Publish runs only on main or staging', 'STAGING_CLOUDFLARE_API_TOKEN', `"$STG_ACCOUNT" = "${PROD_ACCOUNT}"`]) {
    assert.ok(text.includes(needle), `guard is missing: ${needle}`);
  }
});

test('runs of different branches do not queue behind each other', () => {
  assert.ok(/group:\s*inventory-publish-\$\{\{\s*github\.ref_name\s*\}\}/.test(text));
});

test('the production-only campaigns check runs before the commit step and only on main', () => {
  const check = lines.findIndex((l) => /check-release-campaigns\.mjs/.test(l));
  const commit = lines.findIndex((l) => /Commit the snapshot and deploy/.test(l));
  assert.ok(check > 0 && commit > 0 && check < commit, 'the campaigns check must come before the commit step');
  const stepStart = lines.slice(0, check).map((l, i) => [l, i]).reverse().find(([l]) => /^\s{6}- name:/.test(l))[1];
  assert.ok(lines.slice(stepStart, check + 1).some((l) => /^\s+if:\s*github\.ref_name == 'main'\s*$/.test(l)), 'the check must be guarded by github.ref_name == main');
  // Same check must also exist as a PR gate.
  assert.ok(readFileSync(fileURLToPath(new URL('../.github/workflows/release-gate.yml', import.meta.url)), 'utf8').includes('check-release-campaigns.mjs'));
});

test('the production-only jewelry check runs before the commit step and only on main, and is also a PR gate', () => {
  const check = lines.findIndex((l) => /check-release-jewelry\.mjs/.test(l));
  const commit = lines.findIndex((l) => /Commit the snapshot and deploy/.test(l));
  assert.ok(check > 0 && commit > 0 && check < commit, 'the jewelry check must come before the commit step');
  const stepStart = lines.slice(0, check).map((l, i) => [l, i]).reverse().find(([l]) => /^\s{6}- name:/.test(l))[1];
  assert.ok(lines.slice(stepStart, check + 1).some((l) => /^\s+if:\s*github\.ref_name == 'main'\s*$/.test(l)), 'the check must be guarded by github.ref_name == main');
  assert.ok(readFileSync(fileURLToPath(new URL('../.github/workflows/release-gate.yml', import.meta.url)), 'utf8').includes('check-release-jewelry.mjs'));
});

test('the jewelry export on main respects the release gate, so a piece loaded in the admin cannot stop Publicar', () => {
  const at = lines.findIndex((l) => /export-jewelry-from-d1\.mjs/.test(l) && /run:/.test(l));
  assert.ok(at > 0, 'the export step exists');
  assert.match(lines[at], /github\.ref_name == 'main' && '--respect-release-gate'/);
});
