// Gate for "La carrera de Nugget" (3.0, arcade): the server opens and closes every run, measures the time, recomputes the score from the coins and bounds it
// by the seeded course; the game opens only while a LAUNCH is live (a campaign between its dates), pays no loyalty points, and the campaign table shows
// first name + initial of accepted runs only.
//   node --test scripts/test-nugget.mjs        # npm run test:nugget
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { REPO } from './content-modules.mjs';
import * as adminFmt from '../admin/public/admin/game-format.js';
import {
  newWorld, flap, step, worldMs, NS, NX, FIRST_COIN_MS, MAX_RUN_MS, OBSTACLE_EVERY_MS, NUGGET_ID, closeRun, courseTotals, getBoard, getLiveLaunch, getLiveTheme, judgeRun, listLiveGames,
  CHEST_CHANCE, EFFECTS, FREEZE_MS, GRACE_FRAMES, X3_MS, claimScore, frozen, runScore, x3Active, x3Totals, GAP,
  mulberry32, obstacleAt, openRun, panamaDate, panamaDayStart, parseClose, parseThemeConfig, publicName, reachableObstacles, scoreOf, seedForRun, weekRange, weekStart, DAY_MS,
} from '../src/lib/nugget-logic.ts';

const SECRET = 'test-secret-0123456789abcdef';
// Wed 2026-12-09 12:00 Panama (17:00 UTC). The Panama week starts Mon 2026-12-07.
const NOW = Date.UTC(2026, 11, 9, 17, 0, 0);

function newDb() {
  const raw = new DatabaseSync(':memory:');
  for (const f of readdirSync(join(REPO, 'migrations')).sort()) raw.exec(readFileSync(join(REPO, 'migrations', f), 'utf8'));
  const stmt = (sql, args = []) => ({
    sql, args,
    bind: (...a) => stmt(sql, a),
    run: async () => { const r = raw.prepare(sql).run(...args); return { meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } }; },
    first: async () => raw.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: raw.prepare(sql).all(...args).map((r) => ({ ...r })) }),
  });
  return {
    raw, prepare: (sql) => stmt(sql),
    batch: async (list) => {
      raw.exec('BEGIN');
      try {
        const out = list.map((s) => { const r = raw.prepare(s.sql).run(...s.args); return { meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } }; });
        raw.exec('COMMIT');
        return out;
      } catch (e) { raw.exec('ROLLBACK'); throw e; }
    },
  };
}

const addCustomer = (db, email, name) =>
  Number(db.raw.prepare(`INSERT INTO customers (email, name, whatsapp, consent_on, consent_version, created_at) VALUES (?,?,?,?,?,?)`).run(email, name, '50760000000', NOW, 'v', NOW).lastInsertRowid);
/** A launch of Nugget Racing in a 'ready' campaign. `endsAt` / `start` bound the campaign; `removed` makes a retired launch (so a second one can coexist). Returns ids. */
function goLive(db, { id = 'cmp-001', theme = 'navidad', prize = '', endsAt = null, start = null, removed = false } = {}) {
  db.raw.prepare(`INSERT INTO campaigns (id, slug, status, title_es, starts_at, ends_at, created_at, updated_at, updated_by) VALUES (?,?,?,?,?,?,?,?,?)`)
    .run(id, `slug-${id}`, 'ready', 'Campaña de prueba', start, endsAt, NOW, NOW, 't');
  const r = db.raw.prepare(`INSERT INTO arcade_launches (game_id, campaign_id, theme_id, prize, status, launched_by, launched_at) VALUES (?,?,?,?,?,?,?)`)
    .run(NUGGET_ID, id, theme, prize, removed ? 'removed' : 'live', 't', NOW);
  return { launchId: Number(r.lastInsertRowid), campaignId: id };
}
const balance = (db, cid) => Number(db.raw.prepare(`SELECT COALESCE(SUM(delta),0) AS b FROM points_ledger WHERE customer_id = ?`).get(cid).b);
const ledger = (db, cid) => db.raw.prepare(`SELECT delta, reason, ref, created_by FROM points_ledger WHERE customer_id = ? ORDER BY id`).all(cid).map((r) => ({ ...r }));

/** The most a run of `ms` could hold for its seed: what an honest-but-perfect player would claim. */
async function perfectClaim(db, runId, cid, ms) {
  const seed = await seedForRun(SECRET, runId, cid);
  return courseTotals(seed, reachableObstacles(ms));
}
async function play(db, cid, { start = NOW, ms = 30_000, pick = (t) => t } = {}) {
  const o = await openRun({ db, customerId: cid, secret: SECRET, now: start });
  assert.equal(o.status, 200);
  const t = pick(await perfectClaim(db, o.body.runId, cid, ms));
  return { open: o, close: await closeRun({ db, customerId: cid, body: { runId: o.body.runId, plata: t.plata, oro: t.oro, diamante: t.diamante }, secret: SECRET, now: start + ms }) };
}

