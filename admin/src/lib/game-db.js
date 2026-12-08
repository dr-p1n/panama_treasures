// D1 queries for the arcade admin (games, launches, boards, prizes). Routes never build SQL. Dates are unix ms. Every change leaves one row in
// loyalty_events with ids and field names only, never personal data.

const event = (db, entity, id, field, actor, at) =>
  db.prepare(`INSERT INTO loyalty_events (entity, entity_id, field, actor, at) VALUES (?, ?, ?, ?, ?)`).bind(entity, String(id), field, actor, at);
/** Same, but only if the statement before it in the batch changed a row. */
const eventIfChanged = (db, entity, id, field, actor, at) =>
  db.prepare(`INSERT INTO loyalty_events (entity, entity_id, field, actor, at) SELECT ?, ?, ?, ?, ? WHERE changes() = 1`).bind(entity, String(id), field, actor, at);

const TITLE = `COALESCE(NULLIF(c.title_es, ''), NULLIF(c.title_en, ''), c.slug)`;
const LAUNCH_SELECT = `SELECT l.id, l.game_id, g.name AS game_name, l.campaign_id, ${TITLE} AS campaign_title, c.starts_at, c.ends_at, c.status AS campaign_status,
       l.theme_id, t.name AS theme_name, l.prize, l.status, l.launched_by, l.launched_at, l.removed_by, l.removed_at
  FROM arcade_launches l JOIN arcade_games g ON g.id = l.game_id JOIN campaigns c ON c.id = l.campaign_id LEFT JOIN game_themes t ON t.id = l.theme_id`;

// ── skins ──
export const listThemes = async (db) => (await db.prepare(`SELECT id, name, config_json, updated_by, updated_at FROM game_themes ORDER BY name, id`).all()).results;
export const getTheme = (db, id) => db.prepare(`SELECT id, name, config_json, updated_by, updated_at FROM game_themes WHERE id = ?`).bind(id).first();

export async function saveThemeConfig(db, { id, config, actor, now }) {
  const res = await db.batch([
    db.prepare(`UPDATE game_themes SET name = ?, config_json = ?, updated_by = ?, updated_at = ? WHERE id = ?`).bind(config.label, JSON.stringify(config), actor, now, id),
    eventIfChanged(db, 'theme', id, 'config_changed', actor, now),
  ]);
  return res[0].meta.changes === 1;
}

// ── games and launches ──
export const listGames = async (db) => (await db.prepare(`SELECT id, name, blurb FROM arcade_games ORDER BY created_at, id`).all()).results;
export const getGame = (db, id) => db.prepare(`SELECT id, name, blurb FROM arcade_games WHERE id = ?`).bind(id).first();
export const getLaunch = (db, id) => db.prepare(`${LAUNCH_SELECT} WHERE l.id = ?`).bind(id).first();
export const listLaunches = async (db) => (await db.prepare(`${LAUNCH_SELECT} ORDER BY l.id DESC`).all()).results;
export const listLiveLaunches = async (db) => (await db.prepare(`${LAUNCH_SELECT} WHERE l.status = 'live'`).all()).results;

/** Campaigns a game can be launched in: ready, and not over. */
export const listEligibleCampaigns = async (db, now) => (await db.prepare(
  `SELECT c.id, ${TITLE} AS title, c.starts_at, c.ends_at FROM campaigns c WHERE c.status = 'ready' AND (c.ends_at IS NULL OR c.ends_at > ?) ORDER BY COALESCE(c.starts_at, 0) DESC, c.id`).bind(now).all()).results;
export const getEligibleCampaign = (db, id, now) => db.prepare(
  `SELECT c.id, ${TITLE} AS title FROM campaigns c WHERE c.id = ? AND c.status = 'ready' AND (c.ends_at IS NULL OR c.ends_at > ?)`).bind(id, now).first();

/** Players with a valid run and valid runs of one launch (for the card of a live game). */
export async function launchActivity(db, launchId) {
  const r = await db.prepare(`SELECT COUNT(DISTINCT CASE WHEN status = 'accepted' THEN customer_id END) AS players, COALESCE(SUM(status = 'accepted'), 0) AS accepted FROM game_runs WHERE launch_id = ?`).bind(launchId).first();
  return { players: Number(r?.players ?? 0), accepted: Number(r?.accepted ?? 0) };
}

/**
 * The automatic withdrawal: a live launch whose campaign has ended is marked removed by 'system'. One audit row per launch it removes (only if it changed).
 * Runs before every read that shows launches, so the screens never show a game as live after its campaign ended.
 */
