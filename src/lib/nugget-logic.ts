// La carrera de Nugget (Panama Treasures 3.0), pure: the rules the game routes use. No imports (type-only at most), so `node --test` runs it without
// Next (scripts/test-nugget.mjs). The browser game imports the SAME course generator, so what the server checks is what the player flew.
//
// What this guarantees (each has a test):
//  * The SERVER opens a run: it stores the start time and derives the course seed from HMAC(secret, run id). The browser cannot choose its seed,
//    and the seed is never stored (it is recomputed when the run closes).
//  * The SERVER measures the duration (close time - open time). The score is recomputed from the coins (silver 1, gold 3, diamond 10) and must fit
//    inside what the seeded course holds for that duration: every coin type is bounded by the coins of the obstacles that could have been reached.
//  * One run closes once (a guarded UPDATE ... WHERE status = 'open').
//  * The game pays NO loyalty points: the score ("puntos") only ranks the table.
//  * The game is an arcade piece: it is playable only while a LAUNCH is live (a launch ties the game to an admin campaign, between its dates). Every run is
//    stored with its launch, forever; the table shows only first name + last initial, only accepted runs, best single run of the campaign per player,
//    and customers see it only while the launch is live.
import type { Db } from './account-logic';
import type { DbBatch, Stmt } from './loyalty-logic';

export const DAY_MS = 86_400_000;
const PANAMA_OFFSET_MS = 5 * 3_600_000; // UTC-5, no DST

export const COIN_VALUE = { plata: 1, oro: 3, diamante: 10 } as const;
export type CoinType = keyof typeof COIN_VALUE;

// Course geometry and timing, taken from the approved design (artboard NuggetGame) and the v55 prototype. The browser uses the same numbers.
export const W = 350;
export const H = 550;
export const GAP = 170;
export const SPEED = 2.6;           // px per frame at 60 fps (the browser scales by dt)
export const SPAWN_AHEAD = 210;     // a new obstacle appears when the last one is this far from the right edge
export const SPAWN_X = W + 10;
export const NUGGET_X = 92;         // x of Nugget's center
export const FRAME_MS = 1000 / 60;
/** Time between two obstacles: (SPAWN_X - (W - SPAWN_AHEAD)) / SPEED frames. */
export const OBSTACLE_EVERY_MS = Math.ceil((SPAWN_X - (W - SPAWN_AHEAD)) / SPEED) * FRAME_MS;
/** Nugget cannot touch the first coin before it travels from the spawn point to him. */
export const FIRST_COIN_MS = ((SPAWN_X + 32 - NUGGET_X) / SPEED) * FRAME_MS;
/** Slack for the network and the first tap (the run opens when the player taps, but the reply takes time). */
export const SLACK_MS = 1500;
/** A run left open longer than this is refused (nobody flies this long: it only buys a bigger bound). */
export const MAX_RUN_MS = 10 * 60_000;
export const MAX_THEME_CONFIG_BYTES = 4000;

// ───────────────────────────── time ─────────────────────────────

/** Panama date `YYYY-MM-DD` of an instant. */
export function panamaDate(now: number): string {
  return new Date(now - PANAMA_OFFSET_MS).toISOString().slice(0, 10);
}
/** Unix ms of the start (00:00 Panama) of the Panama day that contains `now`. */
export function panamaDayStart(now: number): number {
  return Math.floor((now - PANAMA_OFFSET_MS) / DAY_MS) * DAY_MS + PANAMA_OFFSET_MS;
}
/** Monday of that Panama week, `YYYY-MM-DD`. */
export function weekStart(now: number): string {
  const d = new Date(now - PANAMA_OFFSET_MS);
  const back = (d.getUTCDay() + 6) % 7; // Monday = 0
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - back)).toISOString().slice(0, 10);
}
/** The week as a [from, to) range of unix ms, from its Monday string. */
export function weekRange(week: string): { from: number; to: number } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(week)) return null;
  const t = Date.parse(`${week}T00:00:00Z`);
  if (!Number.isFinite(t) || new Date(t).getUTCDay() !== 1) return null;
  return { from: t + PANAMA_OFFSET_MS, to: t + 7 * DAY_MS + PANAMA_OFFSET_MS };
}