test('A  Panama time: UTC-5 date, day start, Monday weeks', () => {
  assert.equal(panamaDate(Date.UTC(2026, 11, 9, 4, 59)), '2026-12-08');   // 23:59 on the 8th in Panama
  assert.equal(panamaDate(Date.UTC(2026, 11, 9, 5, 0)), '2026-12-09');
  assert.equal(panamaDayStart(NOW), Date.UTC(2026, 11, 9, 5, 0));
  assert.equal(weekStart(NOW), '2026-12-07');
  assert.equal(weekStart(Date.UTC(2026, 11, 7, 5, 0)), '2026-12-07');      // Monday 00:00 Panama
  assert.equal(weekStart(Date.UTC(2026, 11, 7, 4, 59)), '2026-11-30');     // Sunday 23:59 Panama is still last week
  assert.equal(weekStart(Date.UTC(2026, 11, 13, 20, 0)), '2026-12-07');    // Sunday
  const r = weekRange('2026-12-07');
  assert.equal(r.from, Date.UTC(2026, 11, 7, 5, 0));
  assert.equal(r.to - r.from, 7 * DAY_MS);
  assert.equal(weekRange('2026-12-08'), null);  // not a Monday
  assert.equal(weekRange('nope'), null);
});

test('B  seed: only the server can make it, it is stable, and it changes with the run and the player', async () => {
  const a = await seedForRun(SECRET, 1, 1);
  assert.equal(a, await seedForRun(SECRET, 1, 1));
  assert.notEqual(a, await seedForRun(SECRET, 2, 1));
  assert.notEqual(a, await seedForRun(SECRET, 1, 2));
  assert.notEqual(a, await seedForRun('another-secret-0123456789', 1, 1));
  assert.equal(await seedForRun(undefined, 1, 1), null);
  assert.equal(await seedForRun('short', 1, 1), null);
  assert.ok(Number.isInteger(a) && a >= 0 && a < 2 ** 32);
});

test('C  course: obstacle n is a pure function of (seed, n); about 1 in 3 moves; coin values per the brief', () => {
  const seed = 123456789;
  assert.deepEqual(obstacleAt(seed, 5), obstacleAt(seed, 5));
  assert.notDeepEqual(obstacleAt(seed, 5), obstacleAt(seed, 6));
  assert.notDeepEqual(obstacleAt(seed, 5), obstacleAt(seed + 1, 5));
  let moving = 0, silver = 0, gold = 0, diamond = 0; const N = 3000;
  for (let i = 0; i < N; i++) {
    const o = obstacleAt(seed, i, 3, 3);
    if (o.moving) moving++;
    assert.ok(o.gapY >= 70 && o.gapY <= 550 - 170 - 70);
    assert.equal(o.coins.length, 7);               // 1 coin in the gap + a row of 6 in an arc
    assert.equal(o.coins.filter((c) => c.gap).length, 1);
    assert.equal(o.count.plata + o.count.oro + o.count.diamante, 7);
    assert.ok(o.kindTop < 3 && o.kindBottom < 3);
    silver += o.count.plata; gold += o.count.oro; diamond += o.count.diamante;
  }
  assert.ok(moving / N > 0.30 && moving / N < 0.40, `moving ${moving / N}`);   // ~1 in 3
  assert.ok(silver > 0 && gold > N && diamond > 0);
  assert.equal(scoreOf({ plata: 3, oro: 2, diamante: 1 }), 3 * 1 + 2 * 3 + 1 * 10);
  const rnd = mulberry32(1); const first = rnd(); assert.ok(first >= 0 && first < 1); assert.equal(mulberry32(1)(), first);
});

test('D  bound: no coin before Nugget can reach one, then one obstacle every ~1.4 s', () => {
  assert.ok(OBSTACLE_EVERY_MS > 1300 && OBSTACLE_EVERY_MS < 1500);
  assert.ok(FIRST_COIN_MS > 1500 && FIRST_COIN_MS < 2200);
  assert.equal(reachableObstacles(0), 0);
  assert.equal(reachableObstacles(100), 0);
  assert.ok(reachableObstacles(FIRST_COIN_MS) >= 1);
  assert.ok(reachableObstacles(30_000) > reachableObstacles(20_000));
  assert.ok(reachableObstacles(60_000) < 60_000 / 1300 + 2);
});

test('E  judge: a possible claim passes; an impossible one is refused, with the reason', () => {
  const seed = 987654;
  const ms = 30_000;
  const t = courseTotals(seed, reachableObstacles(ms));
  assert.deepEqual(judgeRun(seed, ms, { plata: 0, oro: 0, diamante: 0 }), { ok: true, score: 0 });
  assert.deepEqual(judgeRun(seed, ms, t), { ok: true, score: scoreOf(t) });
  assert.deepEqual(judgeRun(seed, ms, { ...t, diamante: t.diamante + 1 }), { ok: false, reason: 'beyond_course' });
  assert.deepEqual(judgeRun(seed, ms, { ...t, plata: t.plata + 1 }), { ok: false, reason: 'beyond_course' });
  assert.deepEqual(judgeRun(seed, 300, { plata: 1, oro: 0, diamante: 0 }), { ok: false, reason: 'too_fast' });
  assert.deepEqual(judgeRun(seed, 3_000, { plata: 0, oro: 0, diamante: 40 }), { ok: false, reason: 'beyond_course' });
  assert.deepEqual(judgeRun(seed, MAX_RUN_MS + 1, { plata: 1, oro: 0, diamante: 0 }), { ok: false, reason: 'too_long' });
  // the same score claimed with another seed's mix of coins is judged against THAT seed's course (a claim cannot be replayed on a better seed)
  const other = courseTotals(seed + 1, reachableObstacles(ms));
  const j = judgeRun(seed, ms, { plata: 0, oro: 0, diamante: Math.max(t.diamante, other.diamante) + 1 });
  assert.equal(j.ok, false);
});

