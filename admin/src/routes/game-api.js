// The arcade API of the admin: games, launches, the board of each launch, the prize. Authentication, host, role and CSRF are decided in index.js;
// roles.js maps `/admin/api/game` to every role (the boards) and the owner-only parts (games, launch, themes, award, discard) have their own,
// longer entries. Returns null when the path is not one of its, so api.js keeps matching.
import {
  awardWinner, createLaunch, getPrizeGift, savePrizeGift, discardRun, getAward, getEligibleCampaign, getGame, getLaunch, getRun, getTheme, launchActivity, launchCounts, listEligibleCampaigns,
  listGames, listLaunches, listLaunchPlayers, listLiveLaunches, listPlayerRuns, listThemes, removeLaunch, retireEnded, saveThemeConfig, setLaunchPrize, setLaunchTheme,
} from '../lib/game-db.js';
import { parsePrizeGift, parseAward, parseLaunch, parseLaunchId, parseLaunchParam, parseLaunchPatch, parseRunId, parseThemeEdit, presentAward, presentLaunch, presentPlayer, presentRun, presentTheme } from '../lib/game.js';
import { listSettingRows } from '../lib/loyalty-db.js';
import { newGiftCode } from '../lib/loyalty.js';
import { settingsFrom, usd } from '../../public/admin/loyalty-format.js';
import { fail, json, readJson } from './api.js';

const bad = (e) => fail(e.status, e.code, { fields: e.fields });
const NO = () => fail(405, 'method_not_allowed');

// ── games (owner) ──
async function gamesOut(env, now) {
  await retireEnded(env.DB, now);
  const [games, live, campaigns, themes] = await Promise.all([listGames(env.DB), listLiveLaunches(env.DB), listEligibleCampaigns(env.DB, now), listThemes(env.DB)]);
  const byGame = new Map(live.map((r) => [r.game_id, r]));
  const out = [];
  for (const g of games) {
    const r = byGame.get(g.id);
    if (!r) { out.push({ id: g.id, name: g.name, blurb: g.blurb, live: null }); continue; }
    const l = presentLaunch(r, now);
    const a = await launchActivity(env.DB, l.launchId);
    out.push({ id: g.id, name: g.name, blurb: g.blurb, live: { launchId: l.launchId, campaign: { id: l.campaignId, title: l.campaignTitle, startsAt: l.startsAt, endsAt: l.endsAt }, themeId: l.themeId, themeName: l.themeName, prize: l.prize, visible: l.visible, players: a.players, accepted: a.accepted } });
  }
  const prizeGift = await getPrizeGift(env.DB);
  return json({
    prizeGift,
    games: out,
    campaigns: campaigns.map((c) => ({ id: c.id, title: c.title, startsAt: c.starts_at === null ? null : Number(c.starts_at), endsAt: c.ends_at === null ? null : Number(c.ends_at) })),
    themes: themes.map((t) => { const p = presentTheme(t); return { id: p.id, name: p.name, valid: p.valid, config: p.config }; }), // config draws the preview of a skin
  });
}

async function launchPost(request, env, user) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  const p = parseLaunch(parsed.body);
  if (p.err) return bad(p.err);
  const now = Date.now();
  await retireEnded(env.DB, now);
  if (!(await getGame(env.DB, p.gameId))) return fail(404, 'game_not_found');
  if (!(await getEligibleCampaign(env.DB, p.campaignId, now))) return fail(409, 'campaign_not_available');
  const theme = await getTheme(env.DB, p.themeId);
  if (!theme) return fail(404, 'theme_not_found');
  if (!presentTheme(theme).valid) return fail(409, 'theme_invalid'); // never publish a skin the game cannot draw
  if (!(await createLaunch(env.DB, { ...p, actor: user.email, now }))) return fail(409, 'already_live');
  return gamesOut(env, now);
}