// ───────────────────────────── seed and course ─────────────────────────────

/** Small, fast, well-known 32-bit generator. The browser and the server must draw in the same order. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hex = (buf: ArrayBuffer): string => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');

/** The seed (unsigned 32-bit) of a run: first 4 bytes of HMAC-SHA256(secret, "nugget:<runId>:<customerId>"). null when there is no secret. */
export async function seedForRun(secret: string | undefined, runId: number, customerId: number): Promise<number | null> {
  if (!secret || secret.length < 16) return null;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = hex(await crypto.subtle.sign('HMAC', key, enc.encode(`nugget:${runId}:${customerId}`)));
  return parseInt(mac.slice(0, 8), 16) >>> 0;
}

// The surprise pickup (sobre rojo / media de Navidad / cofre, by skin): the same one for every skin, so the course and the judge never depend on the skin.
// It comes from the seed (so the server knows where it can be) and gives ONE of three effects, at random.
export const EFFECTS = ['x3', 'freeze', 'life'] as const;
export type Effect = (typeof EFFECTS)[number];
export const CHEST_CHANCE = 0.1;      // about 1 obstacle in 10 carries one (a surprise every ~14 s of flight)
export const X3_MS = 10_000;          // every point earned in this window counts triple
export const FREEZE_MS = 8_000;       // the gaps stop swinging
export const GRACE_FRAMES = 90;       // after an extra life saves Nugget he cannot be hurt for 1.5 s
export interface ChestPlan { dx: number; dy: number; effect: Effect }
export interface CoinPlan { dx: number; y: number; type: CoinType; gap: boolean }
export interface ObstaclePlan {
  gapY: number; moving: boolean; phase: number; kindTop: number; kindBottom: number;
  coins: CoinPlan[];
  chest: ChestPlan | null;
  count: { plata: number; oro: number; diamante: number };
}

/**
 * Obstacle number `index` of a course. Pure function of (seed, index): every obstacle draws from its own generator, so the browser can build
 * obstacle 40 without building 0-39, and the server can sum the coins of obstacles 0..n-1.
 * Draw order is part of the contract (do not reorder; new draws go at the END): gapY, trailY, arc, goldRun, diamond, moving, phase, top kind, bottom kind,
 * chest?, chest effect, chest side.
 */
export function obstacleAt(seed: number, index: number, topKinds = 1, bottomKinds = 1): ObstaclePlan {
  const rnd = mulberry32((seed ^ Math.imul(index + 1, 0x9e3779b1)) >>> 0);
  const gapY = 70 + rnd() * (H - 70 - GAP - 70);
  const trailY = 110 + rnd() * (H - 240);
  const arc = rnd() < 0.5 ? -1 : 1;
  const goldRun = rnd() < 0.4;
  const diamond = rnd() < 0.18;
  const moving = rnd() < 0.35; // about 1 in 3, per the brief
  const phase = rnd() * 6;
  const kindTop = Math.floor(rnd() * Math.max(1, topKinds));
  const kindBottom = Math.floor(rnd() * Math.max(1, bottomKinds));
  const coins: CoinPlan[] = [{ dx: 32, y: 0, type: 'oro', gap: true }];
  for (let k = 0; k < 6; k++) {
    let type: CoinType = 'plata';
    if (goldRun && (k === 2 || k === 3)) type = 'oro';
    if (diamond && k === 3) type = 'diamante';
    coins.push({ dx: 92 + k * 18, y: trailY + arc * Math.sin((k / 5) * Math.PI) * 50, type, gap: false });
  }
  const count = { plata: 0, oro: 0, diamante: 0 };
  for (const c of coins) count[c.type] += 1;
  const hasChest = rnd() < CHEST_CHANCE;
  const effect = EFFECTS[Math.floor(rnd() * EFFECTS.length)];
  const side = rnd() < 0.5 ? -1 : 1;
  // inside the gap, 50 px above or below its middle (the gold coin sits in the middle): always reachable, but it asks Nugget to move
  const chest: ChestPlan | null = hasChest ? { dx: 32, dy: side * 50, effect } : null;
  return { gapY, moving, phase, kindTop, kindBottom, coins, chest, count };
}