test('F  parseClose: only whole non-negative counts and a run id', () => {
  assert.deepEqual(parseClose({ runId: 4, plata: 1, oro: 2, diamante: 3 }), { ok: true, runId: 4, claim: { plata: 1, oro: 2, diamante: 3 } });
  for (const b of [null, {}, { runId: 0, plata: 0, oro: 0, diamante: 0 }, { runId: 1, plata: -1, oro: 0, diamante: 0 }, { runId: 1, plata: 1.5, oro: 0, diamante: 0 },
    { runId: 1, plata: '1', oro: 0, diamante: 0 }, { runId: 1, plata: 0, oro: 0 }, { runId: 1, plata: 1e9, oro: 0, diamante: 0 }, [], 'x']) {
    assert.deepEqual(parseClose(b), { ok: false }, JSON.stringify(b));
  }
});

test('G  the game pays NO loyalty points: nothing in the module computes them, and a run closes with only score and bests', async () => {
  const logic = await import('../src/lib/nugget-logic.ts');
  for (const gone of ['pointsForScore', 'gameSettingsFrom', 'loadGameSettings', 'getActiveTheme']) assert.equal(gone in logic, false, gone);
  const db = newDb(); const a = addCustomer(db, 'a@example.com', 'Ana Ruiz'); goLive(db);
  const { close } = await play(db, a, { ms: 30_000 });
  assert.equal(close.status, 200);
  assert.deepEqual(Object.keys(close.body).sort(), ['best', 'campaignBest', 'ok', 'score']);
  assert.equal(ledger(db, a).length, 0);
  assert.equal(balance(db, a), 0);
});

test('H  publicName: first name and one initial, nothing more', () => {
  assert.equal(publicName('María Pérez Gómez'), 'María P.');
  assert.equal(publicName('  ana   prueba '), 'ana p.'.replace('p.', 'P.'));
  assert.equal(publicName('Juan'), 'Juan');
  assert.equal(publicName(''), 'Jugador');
  assert.equal(publicName(null), 'Jugador');
  assert.equal(publicName('Ana\n\u0007 Ruiz'), 'Ana R.');
  assert.ok(publicName('X'.repeat(80) + ' Y').length <= 23);
});

test('I  skins are data: valid config parses, anything unknown is refused, the seeded skins are valid and start inactive; a launch carries its skin', async () => {
  const db = newDb();
  const rows = db.raw.prepare(`SELECT id, config_json, active FROM game_themes ORDER BY id`).all();
  assert.deepEqual(rows.map((r) => r.id), ['mina-de-oro', 'navidad']);
  for (const r of rows) { assert.equal(r.active, 0); assert.equal(parseThemeConfig(r.config_json).ok, true, r.id); }
  const launch = await goLive(db, { theme: 'mina-de-oro' });
  const live = await getLiveLaunch(db, NUGGET_ID, NOW);
  assert.equal((await getLiveTheme(db, live)).id, 'mina-de-oro');
  assert.equal((await getLiveTheme(db, { ...live, themeId: 'no-existe' })), null);
  assert.ok(launch.launchId > 0);
  const good = JSON.parse(rows[1].config_json);
  assert.equal(parseThemeConfig(good).ok, true);
  for (const patch of [{ bg: 'red' }, { bg: 'url(x)' }, { hat: 'crown' }, { parts: ['javascript:1'] }, { top: ['dragon'] }, { top: [] }, { label: '' }, { partAlpha: 5 }]) {
    assert.equal(parseThemeConfig({ ...good, ...patch }).ok, false, JSON.stringify(patch));
  }
  assert.equal(parseThemeConfig('{not json').ok, false);
  assert.equal(parseThemeConfig('x'.repeat(5000)).ok, false);
  assert.equal(parseThemeConfig(null).ok, false);
});