async function launchPatch(request, env, user) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  const p = parseLaunchPatch(parsed.body);
  if (p.err) return p.err.code === 'invalid' && p.err.fields.body === 'nothing_to_change' ? fail(400, 'nothing_to_change') : bad(p.err);
  const now = Date.now();
  await retireEnded(env.DB, now);
  const l = await getLaunch(env.DB, p.launchId);
  if (!l) return fail(404, 'launch_not_found');
  if (p.themeId !== undefined) {
    const theme = await getTheme(env.DB, p.themeId);
    if (!theme) return fail(404, 'theme_not_found');
    if (!presentTheme(theme).valid) return fail(409, 'theme_invalid');
    if (l.status !== 'live') return fail(409, 'launch_not_live');
  }
  if (p.prize !== undefined && (await getAward(env.DB, p.launchId))) return fail(409, 'award_exists');
  if (p.themeId !== undefined) await setLaunchTheme(env.DB, { id: p.launchId, themeId: p.themeId, actor: user.email, now });
  if (p.prize !== undefined) await setLaunchPrize(env.DB, { id: p.launchId, prize: p.prize, actor: user.email, now });
  return gamesOut(env, now);
}

async function launchRemove(request, env, user) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  const p = parseLaunchId(parsed.body);
  if (p.err) return bad(p.err);
  const now = Date.now();
  await retireEnded(env.DB, now);
  if (!(await getLaunch(env.DB, p.launchId))) return fail(404, 'launch_not_found');
  if (!(await removeLaunch(env.DB, { id: p.launchId, actor: user.email, now }))) return fail(409, 'launch_already_removed');
  return gamesOut(env, now);
}

// ── skins (owner): editing one skin's configuration; no screen yet ──
async function themePatch(request, env, user) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  const t = parseThemeEdit(parsed.body);
  if (t.err) return bad(t.err);
  if (!(await getTheme(env.DB, t.id))) return fail(404, 'theme_not_found');
  await saveThemeConfig(env.DB, { id: t.id, config: t.config, actor: user.email, now: Date.now() });
  return json({ themes: (await listThemes(env.DB)).map(presentTheme) });
}

// ── the boards (every role) ──
async function boards(env) {
  const now = Date.now();
  await retireEnded(env.DB, now);
  return json({ launches: (await listLaunches(env.DB)).map((r) => {
    const l = presentLaunch(r, now);
    return { launchId: l.launchId, gameId: l.gameId, gameName: l.gameName, campaignTitle: l.campaignTitle, startsAt: l.startsAt, endsAt: l.endsAt, status: l.status, visible: l.visible, ended: l.ended };
  }) });
}

async function board(env, url) {
  const q = parseLaunchParam(url.searchParams.get('launchId'));
  if (q.err) return bad(q.err);
  const now = Date.now();
  await retireEnded(env.DB, now);
  const row = await getLaunch(env.DB, q.launchId);
  if (!row) return fail(404, 'launch_not_found');
  const l = presentLaunch(row, now);
  const [players, counts, award] = await Promise.all([listLaunchPlayers(env.DB, l.launchId, 10), launchCounts(env.DB, l.launchId), getAward(env.DB, l.launchId)]);
  return json({
    launch: { launchId: l.launchId, gameName: l.gameName, campaignTitle: l.campaignTitle, startsAt: l.startsAt, endsAt: l.endsAt, status: l.status, visible: l.visible, ended: l.ended, themeName: l.themeName },
    players: players.map((r, i) => presentPlayer(r, i + 1)), counts, award: presentAward(award), prize: l.prize, prizeGift: await getPrizeGift(env.DB),
    awardable: !award && (l.status === 'removed' || l.ended) && players.length > 0,
  });
}

async function runs(env, url) {
  const q = parseLaunchParam(url.searchParams.get('launchId'));
  const id = Number(url.searchParams.get('customerId'));
  if (q.err) return bad(q.err);
  if (!Number.isInteger(id) || id < 1) return fail(400, 'invalid', { fields: { customerId: 'invalid' } });
  return json({ runs: (await listPlayerRuns(env.DB, q.launchId, id)).map(presentRun) });
}