/** How many obstacles can have had their coins reached after `durationMs` of flight (generous: it only has to never refuse a real run). */
export function reachableObstacles(durationMs: number): number {
  const t = durationMs + SLACK_MS - FIRST_COIN_MS;
  if (t < 0) return 0;
  return Math.floor(t / OBSTACLE_EVERY_MS) + 1;
}

/** The most coins of each type the seeded course holds in the first `n` obstacles. */
export function courseTotals(seed: number, n: number): { plata: number; oro: number; diamante: number } {
  const t = { plata: 0, oro: 0, diamante: 0 };
  for (let i = 0; i < n; i++) {
    const c = obstacleAt(seed, i).count;
    t.plata += c.plata; t.oro += c.oro; t.diamante += c.diamante;
  }
  return t;
}

export const scoreOf = (c: { plata: number; oro: number; diamante: number }): number =>
  c.plata * COIN_VALUE.plata + c.oro * COIN_VALUE.oro + c.diamante * COIN_VALUE.diamante;

export interface Coins { plata: number; oro: number; diamante: number }
/** `x3` = the part of the coins that were picked up while the x3 effect was running (each of those counts triple: two extra times its value). */
export interface Claim extends Coins { x3?: Coins }

export const NO_COINS: Coins = { plata: 0, oro: 0, diamante: 0 };
/** The points of a run: every coin once, plus two more times the coins taken under x3 (so they count triple). */
export const claimScore = (c: Claim): number => scoreOf(c) + 2 * scoreOf(c.x3 ?? NO_COINS);

const count = (v: unknown): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 100_000 ? v : null);

function parseCoins(o: unknown): Coins | null {
  const b = (o ?? {}) as Record<string, unknown>;
  const plata = count(b.plata), oro = count(b.oro), diamante = count(b.diamante);
  return plata === null || oro === null || diamante === null ? null : { plata, oro, diamante };
}

/** The body of "close run": `{ runId, plata, oro, diamante, x3?: { plata, oro, diamante } }`. Anything else is refused. */
export function parseClose(body: unknown): { ok: true; runId: number; claim: Claim } | { ok: false } {
  const b = (body ?? {}) as Record<string, unknown>;
  const runId = count(b.runId);
  const coins = parseCoins(b);
  if (!runId || !coins) return { ok: false };
  if (b.x3 === undefined) return { ok: true, runId, claim: coins };
  const x3 = parseCoins(b.x3);
  if (!x3) return { ok: false };
  return { ok: true, runId, claim: { ...coins, x3 } };
}

export type Verdict = { ok: true; score: number } | { ok: false; reason: 'too_long' | 'too_fast' | 'beyond_course' };

/** How many obstacles after a chest can fall inside its x3 window (+1 of slack). */
export const X3_OBSTACLES = Math.ceil(X3_MS / OBSTACLE_EVERY_MS) + 1;

/** The most coins that could have been taken under x3: those of the obstacles inside the window that follows each x3 chest within the first `n` obstacles. */
export function x3Totals(seed: number, n: number): Coins {
  const t = { plata: 0, oro: 0, diamante: 0 };
  const counted = new Set<number>();
  for (let i = 0; i < n; i++) {
    if (obstacleAt(seed, i).chest?.effect !== 'x3') continue;
    for (let j = i; j <= i + X3_OBSTACLES && j < n; j++) {
      if (counted.has(j)) continue;
      counted.add(j);
      const c = obstacleAt(seed, j).count;
      t.plata += c.plata; t.oro += c.oro; t.diamante += c.diamante;
    }
  }
  return t;
}

/** Is this claim possible for this seed after this (server-measured) duration? */
export function judgeRun(seed: number, durationMs: number, claim: Claim): Verdict {
  if (durationMs > MAX_RUN_MS) return { ok: false, reason: 'too_long' };
  const score = claimScore(claim);
  const n = reachableObstacles(durationMs);
  if (score > 0 && n === 0) return { ok: false, reason: 'too_fast' };
  const t = courseTotals(seed, n);
  if (claim.plata > t.plata || claim.oro > t.oro || claim.diamante > t.diamante) return { ok: false, reason: 'beyond_course' };
  if (claim.x3) {
    const x = claim.x3, b = x3Totals(seed, n);
    // the x3 coins are a part of the coins, and only exist after an x3 chest the seed really holds
    if (x.plata > claim.plata || x.oro > claim.oro || x.diamante > claim.diamante) return { ok: false, reason: 'beyond_course' };
    if (x.plata > b.plata || x.oro > b.oro || x.diamante > b.diamante) return { ok: false, reason: 'beyond_course' };
  }
  return { ok: true, score };
}