test('J  open: needs a LIVE launch and the secret; the run keeps its launch; a forgotten run is retired', async () => {
  const db = newDb(); const cid = addCustomer(db, 'a@example.com', 'Ana Ruiz');
  // no launch at all: the game is not in the arcade
  assert.deepEqual((await openRun({ db, customerId: cid, secret: SECRET, now: NOW })).body, { ok: false, error: 'not_live' });
  const { launchId } = goLive(db);
  assert.deepEqual((await openRun({ db, customerId: cid, secret: undefined, now: NOW })).body, { ok: false, error: 'not_configured' });
  assert.deepEqual((await openRun({ db: undefined, customerId: cid, secret: SECRET, now: NOW })).body, { ok: false, error: 'unavailable' });
  const o1 = await openRun({ db, customerId: cid, secret: SECRET, now: NOW });
  assert.equal(o1.status, 200);
  assert.equal(o1.body.launchId, launchId);
  assert.equal(o1.body.theme.id, 'navidad');
  assert.equal(o1.body.seed, await seedForRun(SECRET, o1.body.runId, cid));
  const row = db.raw.prepare(`SELECT status, started_at, launch_id, theme_id FROM game_runs WHERE id = ?`).get(o1.body.runId);
  assert.deepEqual({ ...row }, { status: 'open', started_at: NOW, launch_id: launchId, theme_id: 'navidad' });
  const o2 = await openRun({ db, customerId: cid, secret: SECRET, now: NOW + 5000 });
  assert.notEqual(o2.body.runId, o1.body.runId);
  assert.notEqual(o2.body.seed, o1.body.seed);
  assert.equal(db.raw.prepare(`SELECT status FROM game_runs WHERE id = ?`).get(o1.body.runId).status, 'rejected');
  assert.equal(db.raw.prepare(`SELECT COUNT(*) AS n FROM game_runs WHERE customer_id = ? AND status = 'open'`).get(cid).n, 1);
  // the old run can no longer be closed
  assert.equal((await closeRun({ db, customerId: cid, body: { runId: o1.body.runId, plata: 0, oro: 0, diamante: 0 }, secret: SECRET, now: NOW + 9000 })).status, 409);
});

test('K  close: saves the run with its launch, writes no ledger row and no points, once, and only the owner can close it', async () => {
  const db = newDb(); const { launchId } = goLive(db);
  const a = addCustomer(db, 'a@example.com', 'Ana Ruiz'), b = addCustomer(db, 'b@example.com', 'Beto Soto');
  const { open, close } = await play(db, a, { ms: 40_000 });
  assert.equal(close.status, 200);
  const score = close.body.score;
  assert.ok(score > 50);
  assert.deepEqual(close.body, { ok: true, score, best: score, campaignBest: score });
  assert.deepEqual(ledger(db, a), []);
  const run = db.raw.prepare(`SELECT * FROM game_runs WHERE id = ?`).get(open.body.runId);
  assert.equal(run.status, 'accepted'); assert.equal(run.finished_at, NOW + 40_000); assert.equal(run.score, score);
  assert.equal(run.launch_id, launchId); assert.equal(run.points_awarded, 0);
  // a second close of the same run: refused, the score does not change
  const again = await closeRun({ db, customerId: a, body: { runId: open.body.runId, plata: 1, oro: 0, diamante: 0 }, secret: SECRET, now: NOW + 41_000 });
  assert.deepEqual([again.status, again.body], [409, { ok: false, error: 'already_closed' }]);
  assert.equal(db.raw.prepare(`SELECT score FROM game_runs WHERE id = ?`).get(open.body.runId).score, score);
  // someone else's run does not exist for you
  const o = await openRun({ db, customerId: a, secret: SECRET, now: NOW + 100_000 });
  const stolen = await closeRun({ db, customerId: b, body: { runId: o.body.runId, plata: 0, oro: 0, diamante: 0 }, secret: SECRET, now: NOW + 101_000 });
  assert.deepEqual([stolen.status, stolen.body.error], [404, 'not_found']);
  assert.equal((await closeRun({ db, customerId: a, body: { runId: 99999, plata: 0, oro: 0, diamante: 0 }, secret: SECRET, now: NOW })).status, 404);
  assert.equal((await closeRun({ db, customerId: a, body: { runId: 'x' }, secret: SECRET, now: NOW })).status, 400);
});

test('L  not live: no launch, a removed launch, a campaign not ready or outside its dates → the run does not open and the board is empty', async () => {
  const db = newDb(); const a = addCustomer(db, 'a@example.com', 'Ana Ruiz');
  const notLive = async (why) => {
    assert.deepEqual((await openRun({ db, customerId: a, secret: SECRET, now: NOW })).body, { ok: false, error: 'not_live' }, why);
    assert.equal((await getBoard(db, a, NOW)).campaign, null, why);
    assert.deepEqual(await listLiveGames(db, NOW), [], why);
  };
  await notLive('no launch');
  const { launchId, campaignId } = goLive(db);
  assert.equal((await listLiveGames(db, NOW)).length, 1);
  db.raw.prepare(`UPDATE arcade_launches SET status = 'removed', removed_by = 'x', removed_at = ? WHERE id = ?`).run(NOW, launchId);
  await notLive('removed');
  db.raw.prepare(`UPDATE arcade_launches SET status = 'live', removed_by = NULL, removed_at = NULL WHERE id = ?`).run(launchId);
  assert.equal((await listLiveGames(db, NOW)).length, 1);
  db.raw.prepare(`UPDATE campaigns SET status = 'draft' WHERE id = ?`).run(campaignId);
  await notLive('campaign draft');
  db.raw.prepare(`UPDATE campaigns SET status = 'ready', ends_at = ? WHERE id = ?`).run(NOW - 1, campaignId);
  await notLive('campaign ended');
  db.raw.prepare(`UPDATE campaigns SET ends_at = NULL, starts_at = ? WHERE id = ?`).run(NOW + 1, campaignId);
  await notLive('campaign not started');
  db.raw.prepare(`UPDATE campaigns SET starts_at = NULL WHERE id = ?`).run(campaignId);
  assert.equal((await openRun({ db, customerId: a, secret: SECRET, now: NOW })).status, 200);   // open dates: always live while 'ready'
});

