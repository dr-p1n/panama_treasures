// The arcade of the admin (launches, boards, prizes): parsers for what the team sends, presenters for what the screens draw. Pure, no SQL, no I/O.
import { cleanText } from './validate.js';
import { parseUsdToCents } from '../../public/admin/loyalty-format.js';
import { HATS, OBSTACLE_SHAPES, parseThemeConfig, publicName } from '../../public/admin/game-format.js';

export { parseThemeConfig, publicName };
const err = (fields, status = 400) => ({ err: { status, code: 'invalid', fields } });
const only = (body, allowed) => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { bad: { body: 'object' } };
  const unknown = Object.keys(body).filter((k) => !allowed.includes(k));
  return unknown.length ? { bad: Object.fromEntries(unknown.map((k) => [k, 'unknown'])) } : {};
};
const intIn = (v, min, max) => (Number.isInteger(v) && v >= min && v <= max ? v : null);
const THEME_ID = /^[a-z0-9][a-z0-9-]{0,39}$/;

/** { id, config } from PATCH /game/themes: the owner edits a skin. The config is validated like the customer site does; nothing is guessed. */
export function parseThemeEdit(body) {
  const o = only(body, ['id', 'config']);
  if (o.bad) return err(o.bad);
  if (typeof body.id !== 'string' || !THEME_ID.test(body.id)) return err({ id: 'invalid' });
  const p = parseThemeConfig(body.config);
  if (!p.ok) return err(Object.fromEntries(p.fields.map((f) => [f, 'invalid'])));
  return { id: body.id, config: p.config };
}

const LAUNCH_ID = (v) => intIn(v, 1, 1e12);
const prizeOf = (v) => (typeof v === 'string' && v.length <= 120 ? { ok: true, prize: cleanText(v, 120) } : { ok: false });
const idText = (v) => (typeof v === 'string' && THEME_ID.test(v) ? v : null);

/** POST /game/launch: { gameId, campaignId, themeId, prize? }. A prize left empty means the table promises nothing. */
export function parseLaunch(body) {
  const o = only(body, ['gameId', 'campaignId', 'themeId', 'prize']);
  if (o.bad) return err(o.bad);
  const fields = {};
  const gameId = idText(body.gameId); if (!gameId) fields.gameId = 'invalid';
  const campaignId = typeof body.campaignId === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(body.campaignId) ? body.campaignId : null; if (!campaignId) fields.campaignId = 'invalid';
  const themeId = idText(body.themeId); if (!themeId) fields.themeId = 'invalid';
  let prize = '';
  if (body.prize !== undefined && body.prize !== null) { const p = prizeOf(body.prize); if (p.ok) prize = p.prize; else fields.prize = 'invalid'; }
  return Object.keys(fields).length ? err(fields) : { gameId, campaignId, themeId, prize };
}

/** PATCH /game/launch: { launchId, themeId?, prize? }, at least one of the two. */
export function parseLaunchPatch(body) {
  const o = only(body, ['launchId', 'themeId', 'prize']);
  if (o.bad) return err(o.bad);
  const launchId = LAUNCH_ID(body.launchId);
  if (!launchId) return err({ launchId: 'invalid' });
  const out = { launchId };
  if (body.themeId !== undefined) { const t = idText(body.themeId); if (!t) return err({ themeId: 'invalid' }); out.themeId = t; }
  if (body.prize !== undefined) { const p = prizeOf(body.prize); if (!p.ok) return err({ prize: 'invalid' }); out.prize = p.prize; }
  return 'themeId' in out || 'prize' in out ? out : err({ body: 'nothing_to_change' });
}

/** { launchId } from POST /game/launch/remove. */
export function parseLaunchId(body) {
  const o = only(body, ['launchId']);
  if (o.bad) return err(o.bad);
  const launchId = LAUNCH_ID(body.launchId);
  return launchId ? { launchId } : err({ launchId: 'invalid' });
}

/** `?launchId=N` → N; absent or invalid → { err }. */
export function parseLaunchParam(raw) {
  const n = Number(raw);
  return raw !== null && raw !== '' && Number.isInteger(n) && n >= 1 && n <= 1e12 ? { launchId: n } : err({ launchId: 'invalid' });
}

