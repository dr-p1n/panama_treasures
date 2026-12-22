// The arcade admin: who may do what, one live launch per game, the skin and prize of a launch, withdrawal (by hand and by itself when the campaign
// ends), the board of each launch, the prize decided by the SERVER (it reads who is #1, once, never invented), and an audit row with ids and
// field names only for every change.
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { allowedRoles, can, tabsFor } from '../src/lib/roles.js';
import { buildNav } from '../public/admin/nav.js';
import { parsePrizeGift, parseAward, parseLaunch, parseLaunchId, parseLaunchParam, parseLaunchPatch, parseRunId, parseThemeEdit } from '../src/lib/game.js';
import { memoryDb } from './helpers.mjs';

globalThis.document ??= undefined; // game.js only touches the DOM inside its render functions

const call = (db, email, path, init = {}) => worker.fetch(
  new Request(`http://localhost:8788${path}`, { ...init, headers: { 'X-Dev-Email': email, 'X-Requested-With': 'admin', 'Content-Type': 'application/json', ...(init.headers || {}) } }),
  { DEV_ADMIN_EMAIL: 'owner@localhost', DB: db },
);
const send = (db, email, method, path, body) => call(db, email, path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
const OWNER = 'boss@x.com'; const SALES = 'sales@x.com'; const EDITOR = 'ed@x.com';
const DAY = 86_400_000;
const now = () => Date.now();

function fixture() {
  const db = memoryDb();
  db.raw.exec(`INSERT INTO admin_users (email, role) VALUES ('${SALES}','sales'), ('${EDITOR}','editor'), ('${OWNER}','owner')`);
  const c = db.raw.prepare(`INSERT INTO customers (email, name, whatsapp, consent_on, consent_version, created_at) VALUES (?,?,?,?,?,?)`);
  c.run('ana@example.com', 'Ana Prueba Ruiz', '50760000000', 1, 'v', 1); c.run('beto@example.com', 'Beto Soto', '', 1, 'v', 2); c.run('cata@example.com', 'Cata', '', 1, 'v', 3);
  return db;
}
/** A campaign: status, starts/ends relative to now (null = open). */
const campaign = (db, id, { status = 'ready', start = -DAY, end = 10 * DAY, title = `Campaña ${id}` } = {}) =>
  db.raw.prepare(`INSERT INTO campaigns (id, slug, status, title_es, starts_at, ends_at, created_at, updated_at, updated_by) VALUES (?,?,?,?,?,?,?,?,?)`)
    .run(id, `slug-${id}`, status, title, start === null ? null : now() + start, end === null ? null : now() + end, 1, 1, 'x');
const launchRow = (db, { campaignId = 'cmp-1', status = 'live', theme = 'navidad', prize = '' } = {}) =>
  Number(db.raw.prepare(`INSERT INTO arcade_launches (game_id, campaign_id, theme_id, prize, status, launched_by, launched_at) VALUES ('nugget-racing',?,?,?,?,'boss@x.com',1)`).run(campaignId, theme, prize, status).lastInsertRowid);
const run = (db, launchId, cid, score, { status = 'accepted', at = 1_000 } = {}) =>
  Number(db.raw.prepare(`INSERT INTO game_runs (customer_id, theme_id, started_at, finished_at, coins_silver, coins_gold, coins_diamond, score, status, week_start, launch_id) VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
    .run(cid, 'navidad', at - 40_000, at, score, 0, 0, score, status, '2026-01-05', launchId).lastInsertRowid);
const events = (db) => db.raw.prepare('SELECT entity, entity_id, field, actor FROM loyalty_events ORDER BY id').all().map((r) => ({ ...r }));
const get = async (db, who, path) => { const r = await send(db, who, 'GET', path); return [r.status, await r.json()]; };
const post = async (db, who, method, path, body) => { const r = await send(db, who, method, path, body); return [r.status, await r.json()]; };
const L = (over = {}) => ({ gameId: 'nugget-racing', campaignId: 'cmp-1', themeId: 'navidad', ...over });

test('roles: everyone with the boards tab reads them; only an owner launches, removes, edits skins, discards a run and marks the prize', () => {
  for (const r of ['owner', 'editor', 'sales']) for (const p of ['/admin/api/game/boards', '/admin/api/game/board', '/admin/api/game/runs']) assert.equal(can(r, 'GET', p), true, `${r} ${p}`);
  for (const [m, p] of [['GET', '/admin/api/game/games'], ['POST', '/admin/api/game/launch'], ['PATCH', '/admin/api/game/launch'], ['POST', '/admin/api/game/launch/remove'], ['PATCH', '/admin/api/game/themes'], ['POST', '/admin/api/game/award'], ['PUT', '/admin/api/game/prize-gift'], ['POST', '/admin/api/game/runs/discard']]) {
    assert.deepEqual(allowedRoles(m, p), ['owner'], p);
  }
  assert.deepEqual(tabsFor('sales').filter((t) => t.startsWith('game')), ['game-boards']);
  assert.deepEqual(tabsFor('editor').filter((t) => t.startsWith('game')), ['game-boards']);
  assert.deepEqual(tabsFor('owner').filter((t) => t.startsWith('game')), ['game-launches', 'game-boards']);
  const game = buildNav(tabsFor('owner')).find((e) => e.id === 'game');
  assert.equal(game.label, 'Arcade');
  assert.deepEqual(game.views.map((v) => v.label), ['Resumen', 'Juegos', 'Tablas por campaña']);
  assert.deepEqual(buildNav(tabsFor('sales')).find((e) => e.id === 'game').views.map((v) => v.label), ['Tablas por campaña']);
});

test('parsers: unknown keys, bad values and a winner sent by the browser are refused', () => {
  assert.deepEqual(parseLaunch(L({ prize: 'Un lingote' })), { gameId: 'nugget-racing', campaignId: 'cmp-1', themeId: 'navidad', prize: 'Un lingote' });
  assert.equal(parseLaunch(L()).prize, '');
  assert.deepEqual(parseLaunch(L({ prize: 'x'.repeat(121) })).err.fields, { prize: 'invalid' });
  assert.deepEqual(parseLaunch(L({ themeId: 'No Valido' })).err.fields, { themeId: 'invalid' });
  assert.deepEqual(parseLaunch({ ...L(), winner: 1 }).err.fields, { winner: 'unknown' });
  assert.deepEqual(parseLaunchPatch({ launchId: 3, prize: '' }), { launchId: 3, prize: '' });
  assert.deepEqual(parseLaunchPatch({ launchId: 3 }).err.fields, { body: 'nothing_to_change' });
  assert.deepEqual(parseLaunchPatch({ launchId: 0, prize: 'a' }).err.fields, { launchId: 'invalid' });
  assert.deepEqual(parseLaunchId({ launchId: 2 }), { launchId: 2 });
  assert.deepEqual(parseLaunchId({ launchId: '2' }).err.fields, { launchId: 'invalid' });
  assert.deepEqual(parseLaunchParam('5'), { launchId: 5 }); assert.ok(parseLaunchParam(null).err); assert.ok(parseLaunchParam('x').err);
  assert.deepEqual(parseAward({ launchId: 4 }), { launchId: 4, prize: '' });
  assert.deepEqual(parseAward({ launchId: 4, prize: 'Reloj' }), { launchId: 4, prize: 'Reloj' });
  assert.deepEqual(parseAward({ launchId: 4, customerId: 9 }).err.fields, { customerId: 'unknown' });
  assert.deepEqual(parseRunId({ runId: 7 }), { runId: 7 }); assert.ok(parseRunId({ runId: 0 }).err);
  assert.ok(parseThemeEdit({ id: 'navidad', config: {} }).err);
});

test('games: the owner sees the game, the ready campaigns that are not over and the skins; sales and editor do not', async () => {
  const db = fixture();
  campaign(db, 'cmp-1'); campaign(db, 'cmp-draft', { status: 'draft' }); campaign(db, 'cmp-over', { start: -9 * DAY, end: -DAY }); campaign(db, 'cmp-open', { start: null, end: null });
  const [s, b] = await get(db, OWNER, '/admin/api/game/games');
  assert.equal(s, 200);
  assert.deepEqual(b.games, [{ id: 'nugget-racing', name: 'Nugget Racing', blurb: b.games[0].blurb, live: null }]);
  assert.deepEqual(b.campaigns.map((c) => c.id).sort(), ['cmp-1', 'cmp-open']);
  assert.deepEqual(b.themes.map((t) => t.id).sort(), ['mina-de-oro', 'navidad']);
  for (const who of [SALES, EDITOR]) assert.equal((await send(db, who, 'GET', '/admin/api/game/games')).status, 403, who);
  for (const who of [SALES, EDITOR]) assert.equal((await send(db, who, 'POST', '/admin/api/game/launch', L())).status, 403, who);
});

test('launch: validations, one live launch per game, the answer is the games screen, audited', async () => {
  const db = fixture();
  campaign(db, 'cmp-1', { title: 'Black Friday' }); campaign(db, 'cmp-draft', { status: 'draft' }); campaign(db, 'cmp-over', { start: -9 * DAY, end: -DAY });
  assert.equal((await post(db, OWNER, 'POST', '/admin/api/game/launch', L({ gameId: 'otro' })))[0], 404);
  for (const id of ['cmp-draft', 'cmp-over', 'cmp-nope']) { const [s, b] = await post(db, OWNER, 'POST', '/admin/api/game/launch', L({ campaignId: id })); assert.equal(s, 409, id); assert.equal(b.error, 'campaign_not_available'); }
  assert.equal((await post(db, OWNER, 'POST', '/admin/api/game/launch', L({ themeId: 'no-existe' })))[0], 404);
  db.raw.exec(`UPDATE game_themes SET config_json = '{}' WHERE id = 'mina-de-oro'`);
  const [bs, bb] = await post(db, OWNER, 'POST', '/admin/api/game/launch', L({ themeId: 'mina-de-oro' })); assert.equal(bs, 409); assert.equal(bb.error, 'theme_invalid');
  assert.equal((await post(db, OWNER, 'POST', '/admin/api/game/launch', { ...L(), prize: 5 }))[0], 400);
  assert.deepEqual(events(db), []);
  const [s, b] = await post(db, OWNER, 'POST', '/admin/api/game/launch', L({ prize: 'Un lingote' }));
  assert.equal(s, 200);
  const g = b.games[0].live;
  assert.deepEqual({ campaign: g.campaign.title, themeId: g.themeId, themeName: g.themeName, prize: g.prize, visible: g.visible, players: g.players, accepted: g.accepted }, { campaign: 'Black Friday', themeId: 'navidad', themeName: 'Navidad', prize: 'Un lingote', visible: true, players: 0, accepted: 0 });
  const second = await post(db, OWNER, 'POST', '/admin/api/game/launch', L());
  assert.equal(second[0], 409); assert.equal(second[1].error, 'already_live');
  assert.deepEqual(events(db), [{ entity: 'launch', entity_id: String(g.launchId), field: 'launched', actor: OWNER }]);
  assert.equal(db.raw.prepare(`SELECT COUNT(*) AS n FROM arcade_launches`).get().n, 1);
});

test('launch: a campaign that starts later is live but not visible yet; an empty prize promises nothing', async () => {
  const db = fixture();
  campaign(db, 'cmp-1', { start: 3 * DAY, end: 9 * DAY });
  const [, b] = await post(db, OWNER, 'POST', '/admin/api/game/launch', L());
  assert.equal(b.games[0].live.visible, false); assert.equal(b.games[0].live.prize, '');
});

test('patch: the skin changes while live, the prize until it is awarded (also after removal); the same value or nothing is refused', async () => {
  const db = fixture();
  campaign(db, 'cmp-1');
  const [, b] = await post(db, OWNER, 'POST', '/admin/api/game/launch', L({ prize: 'Uno' }));
  const id = b.games[0].live.launchId;
  assert.equal((await post(db, SALES, 'PATCH', '/admin/api/game/launch', { launchId: id, prize: 'x' }))[0], 403);
  assert.equal((await post(db, OWNER, 'PATCH', '/admin/api/game/launch', { launchId: id }))[1].error, 'nothing_to_change');
  assert.equal((await post(db, OWNER, 'PATCH', '/admin/api/game/launch', { launchId: 999, prize: 'x' }))[0], 404);
  assert.equal((await post(db, OWNER, 'PATCH', '/admin/api/game/launch', { launchId: id, themeId: 'zzz' }))[0], 404);
  const [s, p] = await post(db, OWNER, 'PATCH', '/admin/api/game/launch', { launchId: id, themeId: 'mina-de-oro', prize: 'Dos' });
  assert.equal(s, 200); assert.equal(p.games[0].live.themeId, 'mina-de-oro'); assert.equal(p.games[0].live.prize, 'Dos');
  assert.deepEqual(events(db).map((e) => e.field), ['launched', 'theme_changed', 'prize_changed']);
  await post(db, OWNER, 'PATCH', '/admin/api/game/launch', { launchId: id, prize: 'Dos' }); // same value: nothing changes, nothing is audited
  assert.equal(events(db).length, 3);
  await post(db, OWNER, 'POST', '/admin/api/game/launch/remove', { launchId: id });
  assert.equal((await post(db, OWNER, 'PATCH', '/admin/api/game/launch', { launchId: id, themeId: 'navidad' }))[1].error, 'launch_not_live');
  assert.equal((await post(db, OWNER, 'PATCH', '/admin/api/game/launch', { launchId: id, prize: 'Tres' }))[0], 200);
  assert.equal(db.raw.prepare(`SELECT prize, theme_id FROM arcade_launches WHERE id = ?`).get(id).prize, 'Tres');
  run(db, id, 1, 50); db.raw.prepare(`INSERT INTO arcade_awards (launch_id, customer_id, prize, awarded_by, awarded_at) VALUES (?,1,'Tres','x',1)`).run(id);
  assert.equal((await post(db, OWNER, 'PATCH', '/admin/api/game/launch', { launchId: id, prize: 'Cuatro' }))[1].error, 'award_exists');
});

test('remove: live → removed by the person; a second time is refused; the game can be launched again; audited', async () => {
  const db = fixture();
  campaign(db, 'cmp-1'); campaign(db, 'cmp-2');
  const id = (await post(db, OWNER, 'POST', '/admin/api/game/launch', L()))[1].games[0].live.launchId;
  assert.equal((await post(db, SALES, 'POST', '/admin/api/game/launch/remove', { launchId: id }))[0], 403);
  assert.equal((await post(db, OWNER, 'POST', '/admin/api/game/launch/remove', { launchId: 999 }))[0], 404);
  const [s, b] = await post(db, OWNER, 'POST', '/admin/api/game/launch/remove', { launchId: id });
  assert.equal(s, 200); assert.equal(b.games[0].live, null);
  const row = db.raw.prepare(`SELECT status, removed_by, removed_at FROM arcade_launches WHERE id = ?`).get(id);
  assert.equal(row.status, 'removed'); assert.equal(row.removed_by, OWNER); assert.ok(row.removed_at > 0);
  assert.equal((await post(db, OWNER, 'POST', '/admin/api/game/launch/remove', { launchId: id }))[1].error, 'launch_already_removed');
  assert.equal((await post(db, OWNER, 'POST', '/admin/api/game/launch', L({ campaignId: 'cmp-2' })))[0], 200);
  assert.deepEqual(events(db).map((e) => `${e.field}:${e.actor}`), [`launched:${OWNER}`, `removed:${OWNER}`, `launched:${OWNER}`]);
});

test('automatic withdrawal: when the campaign ends, the launch is removed by "system" on the next read, once, audited', async () => {
  const db = fixture();
  campaign(db, 'cmp-1', { start: -9 * DAY, end: -DAY });
  const id = launchRow(db);
  const [, b] = await get(db, OWNER, '/admin/api/game/games');
  assert.equal(b.games[0].live, null);
  const row = db.raw.prepare(`SELECT status, removed_by FROM arcade_launches WHERE id = ?`).get(id);
  assert.deepEqual({ ...row }, { status: 'removed', removed_by: 'system' });
  await get(db, OWNER, '/admin/api/game/games');
  assert.deepEqual(events(db), [{ entity: 'launch', entity_id: String(id), field: 'removed', actor: 'system' }]);
  // the boards list shows it as removed, and a sales user's read also retires an ended launch
  const db2 = fixture(); campaign(db2, 'cmp-1', { end: -1_000, start: -9 * DAY }); const id2 = launchRow(db2);
  const [, boards] = await get(db2, SALES, '/admin/api/game/boards');
  assert.deepEqual(boards.launches.map((l) => [l.launchId, l.status, l.ended]), [[id2, 'removed', true]]);
});

test('boards: every launch, newest first, with its status; the board has the top 10 with contact data, counts, order and ties', async () => {
  const db = fixture();
  campaign(db, 'cmp-old', { start: -30 * DAY, end: -20 * DAY, title: 'Antigua' }); campaign(db, 'cmp-1', { title: 'Black Friday' });
  const old = launchRow(db, { campaignId: 'cmp-old', status: 'removed' }); const cur = launchRow(db);
  run(db, cur, 1, 40, { at: 2_000 }); run(db, cur, 1, 90, { at: 3_000 }); run(db, cur, 2, 90, { at: 2_500 }); run(db, cur, 3, 10, { at: 4_000 });
  run(db, cur, 3, 500, { status: 'rejected' }); run(db, old, 1, 5);
  db.raw.prepare(`INSERT INTO customers (email, name, consent_on, consent_version, created_at, anonymized_at) VALUES ('gone@x.com','Borrado Pérez',1,'v',9,9)`).run();
  run(db, cur, 4, 999);
  for (const who of [OWNER, SALES, EDITOR]) assert.equal((await send(db, who, 'GET', '/admin/api/game/boards')).status, 200, who);
  const [, list] = await get(db, SALES, '/admin/api/game/boards');
  assert.deepEqual(list.launches.map((l) => [l.launchId, l.campaignTitle, l.status, l.ended]), [[cur, 'Black Friday', 'live', false], [old, 'Antigua', 'removed', true]]);
  const [s, b] = await get(db, EDITOR, `/admin/api/game/board?launchId=${cur}`);
  assert.equal(s, 200);
  assert.deepEqual(b.players.map((p) => [p.rank, p.customerId, p.bestScore, p.runs]), [[1, 2, 90, 1], [2, 1, 90, 2], [3, 3, 10, 1]]); // tie: Beto got there first; the anonymized player is out
  assert.equal(b.players[1].publicName, 'Ana P.'); assert.equal(b.players[1].whatsapp, '50760000000'); assert.equal(b.players[1].email, 'ana@example.com');
  assert.deepEqual(b.counts, { players: 4, accepted: 5, rejected: 1 }); // counts include the anonymized player's valid run; the table does not
  assert.ok(!('points' in b.players[0]) && !('pointsConfigured' in b) && !('prizeSetting' in b));
  assert.equal(b.award, null); assert.equal(b.awardable, false); assert.equal(b.launch.status, 'live');
  assert.equal((await get(db, OWNER, '/admin/api/game/board'))[0], 400);
  assert.equal((await get(db, OWNER, '/admin/api/game/board?launchId=999'))[0], 404);
  assert.equal((await get(db, OWNER, `/admin/api/game/board?launchId=${old}`))[1].players.length, 1); // a removed launch keeps its table
});

test('runs of one player in one launch; discard: only an owner, the run leaves the table, never after the prize, audited', async () => {
  const db = fixture();
  campaign(db, 'cmp-1'); const cur = launchRow(db);
  const r1 = run(db, cur, 1, 40, { at: 2_000 }); const r2 = run(db, cur, 1, 90, { at: 3_000 }); run(db, cur, 2, 50);
  const [s, b] = await get(db, SALES, `/admin/api/game/runs?launchId=${cur}&customerId=1`);
  assert.equal(s, 200); assert.deepEqual(b.runs.map((r) => r.id), [r2, r1]); assert.ok(!('pointsAwarded' in b.runs[0]));
  assert.equal((await get(db, SALES, '/admin/api/game/runs?customerId=1'))[0], 400);
  assert.equal((await post(db, SALES, 'POST', '/admin/api/game/runs/discard', { runId: r2 }))[0], 403);
  assert.equal((await post(db, OWNER, 'POST', '/admin/api/game/runs/discard', { runId: 9999 }))[0], 404);
  assert.equal((await post(db, OWNER, 'POST', '/admin/api/game/runs/discard', { runId: r2 }))[0], 200);
  assert.equal((await get(db, OWNER, `/admin/api/game/board?launchId=${cur}`))[1].players[0].customerId, 2);
  assert.equal((await post(db, OWNER, 'POST', '/admin/api/game/runs/discard', { runId: r2 }))[1].error, 'run_not_discardable'); // already discarded
  assert.deepEqual(events(db), [{ entity: 'run', entity_id: String(r2), field: 'discarded', actor: OWNER }]);
  db.raw.prepare(`INSERT INTO arcade_awards (launch_id, customer_id, prize, awarded_by, awarded_at) VALUES (?,2,'P','x',1)`).run(cur);
  assert.equal((await post(db, OWNER, 'POST', '/admin/api/game/runs/discard', { runId: r1 }))[1].error, 'run_not_discardable'); // the prize closed the table
});

test('award: only an owner, only when the launch is removed or its campaign ended, the server reads #1, once, the prize is never invented', async () => {
  const db = fixture();
  campaign(db, 'cmp-1');
  const id = launchRow(db);
  run(db, id, 1, 40); run(db, id, 2, 90);
  assert.equal((await post(db, SALES, 'POST', '/admin/api/game/award', { launchId: id, prize: 'P' }))[0], 403);
  assert.equal((await post(db, OWNER, 'POST', '/admin/api/game/award', { launchId: id, customerId: 1, prize: 'P' }))[0], 400); // the winner is never sent
  assert.equal((await post(db, OWNER, 'POST', '/admin/api/game/award', { launchId: 999, prize: 'P' }))[0], 404);
  assert.equal((await post(db, OWNER, 'POST', '/admin/api/game/award', { launchId: id, prize: 'P' }))[1].error, 'award_launch_open');
  assert.equal((await get(db, OWNER, `/admin/api/game/board?launchId=${id}`))[1].awardable, false);
  await post(db, OWNER, 'POST', '/admin/api/game/launch/remove', { launchId: id });
  assert.equal((await get(db, OWNER, `/admin/api/game/board?launchId=${id}`))[1].awardable, true);
  assert.equal((await post(db, OWNER, 'POST', '/admin/api/game/award', { launchId: id }))[1].error, 'prize_unset'); // no prize anywhere: nothing is invented
  assert.equal(db.raw.prepare(`SELECT COUNT(*) AS n FROM arcade_awards`).get().n, 0);
  const [s, b] = await post(db, OWNER, 'POST', '/admin/api/game/award', { launchId: id, prize: 'Un reloj' });
  assert.equal(s, 200); assert.deepEqual({ cid: b.award.customerId, name: b.award.name, prize: b.award.prize, by: b.award.awardedBy }, { cid: 2, name: 'Beto Soto', prize: 'Un reloj', by: OWNER });
  assert.equal((await post(db, OWNER, 'POST', '/admin/api/game/award', { launchId: id, prize: 'Otro' }))[1].error, 'award_exists');
  const board = (await get(db, OWNER, `/admin/api/game/board?launchId=${id}`))[1];
  assert.equal(board.award.name, 'Beto Soto'); assert.equal(board.awardable, false);
  assert.ok(events(db).some((e) => e.entity === 'award' && e.entity_id === String(id) && e.field === 'awarded'));
});

test('prize-gift parser: on needs whole dollars from $1 to $10,000; off may leave the amount out', () => {
  assert.deepEqual(parsePrizeGift({ enabled: true, amountUsd: '250' }), { enabled: true, amountCents: 25_000 });
  assert.deepEqual(parsePrizeGift({ enabled: false }), { enabled: false, amountCents: null });
  assert.deepEqual(parsePrizeGift({ enabled: false, amountUsd: '100' }), { enabled: false, amountCents: 10_000 });
  for (const bad of [{ enabled: true }, { enabled: true, amountUsd: '12.50' }, { enabled: true, amountUsd: '0' }, { enabled: true, amountUsd: '10001' }, { enabled: 'si', amountUsd: '5' }, { enabled: true, amountUsd: '5', x: 1 }]) {
    assert.ok(parsePrizeGift(bad).err, JSON.stringify(bad));
  }
});

test('prize gold bar: off by default; the owner turns it on; awarding creates ONE bar in the #1\'s wallet, with the vigencia of Lealtad, never twice', async () => {
  const db = fixture();
  campaign(db, 'cmp-1', { title: 'Solsticio rojo' });
  const id = launchRow(db);
  run(db, id, 1, 40); run(db, id, 2, 90);
  await post(db, OWNER, 'POST', '/admin/api/game/launch/remove', { launchId: id });
  const g0 = (await get(db, OWNER, '/admin/api/game/games'))[1].prizeGift;
  assert.deepEqual(g0, { enabled: false, amountCents: null });
  assert.equal((await post(db, SALES, 'PUT', '/admin/api/game/prize-gift', { enabled: true, amountUsd: '250' }))[0], 403);
  assert.equal((await post(db, OWNER, 'PUT', '/admin/api/game/prize-gift', { enabled: true }))[1].error, 'invalid');
  const [ps, pb] = await post(db, OWNER, 'PUT', '/admin/api/game/prize-gift', { enabled: true, amountUsd: '250' });
  assert.equal(ps, 200); assert.deepEqual(pb.prizeGift, { enabled: true, amountCents: 25_000 });
  assert.deepEqual((await get(db, OWNER, `/admin/api/game/board?launchId=${id}`))[1].prizeGift, { enabled: true, amountCents: 25_000 });
  db.raw.prepare(`INSERT INTO loyalty_settings (key, value, updated_by, updated_at) VALUES ('gift_expiry_days','30','x',1)`).run();
  // no text prize is needed when the bar is on
  const [s, b] = await post(db, OWNER, 'POST', '/admin/api/game/award', { launchId: id });
  assert.equal(s, 200); assert.equal(b.award.customerId, 2); assert.match(b.award.prize, /^Lingote PT-[A-Z2-9]{4}-[A-Z2-9]{4} de \$250$/);
  const cards = db.raw.prepare(`SELECT code, amount_cents, source, reward_id, owner_customer_id, buyer_customer_id, status, message, expires_at, created_at FROM gift_cards`).all().map((r) => ({ ...r }));
  assert.equal(cards.length, 1);
  assert.deepEqual([cards[0].amount_cents, cards[0].source, cards[0].reward_id, cards[0].owner_customer_id, cards[0].status, cards[0].message], [25_000, 'reward', null, 2, 'active', 'Premio del #1 de «Solsticio rojo»']);
  assert.equal(cards[0].expires_at - cards[0].created_at, 30 * DAY);
  assert.ok(b.award.prize.includes(cards[0].code));
  // the second attempt changes nothing: no second bar
  assert.equal((await post(db, OWNER, 'POST', '/admin/api/game/award', { launchId: id }))[1].error, 'award_exists');
  assert.equal(db.raw.prepare(`SELECT COUNT(*) AS n FROM gift_cards`).get().n, 1);
  assert.ok(events(db).some((e) => e.entity === 'gift_card' && e.field === 'prize_awarded'));
  // the counter finds it and it shows as a game prize
  const look = (await get(db, SALES, `/admin/api/loyalty/cards?code=${cards[0].code}`))[1];
  assert.deepEqual([look.card.source, look.card.balanceCents, look.card.state], ['prize', 25_000, 'active']);
});

test('prize gold bar: with the setting off a launch with a text prize creates no bar; the text and the bar can go together', async () => {
  const db = fixture();
  campaign(db, 'cmp-1'); const id = launchRow(db, { prize: 'Una correa' });
  run(db, id, 1, 90);
  await post(db, OWNER, 'POST', '/admin/api/game/launch/remove', { launchId: id });
  await post(db, OWNER, 'PUT', '/admin/api/game/prize-gift', { enabled: false, amountUsd: '100' });
  const [s, b] = await post(db, OWNER, 'POST', '/admin/api/game/award', { launchId: id });
  assert.equal(s, 200); assert.equal(b.award.prize, 'Una correa');
  assert.equal(db.raw.prepare(`SELECT COUNT(*) AS n FROM gift_cards`).get().n, 0);
  const db2 = fixture();
  campaign(db2, 'cmp-1'); const id2 = launchRow(db2, { prize: 'Una correa' });
  run(db2, id2, 1, 90);
  await post(db2, OWNER, 'POST', '/admin/api/game/launch/remove', { launchId: id2 });
  await post(db2, OWNER, 'PUT', '/admin/api/game/prize-gift', { enabled: true, amountUsd: '100' });
  const [s2, b2] = await post(db2, OWNER, 'POST', '/admin/api/game/award', { launchId: id2 });
  assert.equal(s2, 200); assert.match(b2.award.prize, /^Una correa · Lingote PT-/);
  assert.equal(db2.raw.prepare(`SELECT expires_at FROM gift_cards`).get().expires_at, null); // no vigencia set in Lealtad: it does not expire
});

test('award: the prize of the launch is used when none is sent; a launch whose campaign ended counts; no players, no winner', async () => {
  const db = fixture();
  campaign(db, 'cmp-1', { start: -9 * DAY, end: -1_000 }); campaign(db, 'cmp-2', { start: -9 * DAY, end: -1_000 });
  const a = launchRow(db, { prize: 'Lingote' });
  run(db, a, 3, 20);
  const [s, b] = await post(db, OWNER, 'POST', '/admin/api/game/award', { launchId: a });
  assert.equal(s, 200); assert.equal(b.award.prize, 'Lingote'); assert.equal(b.award.customerId, 3);
  const c = launchRow(db, { campaignId: 'cmp-2', status: 'removed', prize: 'X' });
  assert.equal((await post(db, OWNER, 'POST', '/admin/api/game/award', { launchId: c }))[1].error, 'no_winner');
});

test('the audit trail holds ids and field names only; the area does not open the rest of the admin; removed settings are gone', async () => {
  const db = fixture();
  campaign(db, 'cmp-1');
  await post(db, OWNER, 'POST', '/admin/api/game/launch', L({ prize: 'Premio secreto' }));
  assert.ok(!JSON.stringify(events(db)).includes('secreto'));
  assert.equal((await send(db, SALES, 'GET', '/admin/api/game/nope')).status, 404);
  assert.equal((await send(db, SALES, 'GET', '/admin/api/inventory-secret')).status === 200, false);
  for (const [m, p] of [['GET', '/admin/api/game/settings'], ['PUT', '/admin/api/game/settings'], ['POST', '/admin/api/game/themes/activate']]) assert.equal((await send(db, OWNER, m, p, m === 'GET' ? undefined : {})).status, 404, p);
  assert.equal((await send(db, OWNER, 'GET', '/admin/api/game/board?launchId=999', undefined)).status, 404);
});