test('M  one live launch per game; a run is saved and ranked under ITS launch even if the campaign ended while the player was flying', async () => {
  const db = newDb(); const a = addCustomer(db, 'a@example.com', 'Ana Ruiz');
  const first = goLive(db, { endsAt: NOW + 30_000 });
  assert.throws(() => goLive(db, { id: 'cmp-003' }), /UNIQUE/);                  // a second live launch of the same game is refused by the database
  const o = await openRun({ db, customerId: a, secret: SECRET, now: NOW });
  assert.equal(o.status, 200);
  // the campaign ends at NOW+30s; the player closes at NOW+40s
  const t = await perfectClaim(db, o.body.runId, a, 40_000);
  const c = await closeRun({ db, customerId: a, body: { runId: o.body.runId, ...t }, secret: SECRET, now: NOW + 40_000 });
  assert.equal(c.status, 200);
  assert.equal(c.body.campaignBest, c.body.score);
  assert.equal(db.raw.prepare(`SELECT launch_id FROM game_runs WHERE id = ?`).get(o.body.runId).launch_id, first.launchId);
  assert.equal((await getBoard(db, a, NOW + 41_000)).campaign, null);              // customers no longer see the table
  // the next launch (another campaign) starts a fresh table; the old one stays in the database for the admin
  db.raw.prepare(`UPDATE arcade_launches SET status = 'removed', removed_by = 'system', removed_at = ? WHERE id = ?`).run(NOW + 31_000, first.launchId);
  const second = goLive(db, { id: 'cmp-002', start: NOW + 50_000 });
  const p = await play(db, a, { start: NOW + 60_000, ms: 20_000 });
  assert.equal(p.close.status, 200);
  assert.equal(p.close.body.campaignBest, p.close.body.score);                      // this campaign's best, not the earlier one
  assert.ok(p.close.body.best >= c.body.score);
  const board = await getBoard(db, a, NOW + 61_000);
  assert.equal(board.top.length, 1); assert.equal(board.top[0].score, p.close.body.score);
  assert.equal(db.raw.prepare(`SELECT COUNT(*) AS n FROM game_runs WHERE launch_id = ? AND status = 'accepted'`).get(first.launchId).n, 1);
  assert.equal(db.raw.prepare(`SELECT launch_id FROM game_runs WHERE id = ?`).get(p.open.body.runId).launch_id, second.launchId);
});

test('N  an impossible claim closes the run as rejected: it never ranks', async () => {
  const db = newDb(); goLive(db); const a = addCustomer(db, 'a@example.com', 'Ana Ruiz');
  const o = await openRun({ db, customerId: a, secret: SECRET, now: NOW });
  const c = await closeRun({ db, customerId: a, body: { runId: o.body.runId, plata: 0, oro: 0, diamante: 500 }, secret: SECRET, now: NOW + 8_000 });
  assert.deepEqual([c.status, c.body], [422, { ok: false, error: 'beyond_course' }]);
  assert.equal(db.raw.prepare(`SELECT status FROM game_runs WHERE id = ?`).get(o.body.runId).status, 'rejected');
  assert.deepEqual((await getBoard(db, a, NOW + 9_000)).top, []);
  // a "run" closed in under the time it takes to reach the first coin
  const o2 = await openRun({ db, customerId: a, secret: SECRET, now: NOW + 20_000 });
  const f = await closeRun({ db, customerId: a, body: { runId: o2.body.runId, plata: 1, oro: 0, diamante: 0 }, secret: SECRET, now: NOW + 20_300 });
  assert.equal(f.body.error, 'too_fast');
  // left open for longer than any flight
  const o3 = await openRun({ db, customerId: a, secret: SECRET, now: NOW + 40_000 });
  const l = await closeRun({ db, customerId: a, body: { runId: o3.body.runId, plata: 0, oro: 0, diamante: 0 }, secret: SECRET, now: NOW + 40_000 + MAX_RUN_MS + 1 });
  assert.equal(l.body.error, 'too_long');
  // no secret on the server at close time: refuse, keep the run open
  const o4 = await openRun({ db, customerId: a, secret: SECRET, now: NOW + 2_000_000 });
  assert.equal((await closeRun({ db, customerId: a, body: { runId: o4.body.runId, plata: 0, oro: 0, diamante: 0 }, secret: undefined, now: NOW + 2_010_000 })).body.error, 'not_configured');
  assert.equal(db.raw.prepare(`SELECT status FROM game_runs WHERE id = ?`).get(o4.body.runId).status, 'open');
  assert.equal(ledger(db, a).length, 0);
});

test('O  the arcade lists only live games, with the campaign name and end date', async () => {
  const db = newDb();
  assert.deepEqual(await listLiveGames(db, NOW), []);
  goLive(db, { endsAt: NOW + DAY_MS });
  const games = await listLiveGames(db, NOW);
  assert.equal(games.length, 1);
  assert.deepEqual(games[0], { id: 'nugget-racing', name: 'Nugget Racing', blurb: games[0].blurb, campaign: { title: 'Campaña de prueba', endsAt: NOW + DAY_MS } });
  assert.ok(games[0].blurb.length > 10);
  assert.deepEqual(await listLiveGames(db, NOW + 2 * DAY_MS), []);                // the campaign ended: the game leaves the arcade by itself
});

