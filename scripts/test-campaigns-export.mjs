// Gate for the campaign export. No network, no wrangler.
//   A  no campaigns (or only drafts / archived) -> [] and a second run changes nothing;
//   B  only `ready` campaigns are exported, pieces in order, a [[CONFIRM]] campaign is held back;
//   C  the export is deterministic (same D1 -> same bytes) and one price edit changes exactly one line;
//   D  a failing query throws and leaves the file exactly as it was;
//   F  a piece marked Vendido leaves the campaign at the next export, keeps its row in D1, and returns when it is available again.
//
//   node --test scripts/test-campaigns-export.mjs        # npm run test:campaigns-export
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { REPO } from './content-modules.mjs';

const work = mkdtempSync(join(tmpdir(), 'pt-campaigns-'));
test.after(() => rmSync(work, { recursive: true, force: true }));

function fixture(name, seed) {
  const root = join(work, name);
  mkdirSync(join(root, 'src', 'data'), { recursive: true });
  // Every case starts from the empty committed file, whatever the repo's own copy holds (a staging publish changes it).
  writeFileSync(join(root, 'src', 'data', 'campaigns.json'), '[]\n');
  const path = join(work, `${name}.db`);
  const db = new DatabaseSync(path);
  for (const f of readdirSync(join(REPO, 'migrations')).sort()) db.exec(readFileSync(join(REPO, 'migrations', f), 'utf8'));
  for (const [id, price] of [['pt-001', 9000], ['pt-002', 3200], ['pt-003', 4100]]) {
    db.prepare(`INSERT INTO items (id, kind, slug, status, price_usd, sort_order, created_at, updated_at) VALUES (?, 'watch', ?, 'Available', ?, 1, 1, 1)`).run(id, `slug-${id}`, price);
  }
  seed?.(db);
  db.close();
  return { root, path };
}
const campaign = (db, id, slug, status, over = {}) => db.prepare(
  `INSERT INTO campaigns (id, slug, status, title_es, title_en, intro_es, intro_en, terms_es, terms_en, hero_image, starts_at, ends_at, created_at, updated_at, updated_by)
   VALUES (?, ?, ?, ?, ?, ?, ?, '["Hasta agotar existencias."]', '["While stocks last."]', '/images/campaigns/bf.jpg', 1000, 2000, 1, 1, 'test')`,
).run(id, slug, status, over.titleEs ?? 'Black Friday', over.titleEn ?? 'Black Friday', JSON.stringify(over.introEs ?? ['Uno.']), JSON.stringify(over.introEn ?? ['One.']));
const piece = (db, c, item, pos, price = null, was = null) => db.prepare(`INSERT INTO campaign_items (campaign_id, item_id, position, price_usd, was_price_usd) VALUES (?, ?, ?, ?, ?)`).run(c, item, pos, price, was);

const run = (fx, extra = []) => spawnSync(process.execPath, [join(REPO, 'scripts', 'export-campaigns-from-d1.mjs'), '--sqlite', fx.path, '--root', fx.root, ...extra], { encoding: 'utf8' });
const out = (fx) => readFileSync(join(fx.root, 'src', 'data', 'campaigns.json'), 'utf8');

test('A: an empty D1, drafts and archived campaigns leave it exactly so', () => {
  // The repo's own campaigns.json is not asserted here: a publish (or the staging test campaign) legitimately changes it.
  const fx = fixture('a', (db) => { campaign(db, 'cmp-001', 'draft-one', 'draft'); campaign(db, 'cmp-002', 'old-one', 'archived'); });
  const r = run(fx);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(out(fx), '[]\n');
  assert.match(r.stderr, /Exported 0 ready campaign\(s\) \(unchanged\)/);
});

test('B: only ready campaigns are exported, in id order, with their pieces in position order; [[CONFIRM]] is held back', () => {
  const fx = fixture('b', (db) => {
    campaign(db, 'cmp-001', 'black-friday', 'ready');
    piece(db, 'cmp-001', 'pt-003', 2);
    piece(db, 'cmp-001', 'pt-002', 1, 2900, 3200);
    campaign(db, 'cmp-002', 'cyber-monday', 'ready', { introEs: ['Hasta [[CONFIRM: fecha]]'] });
    campaign(db, 'cmp-003', 'next-year', 'draft');
  });
  const r = run(fx);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /Held back cyber-monday/);
  const list = JSON.parse(out(fx));
  assert.deepEqual(list.map((c) => c.slug), ['black-friday']);
  assert.deepEqual(list[0].pieces, [{ id: 'pt-002', priceUsd: 2900, wasPriceUsd: 3200 }, { id: 'pt-003', priceUsd: null, wasPriceUsd: null }]);
  assert.equal(list[0].startsAt, 1000);
  assert.equal('status' in list[0], false);
  assert.deepEqual(list[0].termsEn, ['While stocks last.']);
});