// ───────────────────────────── settings, points ─────────────────────────────

// ───────────────────────────── names ─────────────────────────────

/** "María Pérez Gómez" → "María P." ; one word → that word ; empty → "Jugador". Never shows more than the first name and one initial. */
export function publicName(full: string | null | undefined): string {
  const parts = String(full ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'Jugador';
  const first = parts[0].slice(0, 20);
  if (parts.length === 1) return first;
  const initial = Array.from(parts[1])[0]?.toUpperCase() ?? '';
  return initial ? `${first} ${initial}.` : first;
}

// ───────────────────────────── themes (skins) ─────────────────────────────

export const HATS = ['santa', 'helmet', 'party'] as const;
export const OBSTACLE_SHAPES = ['cane', 'tree', 'snowman', 'blocks', 'spike', 'saw'] as const;
const COLOR = /^#[0-9a-fA-F]{6}$/;

export interface ThemeConfig {
  label: string; bg: string; ground: string; hat: (typeof HATS)[number]; parts: string[]; partAlpha: number; hint: string;
  top: (typeof OBSTACLE_SHAPES)[number][]; bottom: (typeof OBSTACLE_SHAPES)[number][];
}

const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max) : '');

/** A skin is DATA: colors, a hat and a list of obstacle shapes the game already knows how to draw. Anything else is refused (never guessed). */
export function parseThemeConfig(raw: unknown): { ok: true; config: ThemeConfig } | { ok: false; fields: string[] } {
  let v: unknown = raw;
  if (typeof raw === 'string') {
    if (raw.length > MAX_THEME_CONFIG_BYTES) return { ok: false, fields: ['config'] };
    try { v = JSON.parse(raw); } catch { return { ok: false, fields: ['config'] }; }
  }
  const o = (v ?? {}) as Record<string, unknown>;
  const bad: string[] = [];
  const label = text(o.label, 40); if (!label) bad.push('label');
  const hint = text(o.hint, 140); if (!hint) bad.push('hint');
  const bg = typeof o.bg === 'string' && COLOR.test(o.bg) ? o.bg : ''; if (!bg) bad.push('bg');
  const ground = typeof o.ground === 'string' && COLOR.test(o.ground) ? o.ground : ''; if (!ground) bad.push('ground');
  const hat = (HATS as readonly string[]).includes(o.hat as string) ? (o.hat as ThemeConfig['hat']) : null; if (!hat) bad.push('hat');
  const parts = Array.isArray(o.parts) ? o.parts.filter((c): c is string => typeof c === 'string' && COLOR.test(c)).slice(0, 6) : []; if (!parts.length) bad.push('parts');
  const alpha = Number(o.partAlpha); if (!(alpha >= 0.05 && alpha <= 1)) bad.push('partAlpha');
  const shapes = (l: unknown): ThemeConfig['top'] => (Array.isArray(l) ? l.filter((s): s is ThemeConfig['top'][number] => (OBSTACLE_SHAPES as readonly string[]).includes(s as string)).slice(0, 6) : []);
  const top = shapes(o.top); if (!top.length) bad.push('top');
  const bottom = shapes(o.bottom); if (!bottom.length) bad.push('bottom');
  if (bad.length || !hat) return { ok: false, fields: bad };
  return { ok: true, config: { label, bg, ground, hat, parts, partAlpha: alpha, hint, top, bottom } };
}

export interface ThemeView { id: string; config: ThemeConfig }

/** A launch the customers can play right now: the game's launch is 'live' AND its campaign is 'ready' and between its dates. */
export interface LiveLaunch { id: number; gameId: string; themeId: string; prize: string; campaign: { id: string; title: string; endsAt: number | null } }