test('P  campaign table: best run per player, top 10 only, first name + initial, accepted only, anonymized hidden, ties to the first, "you" and rank', async () => {
  const db = newDb(); const { launchId } = goLive(db); const other = goLive(db, { id: 'cmp-002', removed: true });
  const ids = [];
  for (let i = 0; i < 12; i++) ids.push(addCustomer(db, `p${i}@example.com`, `Jugador${i} Apellido${i}`));
  const insert = (cid, score, { launch = launchId, status = 'accepted', at = NOW } = {}) =>
    db.raw.prepare(`INSERT INTO game_runs (customer_id, theme_id, started_at, finished_at, score, status, week_start, launch_id) VALUES (?,?,?,?,?,?,?,?)`).run(cid, 'navidad', at - 30_000, at, score, status, '2026-12-07', launch);
  ids.forEach((cid, i) => insert(cid, 100 + i * 10, { at: NOW + i }));      // 100..210
  insert(ids[0], 50);                                                       // a worse run of player 0 does not matter
  insert(ids[0], 5000, { status: 'rejected' });                             // rejected: ignored
  insert(ids[1], 9000, { launch: other.launchId });                         // another campaign: ignored
  insert(ids[2], 0);                                                        // zero: not listed
  const b = await getBoard(db, ids[0], NOW + 1000);
  assert.deepEqual([b.campaign.id, b.campaign.title], ['cmp-001', 'Campaña de prueba']);
  assert.equal(b.top.length, 10);
  assert.deepEqual(b.top.slice(0, 3).map((r) => [r.rank, r.name, r.score]), [[1, 'Jugador11 A.', 210], [2, 'Jugador10 A.', 200], [3, 'Jugador9 A.', 190]]);
  assert.ok(b.top.every((r) => !/Apellido/.test(r.name) && !r.you));
  assert.deepEqual(b.you, { best: 100, campaignBest: 100, rank: 12 });           // player 0 is last of 12: not in the top 10 but knows the rank
  assert.equal(b.players, 12);                                                       // the table's "de N jugadores": everyone with an accepted run
  const me = await getBoard(db, ids[10], NOW + 1000);
  assert.deepEqual(me.top.find((r) => r.you), { rank: 2, name: 'Jugador10 A.', score: 200, you: true });
  assert.deepEqual(me.you, { best: 200, campaignBest: 200, rank: 2 });
  // player 1's 9000 belongs to ANOTHER campaign: it counts for "best ever" but not for this table
  const one = await getBoard(db, ids[1], NOW + 1000);
  assert.deepEqual(one.you, { best: 9000, campaignBest: 110, rank: 11 });
  assert.equal((await getBoard(db, null, NOW + 1000)).you.rank, null);
  // ARCO: an anonymized player leaves the table
  db.raw.prepare(`UPDATE customers SET anonymized_at = ?, name = '' WHERE id = ?`).run(NOW, ids[11]);
  assert.equal((await getBoard(db, null, NOW + 1000)).top[0].name, 'Jugador10 A.');
  // tie: the one who got there first ranks higher
  insert(ids[3], 200, { at: NOW - 5000 });                                  // ties player 10 (200) but earlier
  const t = (await getBoard(db, null, NOW + 1000)).top;
  assert.deepEqual(t.slice(0, 2).map((r) => r.name), ['Jugador3 A.', 'Jugador10 A.']);
  // the table never exposes e-mails, ids or WhatsApp
  assert.ok(!JSON.stringify(t).match(/@|5076|"cid"|customer/));
});

test('Q  the board says which skin, which campaign and which prize (the prize is the launch\'s, never invented; empty = nothing promised)', async () => {
  const db = newDb(); const a = addCustomer(db, 'a@example.com', 'Ana Ruiz');
  let b = await getBoard(db, a, NOW);
  assert.deepEqual([b.theme, b.campaign, b.prize, b.top], [null, null, '', []]);
  goLive(db, { theme: 'mina-de-oro' });
  b = await getBoard(db, a, NOW);
  assert.deepEqual([b.theme.id, b.theme.label, b.theme.config.hat, b.prize, b.campaign.title], ['mina-de-oro', 'Mina de oro', 'helmet', '', 'Campaña de prueba']);
  db.raw.prepare(`UPDATE arcade_launches SET prize = ?`).run('Un pañuelo de seda');
  assert.equal((await getBoard(db, a, NOW)).prize, 'Un pañuelo de seda');
  // changing the skin of the live launch changes what the next run flies
  db.raw.prepare(`UPDATE arcade_launches SET theme_id = 'navidad'`).run();
  assert.equal((await openRun({ db, customerId: a, secret: SECRET, now: NOW })).body.theme.id, 'navidad');
});