/**
 * PUT /game/prize-gift: { enabled: boolean, amountUsd?: whole dollars }. The owner decides whether the #1 of a launch also gets a gold bar and for how much.
 * With it on the amount is required; with it off a missing amount keeps the stored one. Whole dollars, $1 to $10,000.
 */
export const PRIZE_GIFT_MIN_CENTS = 100;
export const PRIZE_GIFT_MAX_CENTS = 1_000_000;
export function parsePrizeGift(body) {
  const o = only(body, ['enabled', 'amountUsd']);
  if (o.bad) return err(o.bad);
  if (typeof body.enabled !== 'boolean') return err({ enabled: 'invalid' });
  const given = body.amountUsd !== undefined && body.amountUsd !== null && body.amountUsd !== '';
  if (!given) return body.enabled ? err({ amountUsd: 'invalid' }) : { enabled: false, amountCents: null };
  const c = parseUsdToCents(body.amountUsd);
  if (!c || c % 100 !== 0 || c < PRIZE_GIFT_MIN_CENTS || c > PRIZE_GIFT_MAX_CENTS) return err({ amountUsd: 'invalid' });
  return { enabled: body.enabled, amountCents: c };
}

/** { launchId, prize? } from POST /game/award. The WINNER is never sent: the server reads who is #1 itself. */
export function parseAward(body) {
  const o = only(body, ['launchId', 'prize']);
  if (o.bad) return err(o.bad);
  const launchId = LAUNCH_ID(body.launchId);
  if (!launchId) return err({ launchId: 'invalid' });
  if (body.prize === undefined) return { launchId, prize: '' };
  const p = prizeOf(body.prize);
  return p.ok ? { launchId, prize: p.prize } : err({ prize: 'invalid' });
}

export function parseRunId(body) {
  const o = only(body, ['runId']);
  if (o.bad) return err(o.bad);
  const id = intIn(body.runId, 1, 1e12);
  return id ? { runId: id } : err({ id: 'invalid' });
}

// ── presenters (camelCase for the screens) ──
export const HAT_VALUES = HATS; export const SHAPE_VALUES = OBSTACLE_SHAPES;
export function presentTheme(r) {
  const p = parseThemeConfig(r.config_json);
  return { id: r.id, name: r.name, valid: p.ok, config: p.ok ? p.config : null, updatedBy: r.updated_by, updatedAt: r.updated_at };
}
export const presentRun = (r) => ({
  id: r.id, themeId: r.theme_id, startedAt: r.started_at, finishedAt: r.finished_at ?? null, durationMs: r.finished_at ? r.finished_at - r.started_at : null,
  silver: r.coins_silver, gold: r.coins_gold, diamond: r.coins_diamond, score: r.score, status: r.status,
});
export const presentPlayer = (r, rank) => ({
  rank, customerId: r.cid, name: r.name || '', publicName: publicName(r.name), email: r.email || '', whatsapp: r.whatsapp || '',
  bestScore: Number(r.best), runs: Number(r.runs), firstAt: r.first_at,
});
export const presentAward = (a) => (a ? { customerId: a.customer_id, name: a.name || '', email: a.email || '', whatsapp: a.whatsapp || '', prize: a.prize, awardedBy: a.awarded_by, awardedAt: a.awarded_at } : null);
const asMs = (v) => (v === null || v === undefined ? null : Number(v));
/** A launch row (joined with its game and campaign) → what the screens draw. `visible` = the customer sees it now. */
export function presentLaunch(r, now) {
  const startsAt = asMs(r.starts_at); const endsAt = asMs(r.ends_at);
  const started = startsAt === null || startsAt <= now; const ended = endsAt !== null && endsAt <= now;
  return {
    launchId: Number(r.id), gameId: r.game_id, gameName: r.game_name, campaignId: r.campaign_id, campaignTitle: r.campaign_title, startsAt, endsAt,
    themeId: r.theme_id, themeName: r.theme_name || r.theme_id, prize: r.prize, status: r.status, launchedBy: r.launched_by, launchedAt: Number(r.launched_at),
    removedBy: r.removed_by ?? null, removedAt: asMs(r.removed_at), ended, visible: r.status === 'live' && r.campaign_status === 'ready' && started && !ended,
  };
}