const LIVE_SQL = `SELECT l.id, l.game_id, l.theme_id, l.prize, c.id AS cid, COALESCE(NULLIF(c.title_es, ''), NULLIF(c.title_en, ''), c.slug) AS title, c.ends_at
                    FROM arcade_launches l JOIN campaigns c ON c.id = l.campaign_id
                   WHERE l.status = 'live' AND c.status = 'ready' AND (c.starts_at IS NULL OR c.starts_at <= ?) AND (c.ends_at IS NULL OR c.ends_at > ?)`;
type LiveRow = { id: number; game_id: string; theme_id: string; prize: string; cid: string; title: string; ends_at: number | null };
const liveOf = (r: LiveRow): LiveLaunch => ({ id: Number(r.id), gameId: r.game_id, themeId: r.theme_id, prize: text(r.prize, 120), campaign: { id: r.cid, title: r.title, endsAt: r.ends_at === null ? null : Number(r.ends_at) } });

export async function getLiveLaunch(db: Db, gameId: string, now: number): Promise<LiveLaunch | null> {
  const r = await prep(db, `${LIVE_SQL} AND l.game_id = ? ORDER BY l.id DESC LIMIT 1`).bind(now, now, gameId).first<LiveRow>();
  return r ? liveOf(r) : null;
}

export interface ArcadeGameView { id: string; name: string; blurb: string; campaign: { title: string; endsAt: number | null } }

/** What the customer sees in the arcade: the games with a live launch, nothing else. */
export async function listLiveGames(db: Db, now: number): Promise<ArcadeGameView[]> {
  const rows = await prep(db, `SELECT g.id, g.name, g.blurb, x.title, x.ends_at FROM (${LIVE_SQL}) x JOIN arcade_games g ON g.id = x.game_id ORDER BY x.id DESC`).bind(now, now)
    .all<{ id: string; name: string; blurb: string; title: string; ends_at: number | null }>();
  return (rows.results ?? []).map((r) => ({ id: r.id, name: r.name, blurb: r.blurb, campaign: { title: r.title, endsAt: r.ends_at === null ? null : Number(r.ends_at) } }));
}

export async function getLiveTheme(db: Db, launch: LiveLaunch): Promise<ThemeView | null> {
  const row = await prep(db, `SELECT id, config_json FROM game_themes WHERE id = ?`).bind(launch.themeId).first<{ id: string; config_json: string }>();
  if (!row) return null;
  const p = parseThemeConfig(row.config_json);
  return p.ok ? { id: row.id, config: p.config } : null;
}

// ───────────────────────────── db helpers ─────────────────────────────

type Prepared = { bind(...values: unknown[]): Stmt };
const prep = (db: Db, sql: string): Prepared => db.prepare(sql) as unknown as Prepared;

// ───────────────────────────── open a run ─────────────────────────────

export const NUGGET_ID = 'nugget-racing';

export type OpenResult =
  | { status: 200; body: { ok: true; runId: number; seed: number; theme: ThemeView; launchId: number } }
  | { status: 409 | 503; body: { ok: false; error: 'not_live' | 'not_configured' | 'unavailable' } };

/**
 * The player taps "start": the server writes the run (its clock is the clock that counts) and answers with the seed. It only opens while the game has
 * a live launch (a campaign between its dates). A run the player left open (closed tab) is retired as rejected, so one player has at most one open run
 * and cannot stockpile open runs to buy a bigger time bound.
 */
export async function openRun(args: { db: DbBatch | undefined; customerId: number; secret: string | undefined; now: number }): Promise<OpenResult> {
  const { db, customerId, secret, now } = args;
  if (!db) return { status: 503, body: { ok: false, error: 'unavailable' } };
  try {
    const launch = await getLiveLaunch(db, NUGGET_ID, now);
    const theme = launch ? await getLiveTheme(db, launch) : null;
    if (!launch || !theme) return { status: 409, body: { ok: false, error: 'not_live' } };
    if (!secret || secret.length < 16) return { status: 503, body: { ok: false, error: 'not_configured' } };
    const res = await db.batch([
      prep(db, `UPDATE game_runs SET status = 'rejected', finished_at = ? WHERE customer_id = ? AND status = 'open'`).bind(now, customerId),
      prep(db, `INSERT INTO game_runs (customer_id, theme_id, started_at, week_start, launch_id) VALUES (?, ?, ?, ?, ?)`).bind(customerId, theme.id, now, weekStart(now), launch.id),
    ]);
    const runId = Number(res[1]?.meta?.last_row_id ?? 0);
    const seed = await seedForRun(secret, runId, customerId);
    if (!runId || seed === null) return { status: 503, body: { ok: false, error: 'unavailable' } };
    return { status: 200, body: { ok: true, runId, seed, theme, launchId: launch.id } };
  } catch {
    return { status: 503, body: { ok: false, error: 'unavailable' } };
  }
}