export async function retireEnded(db, now) {
  const rows = (await db.prepare(`SELECT l.id FROM arcade_launches l JOIN campaigns c ON c.id = l.campaign_id WHERE l.status = 'live' AND c.ends_at IS NOT NULL AND c.ends_at <= ?`).bind(now).all()).results;
  for (const { id } of rows) {
    await db.batch([
      db.prepare(`UPDATE arcade_launches SET status = 'removed', removed_by = 'system', removed_at = ? WHERE id = ? AND status = 'live'`).bind(now, id),
      eventIfChanged(db, 'launch', id, 'removed', 'system', now),
    ]);
  }
  return rows.length;
}

/** A game has at most one live launch (unique index): a concurrent second launch changes nothing. */
export async function createLaunch(db, { gameId, campaignId, themeId, prize, actor, now }) {
  const res = await db.batch([
    db.prepare(`INSERT OR IGNORE INTO arcade_launches (game_id, campaign_id, theme_id, prize, status, launched_by, launched_at) VALUES (?, ?, ?, ?, 'live', ?, ?)`).bind(gameId, campaignId, themeId, prize, actor, now),
    db.prepare(`INSERT INTO loyalty_events (entity, entity_id, field, actor, at) SELECT 'launch', CAST(last_insert_rowid() AS TEXT), 'launched', ?, ? WHERE changes() = 1`).bind(actor, now),
  ]);
  return res[0].meta.changes === 1 ? Number(res[0].meta.last_row_id) : null;
}

/** The skin only changes while the launch is live (open runs keep the skin they started with). */
export async function setLaunchTheme(db, { id, themeId, actor, now }) {
  const res = await db.batch([
    db.prepare(`UPDATE arcade_launches SET theme_id = ? WHERE id = ? AND status = 'live' AND theme_id != ?`).bind(themeId, id, themeId),
    eventIfChanged(db, 'launch', id, 'theme_changed', actor, now),
  ]);
  return res[0].meta.changes === 1;
}

/** The prize changes while nobody has been awarded it (also after the launch was removed). */
export async function setLaunchPrize(db, { id, prize, actor, now }) {
  const res = await db.batch([
    db.prepare(`UPDATE arcade_launches SET prize = ? WHERE id = ? AND prize != ? AND NOT EXISTS (SELECT 1 FROM arcade_awards a WHERE a.launch_id = arcade_launches.id)`).bind(prize, id, prize),
    eventIfChanged(db, 'launch', id, 'prize_changed', actor, now),
  ]);
  return res[0].meta.changes === 1;
}

export async function removeLaunch(db, { id, actor, now }) {
  const res = await db.batch([
    db.prepare(`UPDATE arcade_launches SET status = 'removed', removed_by = ?, removed_at = ? WHERE id = ? AND status = 'live'`).bind(actor, now, id),
    eventIfChanged(db, 'launch', id, 'removed', actor, now),
  ]);
  return res[0].meta.changes === 1;
}

// ── the board of a launch ──
/** Best accepted run per player of a launch, best first; ties go to whoever got there first. Same ordering as the public table. */
export async function listLaunchPlayers(db, launchId, limit = 10) {
  return (await db.prepare(`
    SELECT g.customer_id AS cid, c.name AS name, c.email AS email, c.whatsapp AS whatsapp, MAX(g.score) AS best, MIN(g.finished_at) AS first_at,
           (SELECT COUNT(*) FROM game_runs r WHERE r.customer_id = g.customer_id AND r.launch_id = g.launch_id AND r.status = 'accepted') AS runs
      FROM game_runs g JOIN customers c ON c.id = g.customer_id
     WHERE g.launch_id = ? AND g.status = 'accepted' AND g.score > 0 AND c.anonymized_at IS NULL
       AND g.score = (SELECT MAX(g2.score) FROM game_runs g2 WHERE g2.customer_id = g.customer_id AND g2.launch_id = g.launch_id AND g2.status = 'accepted')
     GROUP BY g.customer_id
     ORDER BY best DESC, first_at ASC, cid ASC LIMIT ?`).bind(launchId, limit).all()).results;
}

export async function launchCounts(db, launchId) {
  const r = await db.prepare(`SELECT COUNT(DISTINCT CASE WHEN status = 'accepted' THEN customer_id END) AS players,
                                     COALESCE(SUM(status = 'accepted'), 0) AS accepted, COALESCE(SUM(status = 'rejected'), 0) AS rejected
                                FROM game_runs WHERE launch_id = ?`).bind(launchId).first();
  return { players: Number(r?.players ?? 0), accepted: Number(r?.accepted ?? 0), rejected: Number(r?.rejected ?? 0) };
}

