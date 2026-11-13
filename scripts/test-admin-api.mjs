#!/usr/bin/env node
// End-to-end test for the Phase 2 admin endpoints.
//
// Runs the real Next dev server against a mock GitHub (scripts/mock-github.mjs)
// seeded with the real catalog files, then drives /admin/api/* over HTTP. This
// covers the parts that are easy to get wrong and impossible to eyeball: CSV row
// matching, price cell formatting, the status-overrides JSON shape, stale-SHA
// conflicts surfacing as 409, and promote clearing the pending queue.
//
// Auth is open here because verifyAccessRequest() intentionally passes outside
// production, the same trust model as the LAN-only local admin tool.
//
// Run: node scripts/test-admin-api.mjs
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startMockGitHub } from './mock-github.mjs';

const REPO = dirname(dirname(fileURLToPath(import.meta.url)));
const GH_PORT = 8791;
const APP_PORT = 3123;
const BASE = `http://127.0.0.1:${APP_PORT}`;

let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `\n      ${detail}`}`);
  if (!ok) failures++;
}

const watches = JSON.parse(readFileSync(join(REPO, 'src/data/watches.json'), 'utf8'));
const target = watches[0]; // first catalog row: the checks below read CSV line 1
const CSV_REL = JSON.parse(readFileSync(join(REPO, 'scripts/_catalog-source.json'), 'utf8')).csv;
const originalCsv = readFileSync(join(REPO, CSV_REL), 'utf8');

const gh = await startMockGitHub(GH_PORT);
console.log(`mock GitHub on ${GH_PORT}; starting next dev on ${APP_PORT}…`);

const server = spawn('npx', ['next', 'dev', '-p', String(APP_PORT)], {
  cwd: REPO,
  env: {
    ...process.env,
    GITHUB_TOKEN: 'test-token',
    GITHUB_REPO: 'dr-p1n/panama_treasures',
    GITHUB_API_BASE: `http://127.0.0.1:${GH_PORT}`,
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let serverLog = '';
server.stdout.on('data', (d) => (serverLog += d));
server.stderr.on('data', (d) => (serverLog += d));

try {
  await waitForServer();
  await run();
} catch (error) {
  console.error('\nTest run failed:', error.message);
  console.error('\n--- next dev output ---\n' + serverLog.slice(-3000));
  failures++;
} finally {
  server.kill('SIGTERM');
  await gh.close();
}

console.log(failures === 0 ? '\nAll checks passed.' : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);