// ───────────────────────────── close a run ─────────────────────────────

export type CloseResult =
  | { status: 200; body: { ok: true; score: number; best: number; campaignBest: number } }
  | { status: 400 | 404 | 409 | 422 | 503; body: { ok: false; error: string } };

/**
 * Close a run with the coins the player says it collected: one guarded UPDATE ... WHERE status = 'open' (the run closes once). An implausible claim
 * closes the run as 'rejected' (it never ranks). A run that was opened under a launch is still saved and ranked under that launch even if the launch
 * ended while the player was flying. The game pays no loyalty points.
 */
export async function closeRun(args: { db: DbBatch | undefined; customerId: number; body: unknown; secret: string | undefined; now: number }): Promise<CloseResult> {
  const { db, customerId, now } = args;
  if (!db) return { status: 503, body: { ok: false, error: 'unavailable' } };
  const parsed = parseClose(args.body);
  if (!parsed.ok) return { status: 400, body: { ok: false, error: 'invalid' } };
  try {
    const run = await prep(db, `SELECT id, started_at, status, launch_id FROM game_runs WHERE id = ? AND customer_id = ?`).bind(parsed.runId, customerId)
      .first<{ id: number; started_at: number; status: string; launch_id: number | null }>();
    if (!run) return { status: 404, body: { ok: false, error: 'not_found' } };
    if (run.status !== 'open') return { status: 409, body: { ok: false, error: 'already_closed' } };
    const seed = await seedForRun(args.secret, run.id, customerId);
    if (seed === null) return { status: 503, body: { ok: false, error: 'not_configured' } };

    const verdict = judgeRun(seed, Math.max(0, now - run.started_at), parsed.claim);
    if (!verdict.ok) {
      await prep(db, `UPDATE game_runs SET status = 'rejected', finished_at = ? WHERE id = ? AND customer_id = ? AND status = 'open'`).bind(now, run.id, customerId).run();
      return { status: 422, body: { ok: false, error: verdict.reason } };
    }
    const res = await prep(db, `UPDATE game_runs SET status = 'accepted', finished_at = ?, coins_silver = ?, coins_gold = ?, coins_diamond = ?, score = ?
                                 WHERE id = ? AND customer_id = ? AND status = 'open'`)
      .bind(now, parsed.claim.plata, parsed.claim.oro, parsed.claim.diamante, verdict.score, run.id, customerId).run();
    if (Number(res.meta?.changes ?? 0) !== 1) return { status: 409, body: { ok: false, error: 'already_closed' } };
    const best = await bestScores(db, customerId, run.launch_id);
    return { status: 200, body: { ok: true, score: verdict.score, ...best } };
  } catch {
    return { status: 503, body: { ok: false, error: 'unavailable' } };
  }
}

async function bestScores(db: Db, customerId: number, launchId: number | null): Promise<{ best: number; campaignBest: number }> {
  const r = await prep(db, `SELECT COALESCE(MAX(score), 0) AS best, COALESCE(MAX(CASE WHEN launch_id = ? THEN score END), 0) AS cb
                              FROM game_runs WHERE customer_id = ? AND status = 'accepted'`).bind(launchId, customerId).first<{ best: number; cb: number }>();
  return { best: Number(r?.best ?? 0), campaignBest: Number(r?.cb ?? 0) };
}

// ───────────────────────────── the campaign table ─────────────────────────────

export interface BoardRow { rank: number; name: string; score: number; you: boolean }
export interface BoardView {
  theme: { id: string; label: string; config: ThemeConfig } | null; top: BoardRow[];
  /** How many players have an accepted run in the live launch (the table's "of N players"). */
  players: number;
  you: { best: number; campaignBest: number; rank: number | null };
  prize: string;
  /** The live launch's campaign. null = the game is not live: no table, no skin, nothing to play. */
  campaign: { id: string; title: string; endsAt: number | null } | null;
}