export const listPlayerRuns = async (db, launchId, customerId, limit = 60) =>
  (await db.prepare(`SELECT id, theme_id, started_at, finished_at, coins_silver, coins_gold, coins_diamond, score, status
                       FROM game_runs WHERE launch_id = ? AND customer_id = ? AND status != 'open' ORDER BY started_at DESC, id DESC LIMIT ?`).bind(launchId, customerId, limit).all()).results;

export const getRun = (db, id) => db.prepare(`SELECT id, customer_id, launch_id, status FROM game_runs WHERE id = ?`).bind(id).first();

/** Take a run out of the table (it no longer ranks). Only a valid run, and only while its launch has no award (a decided table is closed). */
export async function discardRun(db, { id, actor, now }) {
  const res = await db.batch([
    db.prepare(`UPDATE game_runs SET status = 'rejected' WHERE id = ? AND status = 'accepted'
                  AND NOT EXISTS (SELECT 1 FROM arcade_awards a WHERE a.launch_id = game_runs.launch_id)`).bind(id),
    eventIfChanged(db, 'run', id, 'discarded', actor, now),
  ]);
  return res[0].meta.changes === 1;
}

// ── the prize of a launch ──
export const getAward = (db, launchId) => db.prepare(`SELECT a.launch_id, a.customer_id, a.prize, a.awarded_by, a.awarded_at, c.name, c.email, c.whatsapp
                                                       FROM arcade_awards a LEFT JOIN customers c ON c.id = a.customer_id WHERE a.launch_id = ?`).bind(launchId).first();

/** The owner's choice (Admin → Juegos): does the #1 of a launch also get a gold bar, and for how much. Off until the owner turns it on. */
export async function getPrizeGift(db) {
  const rows = (await db.prepare(`SELECT key, value FROM loyalty_settings WHERE key IN ('arcade_prize_gift', 'arcade_prize_gift_cents')`).all()).results;
  const m = new Map(rows.map((r) => [r.key, r.value]));
  const cents = Number(m.get('arcade_prize_gift_cents'));
  return { enabled: m.get('arcade_prize_gift') === '1' && Number.isInteger(cents) && cents > 0, amountCents: Number.isInteger(cents) && cents > 0 ? cents : null };
}

export async function savePrizeGift(db, { enabled, amountCents, actor, now }) {
  const up = (k, v) => db.prepare(`INSERT INTO loyalty_settings (key, value, updated_by, updated_at) VALUES (?, ?, ?, ?)
                                   ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at`).bind(k, v, actor, now);
  const stmts = [up('arcade_prize_gift', enabled ? '1' : '0'), event(db, 'setting', 'arcade_prize_gift', 'changed', actor, now)];
  if (amountCents) stmts.push(up('arcade_prize_gift_cents', String(amountCents)), event(db, 'setting', 'arcade_prize_gift_cents', 'changed', actor, now));
  await db.batch(stmts);
}

/**
 * Write the award once per launch (the launch is the primary key): a second attempt changes nothing. With `gift` ({ code, cents, expiresAt, message }) the
 * winner's gold bar is created in the SAME batch, only if the award row was written, so a prize is never paid twice and never paid without the award.
 */
export async function awardWinner(db, { launchId, customerId, prize, gift = null, actor, now }) {
  const stmts = [db.prepare(`INSERT OR IGNORE INTO arcade_awards (launch_id, customer_id, prize, awarded_by, awarded_at) VALUES (?, ?, ?, ?, ?)`).bind(launchId, customerId, prize, actor, now)];
  if (gift) {
    stmts.push(
      db.prepare(`INSERT INTO gift_cards (code, amount_cents, source, payment_id, reward_id, buyer_customer_id, recipient_name, recipient_whatsapp, recipient_email, message, claim_token_hash, owner_customer_id, claimed_at, status, created_at, expires_at)
                  SELECT ?, ?, 'reward', NULL, NULL, ?, '', '', '', ?, NULL, ?, ?, 'active', ?, ? WHERE changes() = 1`)
        .bind(gift.code, gift.cents, customerId, gift.message, customerId, now, now, gift.expiresAt),
      db.prepare(`INSERT INTO loyalty_events (entity, entity_id, field, actor, at) SELECT 'gift_card', (SELECT id FROM gift_cards WHERE code = ?), 'prize_awarded', ?, ? WHERE changes() = 1`).bind(gift.code, actor, now),
    );
  }
  stmts.push(eventIfChanged(db, 'award', launchId, 'awarded', actor, now));
  const res = await db.batch(stmts);
  return res[0].meta.changes === 1;
}

export { event };