test('C: deterministic, and one price edit changes exactly one line', () => {
  const fx = fixture('c', (db) => { campaign(db, 'cmp-001', 'black-friday', 'ready'); piece(db, 'cmp-001', 'pt-002', 1, 2900, 3200); });
  assert.equal(run(fx).status, 0);
  const first = out(fx);
  const again = run(fx);
  assert.match(again.stderr, /\(unchanged\)/);
  assert.equal(out(fx), first);
  const db = new DatabaseSync(fx.path);
  db.prepare(`UPDATE campaign_items SET price_usd = 2800 WHERE item_id = 'pt-002'`).run();
  db.close();
  assert.equal(run(fx).status, 0);
  const a = first.split('\n');
  const b = out(fx).split('\n');
  assert.equal(a.length, b.length);
  const diff = a.map((l, i) => (l === b[i] ? null : [l.trim(), b[i].trim()])).filter(Boolean);
  assert.deepEqual(diff, [['"priceUsd": 2900,', '"priceUsd": 2800,']]);
});

test('D: a failed query throws and leaves the file untouched', () => {
  const fx = fixture('d', (db) => { campaign(db, 'cmp-001', 'black-friday', 'ready'); });
  assert.equal(run(fx).status, 0);
  const good = out(fx);
  const bad = spawnSync(process.execPath, [join(REPO, 'scripts', 'export-campaigns-from-d1.mjs'), '--sqlite', join(work, 'does-not-exist.db'), '--root', fx.root], { encoding: 'utf8' });
  assert.notEqual(bad.status, 0);
  assert.equal(out(fx), good);
  // A malformed paragraph field is refused, not exported.
  const db = new DatabaseSync(fx.path);
  db.exec('PRAGMA ignore_check_constraints = ON');
  db.prepare(`UPDATE campaigns SET intro_es = 'not json'`).run();
  db.close();
  const corrupt = run(fx);
  assert.notEqual(corrupt.status, 0);
  assert.equal(out(fx), good);
});

test('E: the registration form is exported only when it is on, and never carries a registration', () => {
  const fx = fixture('e', (db) => {
    campaign(db, 'cmp-001', 'black-friday', 'ready');
    campaign(db, 'cmp-002', 'cyber-monday', 'ready');
    db.prepare(`UPDATE campaigns SET form_enabled = 1, form_heading_es = 'Regístrese', form_heading_en = 'Register', form_button_es = 'Enviar', form_button_en = 'Send',
      form_thanks_es = 'Gracias.', form_thanks_en = 'Thank you.', form_ask_email = 1 WHERE id = 'cmp-001'`).run();
    db.prepare(`INSERT INTO campaign_registrations (campaign_id, name, whatsapp, consent_at, consent_version, created_at) VALUES ('cmp-001', 'Ana Prueba', '50760000000', 1, 'v1', 1)`).run();
  });
  assert.equal(run(fx).status, 0);
  const text = out(fx);
  const list = JSON.parse(text);
  assert.deepEqual(list[0].form, { headingEs: 'Regístrese', headingEn: 'Register', buttonEs: 'Enviar', buttonEn: 'Send', thanksEs: 'Gracias.', thanksEn: 'Thank you.', askEmail: true, askMessage: false });
  assert.equal(list[1].form, null);
  assert.equal(/Ana Prueba|50760000000/.test(text), false, 'personal data must never reach the public repo');
});

test('F: a sold piece is left out of the export, its D1 row stays, and it comes back (with its price) when it is available again', () => {
  const fx = fixture('f', (db) => {
    campaign(db, 'cmp-001', 'black-friday', 'ready');
    piece(db, 'cmp-001', 'pt-001', 1, 8000, 9000);
    piece(db, 'cmp-001', 'pt-002', 2, 2900, 3200);
    piece(db, 'cmp-001', 'pt-003', 3);
    db.prepare(`UPDATE items SET status = 'Sold' WHERE id = 'pt-002'`).run();
    db.prepare(`UPDATE items SET status = 'Reserved' WHERE id = 'pt-003'`).run();
  });
  const r = run(fx);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /Left out 1 sold piece\(s\): pt-002/);
  assert.deepEqual(JSON.parse(out(fx))[0].pieces.map((p) => p.id), ['pt-001', 'pt-003']); // Reserved stays: the page labels it
  const db = new DatabaseSync(fx.path);
  assert.equal(db.prepare(`SELECT COUNT(*) AS n FROM campaign_items WHERE item_id = 'pt-002'`).get().n, 1);
  db.prepare(`UPDATE items SET status = 'Available' WHERE id = 'pt-002'`).run();
  db.close();
  assert.equal(run(fx).status, 0);
  assert.deepEqual(JSON.parse(out(fx))[0].pieces.map((p) => [p.id, p.priceUsd]), [['pt-001', 8000], ['pt-002', 2900], ['pt-003', null]]);
});