/** Best accepted run per player in the live launch; ties go to whoever got there first. Names are first name + last initial. */
export async function getBoard(db: Db, customerId: number | null, now: number): Promise<BoardView> {
  const launch = await getLiveLaunch(db, NUGGET_ID, now);
  if (!launch) return { theme: null, top: [], players: 0, you: { best: 0, campaignBest: 0, rank: null }, prize: '', campaign: null };
  const rows = await prep(db, `
    SELECT g.customer_id AS cid, c.name AS name, MAX(g.score) AS score, MIN(g.finished_at) AS first_at
      FROM game_runs g JOIN customers c ON c.id = g.customer_id
     WHERE g.launch_id = ? AND g.status = 'accepted' AND g.score > 0 AND c.anonymized_at IS NULL
       AND g.score = (SELECT MAX(g2.score) FROM game_runs g2 WHERE g2.customer_id = g.customer_id AND g2.launch_id = g.launch_id AND g2.status = 'accepted')
     GROUP BY g.customer_id
     ORDER BY score DESC, first_at ASC, cid ASC`).bind(launch.id).all<{ cid: number; name: string; score: number; first_at: number }>();
  const all = rows.results ?? [];
  const top = all.slice(0, 10).map((r, i) => ({ rank: i + 1, name: publicName(r.name), score: Number(r.score), you: r.cid === customerId }));
  const idx = customerId === null ? -1 : all.findIndex((r) => r.cid === customerId);
  const mine = customerId === null ? { best: 0, campaignBest: 0 } : await bestScores(db, customerId, launch.id);
  const theme = await getLiveTheme(db, launch);
  return {
    theme: theme ? { id: theme.id, label: theme.config.label, config: theme.config } : null, top, players: all.length,
    you: { ...mine, rank: idx >= 0 ? idx + 1 : null }, prize: launch.prize, campaign: launch.campaign,
  };
}

// ───────────────────────────── the physics of one run ─────────────────────────────
// The browser steps this every animation frame; the tests step it headless with an autopilot and check that what it collects always fits inside
// what the server accepts (judgeRun). Numbers come from the approved design (artboard NuggetGame): gravity 0.42, a tap sets the vertical speed to
// -7.2, the world moves 2.6 px per frame at 60 fps, about 1 in 3 obstacles moves.
export const NX = 70;          // left edge of Nugget
export const NS = 40;          // his body box
export const PIPE_W = 64;
export const GRAVITY = 0.42;
export const FLAP = -7.2;
export const MOVE_AMP = 45;    // a moving gap swings this far each way
export const MOVE_SPEED = 0.035;
export const START_Y = 250;

export interface WorldCoin { dx: number; y: number; type: CoinType; gap: boolean; taken: boolean }
export interface WorldChest { dx: number; dy: number; effect: Effect; taken: boolean }
export interface Pipe { index: number; x: number; base: number; gapY: number; t: number; moving: boolean; kindTop: number; kindBottom: number; coins: WorldCoin[]; chest: WorldChest | null }
export interface World {
  seed: number; topKinds: number; bottomKinds: number;
  y: number; vy: number; pipes: Pipe[]; spawned: number; dead: boolean;
  collected: Coins; frames: number;
  /** the part of `collected` taken while x3 was running (it counts triple) */
  boosted: Coins;
  /** the frame at which each timed effect ends */
  x3Until: number; freezeUntil: number;
  /** extra lives in hand (0 or 1: a second one does not stack) and the frame until which Nugget cannot be hurt after one saved him */
  lives: number; graceUntil: number;
  /** the last effect picked up and the frame it happened (the browser shows a short banner) */
  lastEffect: { effect: Effect; at: number } | null;
}

export function newWorld(seed: number, topKinds: number, bottomKinds: number): World {
  return {
    seed, topKinds, bottomKinds, y: START_Y, vy: FLAP, pipes: [], spawned: 0, dead: false, collected: { ...NO_COINS }, frames: 0,
    boosted: { ...NO_COINS }, x3Until: 0, freezeUntil: 0, lives: 0, graceUntil: 0, lastEffect: null,
  };
}