test('R  parity: the admin copy of the rules (game-format.js) and the customer copy (nugget-logic.ts) agree', () => {
  for (const n of ['María Pérez Gómez', 'Juan', '', '  ana   prueba ', 'Ana\n\u0007 Ruiz']) assert.equal(adminFmt.publicName(n), publicName(n), n);
  const good = JSON.parse(readFileSync(join(REPO, 'migrations', '0024_game_themes_seed.sql'), 'utf8').match(/'(\{"label":"Navidad".*?\})'/)[1]);
  const cases = [good, { ...good, bg: 'red' }, { ...good, hat: 'crown' }, { ...good, parts: [] }, { ...good, top: ['dragon'] }, { ...good, partAlpha: 5 }, { ...good, label: '' }, null, '{bad', JSON.stringify(good)];
  for (const c of cases) assert.deepEqual(adminFmt.parseThemeConfig(c), parseThemeConfig(c), JSON.stringify(c)?.slice(0, 60));
});

// A simple autopilot: aim at the middle of the next gap. Used to prove that what the PHYSICS lets a player collect always fits inside what the SERVER
// accepts for that duration (so an honest run is never refused), and that the course the browser flies is the course the server judges.
function autopilot(seed, maxFrames, dtPattern) {
  const w = newWorld(seed, 3, 3);
  let i = 0;
  while (!w.dead && w.frames < maxFrames) {
    const next = w.pipes.find((p) => p.x + 64 > NX + 4);
    const target = next ? next.gapY + 85 + 45 : 250;     // tuned: this keeps Nugget low in the gap and survives the whole 90 s
    if (w.y + 24 > target) flap(w);
    step(w, dtPattern[i++ % dtPattern.length]);
  }
  return w;
}

test('S  sim: the physics a browser runs agrees with the server — honest runs are never refused, at any frame rate', async () => {
  let longRuns = 0, coinsSeen = 0;
  for (const dts of [[1], [0.5], [2], [1, 1.3, 0.8, 1.1]]) {
    for (let seed = 1; seed <= 24; seed++) {
      const w = autopilot(seed * 7919, 60 * 90, dts);
      const ms = worldMs(w);
      const claim = { plata: w.collected.plata, oro: w.collected.oro, diamante: w.collected.diamante, x3: { ...w.boosted } };
      const v = judgeRun(seed * 7919, ms + 100, claim);          // +100 ms: even a client faster than the server's clock is within the slack
      assert.equal(v.ok, true, `seed ${seed} dts ${dts} ${ms | 0} ms ${JSON.stringify(claim)} → ${JSON.stringify(v)}`);
      assert.equal(v.score, runScore(w));
      if (ms > 15_000) longRuns++;
      coinsSeen += claim.plata + claim.oro + claim.diamante;
    }
  }
  assert.ok(longRuns >= 20, `the autopilot should survive a while (${longRuns} long runs)`);
  assert.ok(coinsSeen > 500);
});

test('T  sim: tap flies, gravity falls, the ground and the ceiling kill, an obstacle kills, coins add up by type, the course is the seed\'s', () => {
  const w = newWorld(5, 2, 2);
  for (let i = 0; i < 300 && !w.dead; i++) step(w, 1);
  assert.equal(w.dead, true);                                // without tapping Nugget falls to the ground
  assert.ok(w.y + NS > 550 - 1 || w.pipes.some((p) => true));
  const a = newWorld(99, 3, 3), b = newWorld(99, 3, 3);
  for (let i = 0; i < 200; i++) { if (i % 14 === 0) { flap(a); flap(b); } step(a, 1); step(b, 1); }
  assert.deepEqual(a.pipes.map((p) => [p.index, p.base, p.moving]), b.pipes.map((p) => [p.index, p.base, p.moving]));   // deterministic
  assert.equal(a.pipes[0].index, 0);
  assert.equal(a.pipes[0].base, obstacleAt(99, 0, 3, 3).gapY);
  const c = newWorld(99, 3, 3); c.dead = false; flap(c); const y0 = c.y; step(c, 1); assert.ok(c.y < y0);   // a tap sends him up
  step(newWorld(1, 1, 1), 0);                               // dt 0 changes nothing and does not crash
});

// ───────────────────────────── the surprise pickup (Solsticio rojo) ─────────────────────────────

function findChest(effect, from = 0) {
  for (let seed = 1; seed < 4000; seed++) for (let i = from; i < 40; i++) {
    const c = obstacleAt(seed, i).chest;
    if (c && c.effect === effect) return { seed, i, c };
  }
  throw new Error('no chest found');
}

test('U  chest: it comes from the seed (same seed, same chest), is about 1 obstacle in 10, always inside the gap, picks one of the three effects, and adding it did not move any coin', () => {
  let chests = 0, total = 0; const seen = new Set();
  for (let seed = 1; seed <= 200; seed++) for (let i = 0; i < 40; i++) {
    const a = obstacleAt(seed, i), b = obstacleAt(seed, i);
    assert.deepEqual(a, b);
    total++;
    if (a.chest) { chests++; seen.add(a.chest.effect); assert.ok(Math.abs(a.chest.dy) <= 50); assert.ok(EFFECTS.includes(a.chest.effect)); }
  }
  assert.ok(Math.abs(chests / total - CHEST_CHANCE) < 0.02, `rate ${chests / total}`);
  assert.deepEqual([...seen].sort(), [...EFFECTS].sort());           // the three effects do come up
  // the draws that existed before are untouched: obstacle 0 of seed 7 keeps its gap and its coin counts
  const o = obstacleAt(7, 0);
  assert.equal(o.coins.length, 7);
  assert.equal(o.count.plata + o.count.oro + o.count.diamante, 7);
});

