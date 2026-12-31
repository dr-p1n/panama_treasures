// /api/go/whatsapp records which campaign page a click came from (enquiries.campaign_id, migration 0018) and must NEVER keep the client from
// reaching WhatsApp: with the column missing, a broken database or a junk parameter it still redirects. Run: node scripts/test-whatsapp-route.mjs
// The route is loaded as written (types stripped, the Cloudflare import swapped for a stub), against real SQL from the migrations.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = new URL('../', import.meta.url);
const src = readFileSync(new URL('src/app/api/go/whatsapp/route.ts', root), 'utf8')
  .replace("import { getRequestContext } from '@cloudflare/next-on-pages';", 'const getRequestContext = () => ({ env: globalThis.__env });');
assert.ok(src.includes('const getRequestContext'), 'the import line changed: update this test');
const dir = mkdtempSync(join(tmpdir(), 'wa-route-'));
const file = join(dir, 'route.mts');
writeFileSync(file, src);
const { GET } = await import(pathToFileURL(file).href);

const migrations = readdirSync(new URL('migrations/', root)).sort();
function database(upTo = '9999') {
  const raw = new DatabaseSync(':memory:');
  for (const f of migrations) if (f.slice(0, 4) <= upTo) raw.exec(readFileSync(new URL(`migrations/${f}`, root), 'utf8'));
  return { raw, prepare: (sql) => ({ bind: (...a) => ({ run: async () => { raw.prepare(sql).run(...a); return {}; } }) }) };
}
const click = async (db, query) => {
  globalThis.__env = { DB: db };
  return GET(new Request(`https://example.com/api/go/whatsapp?${query}`));
};
const rows = (db) => db.raw.prepare('SELECT channel, item_id, campaign_id FROM enquiries ORDER BY id').all().map((r) => ({ ...r }));

test('a click from a campaign page stores the campaign and redirects to WhatsApp', async () => {
  const db = database();
  const res = await click(db, 'channel=campaign&campaign=cmp-001&msg=Hola%20mundo');
  assert.equal(res.status, 302);
  assert.match(res.headers.get('location'), /^https:\/\/wa\.me\/\d+\?text=Hola%20mundo$/);
  assert.deepEqual(rows(db), [{ channel: 'campaign', item_id: null, campaign_id: 'cmp-001' }]);
});

test('the campaign is stored only for the campaign channel and only when it looks like a campaign id', async () => {
  const db = database();
  await click(db, 'channel=home&campaign=cmp-001');
  await click(db, 'channel=campaign&campaign=%27%3B%20DROP%20TABLE');
  await click(db, 'channel=campaign');
  await click(db, 'channel=product-detail&item=pt-001&slug=x');
  assert.deepEqual(rows(db).map((r) => r.campaign_id), [null, null, null, null]);
  assert.equal(rows(db).length, 4, 'every click is still logged');
});

test('before migration 0018 (no campaign_id column) the click is still logged, without it, and the client is still redirected', async () => {
  const db = database('0017');
  const res = await click(db, 'channel=campaign&campaign=cmp-001');
  assert.equal(res.status, 302);
  assert.deepEqual(db.raw.prepare('SELECT channel FROM enquiries').all().map((r) => ({ ...r })), [{ channel: 'campaign' }]);
});

test('a database that fails on every write, or no database at all, never blocks the redirect', async () => {
  const broken = { prepare: () => ({ bind: () => ({ run: async () => { throw new Error('D1 down'); } }) }) };
  assert.equal((await click(broken, 'channel=campaign&campaign=cmp-001')).status, 302);
  globalThis.__env = {};
  assert.equal((await GET(new Request('https://example.com/api/go/whatsapp?channel=campaign'))).status, 302);
  globalThis.__env = undefined;
  assert.equal((await GET(new Request('https://example.com/api/go/whatsapp?channel=campaign'))).status, 302);
});