async function waitForServer() {
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${BASE}/admin/api/promote`);
      if (response.status < 500) return;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error('next dev did not become ready within 120s');
}

async function post(path, body) {
  const response = await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, body: await response.json().catch(() => null) };
}

async function get(path) {
  const response = await fetch(`${BASE}${path}`);
  return { status: response.status, body: await response.json().catch(() => null) };
}

async function run() {
  const editUrl = `/admin/api/watches/${target.id}`;

  // 1. Staging starts clean and the branch is created on first edit.
  let status = await get('/admin/api/promote');
  check('GET promote reports no pending changes at rest', status.body?.aheadBy === 0, JSON.stringify(status.body));
  check('staging branch does not exist yet', !gh.state.branches.has('catalog-staging'));

  // 2. Price edit writes exactly one CSV cell, in Python's format.
  const price = await post(editUrl, { field: 'price', value: '1750' });
  check('price edit returns 200 + changed', price.status === 200 && price.body?.changed === true, JSON.stringify(price.body));
  check('staging branch was created on demand', gh.state.branches.has('catalog-staging'));

  const csv = gh.csv();
  const changed = diffLines(originalCsv, csv);
  check(
    'price edit rewrote exactly one CSV line',
    changed.length === 1 && changed[0].includes('$1750'),
    JSON.stringify(changed)
  );
  // The live June CSV writes bare "$1700"; the price must come back in that same
  // style, not the older " $1,700.00 " convention.
  check(
    'price was written in the CSV\'s own style',
    csv.split('\r\n')[1].split(',')[7] === '$1750',
    JSON.stringify(csv.split('\r\n')[1])
  );
  check(
    'unrelated rows are byte-identical',
    csv.replace('$1750', '$1700') === originalCsv
  );

  // 3. Re-saving the same value is a no-op, not a commit.
  const commitsBefore = gh.state.commits.length;
  const repeat = await post(editUrl, { field: 'price', value: '1750' });
  check(
    'repeating an identical edit commits nothing',
    repeat.status === 200 && repeat.body?.changed === false && gh.state.commits.length === commitsBefore,
    JSON.stringify(repeat.body)
  );

  // 4. Box/papers map to the CSV's SI/NO.
  const box = await post(editUrl, { field: 'hasBox', value: true });
  check('hasBox edit succeeds', box.status === 200 && box.body?.changed === true, JSON.stringify(box.body));
  check('hasBox wrote SI into the Caja column', gh.csv().split('\r\n')[1].split(',')[5] === 'SI', gh.csv().split('\r\n')[1]);

  // 5. Status writes the overrides JSON, and Available removes the key.
  const sold = await post(editUrl, { field: 'status', value: 'Sold' });
  check('status -> Sold succeeds', sold.status === 200 && sold.body?.changed === true, JSON.stringify(sold.body));
  check('override key was added', gh.overrides().overrides[target.slug] === 'Sold', JSON.stringify(gh.overrides().overrides));
  check('override file kept its _doc metadata', typeof gh.overrides()._doc === 'string');

  const available = await post(editUrl, { field: 'status', value: 'Available' });
  check('status -> Available succeeds', available.status === 200 && available.body?.changed === true, JSON.stringify(available.body));
  check('override key was removed for the default status', !(target.slug in gh.overrides().overrides));

  // 6. Validation.
  const badField = await post(editUrl, { field: 'slug', value: 'x' });
  check('unknown field is rejected with 400', badField.status === 400, JSON.stringify(badField.body));

  const badPrice = await post(editUrl, { field: 'price', value: 'abc' });
  check('non-numeric price is rejected with 400', badPrice.status === 400, JSON.stringify(badPrice.body));

  const tinyPrice = await post(editUrl, { field: 'price', value: '10' });
  check(
    'price below the importer floor is rejected with 400',
    tinyPrice.status === 400 && /desaparecería del sitio/.test(tinyPrice.body?.message ?? ''),
    JSON.stringify(tinyPrice.body)
  );

  const badStatus = await post(editUrl, { field: 'status', value: 'Maybe' });
  check('unknown status is rejected with 400', badStatus.status === 400, JSON.stringify(badStatus.body));

  const missing = await post('/admin/api/watches/pt-999', { field: 'price', value: '1000' });
  check('unknown watch id is rejected with 404', missing.status === 404, JSON.stringify(missing.body));

  // 7. Concurrent edit -> 409, not silent data loss.
  const csvBeforeConflict = gh.csv();
  gh.state.forceConflict = true;
  const conflict = await post(editUrl, { field: 'price', value: '1800' });
  check('a stale SHA surfaces as 409', conflict.status === 409, JSON.stringify(conflict.body));
  check('the conflicting write left the CSV untouched', gh.csv() === csvBeforeConflict);

  // 8. Pending status then promote.
  status = await get('/admin/api/promote');
  check('pending changes are reported', status.body?.aheadBy > 0, JSON.stringify(status.body?.aheadBy));
  check(
    'pending file list names both catalog sources',
    status.body?.files?.some((f) => f.path.includes('CATALOGO')) &&
      status.body?.files?.some((f) => f.path.includes('_status-overrides')),
    JSON.stringify(status.body?.files)
  );
  check(
    'commit messages record the editing admin',
    status.body?.commits?.[0]?.message?.startsWith('admin:'),
    JSON.stringify(status.body?.commits?.[0])
  );

  const promoted = await post('/admin/api/promote');
  check('promote merges staging', promoted.status === 200 && promoted.body?.merged === true, JSON.stringify(promoted.body));

  status = await get('/admin/api/promote');
  check('promote clears the pending queue', status.body?.aheadBy === 0, JSON.stringify(status.body?.aheadBy));

  const nothing = await post('/admin/api/promote');
  check(
    'promoting with nothing pending is reported, not an error',
    nothing.status === 200 && nothing.body?.merged === false,
    JSON.stringify(nothing.body)
  );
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