async function runDiscard(request, env, user) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  const r = parseRunId(parsed.body);
  if (r.err) return bad(r.err);
  if (!(await getRun(env.DB, r.runId))) return fail(404, 'run_not_found');
  if (!(await discardRun(env.DB, { id: r.runId, actor: user.email, now: Date.now() }))) return fail(409, 'run_not_discardable');
  return json({ ok: true });
}

async function prizeGiftPut(request, env, user) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  const p = parsePrizeGift(parsed.body);
  if (p.err) return bad(p.err);
  await savePrizeGift(env.DB, { ...p, actor: user.email, now: Date.now() });
  return json({ prizeGift: await getPrizeGift(env.DB) });
}

async function award(request, env, user) {
  const parsed = await readJson(request);
  if (parsed.err) return parsed.err;
  const a = parseAward(parsed.body);
  if (a.err) return bad(a.err);
  const now = Date.now();
  await retireEnded(env.DB, now);
  const row = await getLaunch(env.DB, a.launchId);
  if (!row) return fail(404, 'launch_not_found');
  const l = presentLaunch(row, now);
  if (l.status === 'live' && !l.ended) return fail(409, 'award_launch_open'); // a prize is decided when the launch is over
  if (await getAward(env.DB, a.launchId)) return fail(409, 'award_exists');
  const [top] = await listLaunchPlayers(env.DB, a.launchId, 1); // the winner is read here, never sent by the browser
  if (!top) return fail(409, 'no_winner');
  const pg = await getPrizeGift(env.DB);
  const text = a.prize || l.prize;
  if (!text && !pg.enabled) return fail(409, 'prize_unset'); // never invent a prize
  let gift = null; let prize = text;
  if (pg.enabled) {
    const days = settingsFrom(await listSettingRows(env.DB)).giftExpiryDays; // a prize bar lasts as long as any new bar (Admin → Lealtad)
    gift = { code: newGiftCode(), cents: pg.amountCents, expiresAt: days ? now + days * 86_400_000 : null, message: `Premio del #1 de «${l.campaignTitle}»` };
    prize = [text, `Lingote ${gift.code} de ${usd(gift.cents)}`].filter(Boolean).join(' · ');
  }
  if (!(await awardWinner(env.DB, { launchId: a.launchId, customerId: top.cid, prize, gift, actor: user.email, now }))) return fail(409, 'award_exists');
  return json({ award: presentAward(await getAward(env.DB, a.launchId)) });
}

export async function handleGame(request, env, user, path, url) {
  if (path !== '/admin/api/game' && !path.startsWith('/admin/api/game/')) return null;
  const method = request.method;
  const GET = method === 'GET';
  const POST = method === 'POST';
  const sub = path.slice('/admin/api/game'.length);
  if (sub === '/games') return GET ? gamesOut(env, Date.now()) : NO();
  if (sub === '/launch') return POST ? launchPost(request, env, user) : method === 'PATCH' ? launchPatch(request, env, user) : NO();
  if (sub === '/launch/remove') return POST ? launchRemove(request, env, user) : NO();
  if (sub === '/boards') return GET ? boards(env) : NO();
  if (sub === '/board') return GET ? board(env, url) : NO();
  if (sub === '/runs') return GET ? runs(env, url) : NO();
  if (sub === '/runs/discard') return POST ? runDiscard(request, env, user) : NO();
  if (sub === '/award') return POST ? award(request, env, user) : NO();
  if (sub === '/prize-gift') return method === 'PUT' ? prizeGiftPut(request, env, user) : NO();
  if (sub === '/themes') return method === 'PATCH' ? themePatch(request, env, user) : NO();
  return fail(404, 'not_found');
}