const msToFrames = (ms: number): number => ms / FRAME_MS;
export const x3Active = (w: World): boolean => w.frames < w.x3Until;
export const frozen = (w: World): boolean => w.frames < w.freezeUntil;
/** The points of the run so far: what the browser shows, and what it will claim. */
export const runScore = (w: World): number => claimScore({ ...w.collected, x3: w.boosted });

export const flap = (w: World): void => { if (!w.dead) w.vy = FLAP; };

const clampGap = (v: number): number => Math.max(40, Math.min(H - GAP - 40, v));

function spawn(w: World): void {
  const p = obstacleAt(w.seed, w.spawned, w.topKinds, w.bottomKinds);
  w.pipes.push({
    index: w.spawned, x: SPAWN_X, base: p.gapY, gapY: p.gapY, t: p.phase, moving: p.moving, kindTop: p.kindTop, kindBottom: p.kindBottom,
    coins: p.coins.map((c) => ({ dx: c.dx, y: c.y, type: c.type, gap: c.gap, taken: false })),
    chest: p.chest ? { dx: p.chest.dx, dy: p.chest.dy, effect: p.chest.effect, taken: false } : null,
  });
  w.spawned += 1;
}

/** Advance by `dt` frames (1 = one frame at 60 fps; the browser passes elapsed/16.67, capped at 2 so a slow phone slows the game instead of tunnelling). */
export function step(w: World, dt: number): void {
  if (w.dead) return;
  w.frames += dt;
  w.vy += GRAVITY * dt;
  w.y += w.vy * dt;
  const freezeNow = frozen(w);
  for (const p of w.pipes) {
    p.x -= SPEED * dt;
    if (p.moving && !freezeNow) { p.t += MOVE_SPEED * dt; p.gapY = clampGap(p.base + Math.sin(p.t) * MOVE_AMP); }
  }
  w.pipes = w.pipes.filter((p) => p.x > -200);
  const lastX = w.pipes.length ? w.pipes[w.pipes.length - 1].x : -999;
  if (lastX < W - SPAWN_AHEAD) spawn(w);

  const ncx = NX + 22, ncy = w.y + 24;
  for (const p of w.pipes) {
    for (const c of p.coins) {
      if (c.taken) continue;
      const cy = c.gap ? p.gapY + GAP / 2 : c.y;
      if (Math.abs(p.x + c.dx - ncx) < 24 && Math.abs(cy - ncy) < 26) {
        c.taken = true; w.collected[c.type] += 1;
        if (x3Active(w)) w.boosted[c.type] += 1;
      }
    }
    const k = p.chest;
    if (k && !k.taken && Math.abs(p.x + k.dx - ncx) < 24 && Math.abs(p.gapY + GAP / 2 + k.dy - ncy) < 26) {
      k.taken = true; applyEffect(w, k.effect);
    }
  }
  const out = w.y < -6 || w.y + NS > H;
  let hit = false;
  for (const p of w.pipes) {
    if (NX + NS - 6 > p.x && NX + 8 < p.x + PIPE_W && (w.y + 8 < p.gapY || w.y + NS - 2 > p.gapY + GAP)) hit = true;
  }
  if (out || hit) {
    if (w.frames < w.graceUntil) {
      if (out) { w.y = Math.max(0, Math.min(H - NS - 1, w.y)); w.vy = FLAP; }   // the grace period lets him through obstacles; the floor and the ceiling still bounce him
    } else if (w.lives > 0) {
      w.lives = 0; w.graceUntil = w.frames + GRACE_FRAMES;
      if (out) { w.y = START_Y; w.vy = FLAP; }
    } else w.dead = true;
  }
}

function applyEffect(w: World, effect: Effect): void {
  w.lastEffect = { effect, at: w.frames };
  if (effect === 'x3') w.x3Until = w.frames + msToFrames(X3_MS);
  else if (effect === 'freeze') w.freezeUntil = w.frames + msToFrames(FREEZE_MS);
  else w.lives = 1;
}

/** Elapsed play time in ms at 60 fps units. */
export const worldMs = (w: World): number => w.frames * (1000 / 60);