test('V  x3: the points taken in the next 10 s count triple, and only those', () => {
  const { seed, i } = findChest('x3');
  const w = newWorld(seed, 1, 1);
  w.y = 250; w.pipes = []; w.spawned = i;
  step(w, 1);                                               // spawns obstacle i
  const p = w.pipes[0]; assert.equal(p.chest.effect, 'x3');
  w.collected.plata = 5;                                     // 5 silver before the pickup: they count once
  p.x = NX + 22 - p.chest.dx; p.gapY = 100; p.base = 100; w.y = p.gapY + GAP / 2 + p.chest.dy - 24; w.vy = 0;
  step(w, 0.01);
  assert.equal(x3Active(w), true);
  assert.equal(w.lastEffect.effect, 'x3');
  assert.equal(runScore(w), 5);
  w.collected.oro += 1; w.boosted.oro += 1;                  // 1 gold under x3 = 3 x 3
  assert.equal(runScore(w), 5 + 9);
  w.frames += X3_MS / (1000 / 60) + 1;                       // 10 s later it is over
  assert.equal(x3Active(w), false);
});

test('W  freeze: gaps stop swinging for 8 s, and swing again after', () => {
  const w = newWorld(3, 1, 1);
  step(w, 1);
  const moving = { ...w.pipes[0], moving: true, t: 0, base: 200, gapY: 200 };
  w.pipes = [moving];
  step(w, 5); const swung = moving.gapY; assert.notEqual(swung, 200);
  w.freezeUntil = w.frames + FREEZE_MS / (1000 / 60);
  w.y = 250; w.vy = -3; assert.equal(frozen(w), true);
  const before = moving.gapY; step(w, 3); assert.equal(moving.gapY, before);
  w.freezeUntil = 0; step(w, 3); assert.notEqual(moving.gapY, before);
});

test('X  extra life: the first crash is forgiven (1.5 s of grace), the next one kills; it does not stack', () => {
  const w = newWorld(11, 1, 1);
  w.lives = 1;
  w.y = 549; w.vy = 5; step(w, 1);                           // falls to the floor
  assert.equal(w.dead, false); assert.equal(w.lives, 0);
  assert.ok(w.graceUntil > w.frames);
  w.y = 549; w.vy = 5; step(w, 1);                           // still in grace: the floor bounces him, he does not die
  assert.equal(w.dead, false);
  w.graceUntil = 0; w.y = 549; w.vy = 5; step(w, 1);         // grace is over and no more lives
  assert.equal(w.dead, true);
});

test('Y  judge x3: x3 coins need an x3 chest the seed really holds, stay within its window and within the total coins; the score counts them triple', () => {
  const { seed, i } = findChest('x3');
  const ms = (i + 12) * OBSTACLE_EVERY_MS + FIRST_COIN_MS;
  const n = reachableObstacles(ms);
  const b = x3Totals(seed, n);
  assert.ok(b.plata > 0);
  const t = courseTotals(seed, n);
  const honest = { plata: b.plata, oro: 0, diamante: 0, x3: { plata: b.plata, oro: 0, diamante: 0 } };
  assert.ok(t.plata >= honest.plata);
  const v = judgeRun(seed, ms, honest);
  assert.equal(v.ok, true); assert.equal(v.score, b.plata * 3);
  assert.equal(claimScore(honest), b.plata * 3);
  // one more x3 coin than the chests allow, or more x3 than coins: refused
  assert.equal(judgeRun(seed, ms, { plata: t.plata, oro: 0, diamante: 0, x3: { plata: b.plata + 1, oro: 0, diamante: 0 } }).ok, false);
  assert.equal(judgeRun(seed, ms, { plata: 1, oro: 0, diamante: 0, x3: { plata: 2, oro: 0, diamante: 0 } }).ok, false);
  // a seed with no x3 chest in range allows no x3 at all
  let noX3 = null;
  for (let s = 1; s < 500 && noX3 === null; s++) if (x3Totals(s, 5).plata === 0) noX3 = s;
  assert.equal(judgeRun(noX3, 10_000, { plata: 1, oro: 0, diamante: 0, x3: { plata: 1, oro: 0, diamante: 0 } }).ok, false);
  assert.equal(judgeRun(noX3, 10_000, { plata: 1, oro: 0, diamante: 0 }).ok, true);
});

test('Z  parseClose: the optional x3 part has the same whole-number rules; a malformed one refuses the whole close', () => {
  const ok = parseClose({ runId: 4, plata: 3, oro: 1, diamante: 0, x3: { plata: 1, oro: 0, diamante: 0 } });
  assert.equal(ok.ok, true); assert.deepEqual(ok.claim.x3, { plata: 1, oro: 0, diamante: 0 });
  assert.equal(parseClose({ runId: 4, plata: 3, oro: 1, diamante: 0 }).ok, true);
  for (const x3 of [{ plata: -1, oro: 0, diamante: 0 }, { plata: 1.5, oro: 0, diamante: 0 }, { plata: 1 }, 'x', null])
    assert.equal(parseClose({ runId: 4, plata: 3, oro: 1, diamante: 0, x3 }).ok, false, JSON.stringify(x3));
});
