// Lealtad → Reportes, pure: the weekly table and the totals the screen shows. No I/O (the queries are in loyalty-db.js), tests in admin/test/loyalty.test.mjs.
// A week is Monday to Sunday in Panama time (UTC−5, no daylight saving), named by its Monday 'YYYY-MM-DD' (the same name game_runs.week_start uses).

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
export const PANAMA_OFFSET_MS = 5 * HOUR;
/** The period choices of the selector (number of weeks); the first is the default. */
export const REPORT_WEEKS = [12, 4, 26];

/** The Monday (Panama date, 'YYYY-MM-DD') of the week that contains `ms`. */
export function weekStartPanama(ms) {
  const local = Math.floor((ms - PANAMA_OFFSET_MS) / DAY) * DAY; // that Panama day at 00:00, written as if it were UTC
  const dow = new Date(local).getUTCDay(); // 0 = Sunday
  return new Date(local - ((dow + 6) % 7) * DAY).toISOString().slice(0, 10);
}
/** The moment (unix ms) a week starts: its Monday at 00:00 in Panama. */
export const weekStartMs = (monday) => Date.parse(`${monday}T00:00:00Z`) + PANAMA_OFFSET_MS;

/** `?weeks=` → one of the allowed lengths, else the default. */
export const parseWeeks = (raw) => (REPORT_WEEKS.includes(Number(raw)) ? Number(raw) : REPORT_WEEKS[0]);

/** The Mondays of the last `n` weeks, newest first (the current week included). */
export function weekList(now, n) {
  const first = weekStartMs(weekStartPanama(now));
  return Array.from({ length: n }, (_, i) => new Date(first - i * 7 * DAY + PANAMA_OFFSET_MS).toISOString().slice(0, 10));
}

const num = (v) => Number(v) || 0;
const ISSUE_KEY = { purchase: 'purchase', game: 'game', gift_purchase: 'gift' }; // everything else (ounce, positive adjustments) is "other"

/**
 * rows: { ledger: [{w, reason, issued, redeemed}], sold: [{w, cents, n}], used: [{w, cents}], contrib: [{w, cents}] | null, players: [{w, n}] | null, playersPeriod: n | null }
 * `null` for contrib / players means that table is not in this database yet: the column shows "—", never a made-up 0.
 */
export function buildReport(now, weeks, rows) {
  const list = weekList(now, weeks);
  const blank = () => ({ issued: { purchase: 0, game: 0, gift: 0, other: 0, total: 0 }, redeemed: 0, soldCents: 0, soldCount: 0, usedCents: 0, contribCents: rows.contrib ? 0 : null, players: rows.players ? 0 : null });
  const by = new Map(list.map((w) => [w, { weekStart: w, ...blank() }]));
  for (const r of rows.ledger || []) {
    const t = by.get(r.w); if (!t) continue;
    const k = ISSUE_KEY[r.reason] || 'other';
    t.issued[k] += num(r.issued); t.issued.total += num(r.issued); t.redeemed += num(r.redeemed);
  }
  for (const r of rows.sold || []) { const t = by.get(r.w); if (t) { t.soldCents += num(r.cents); t.soldCount += num(r.n); } }
  for (const r of rows.used || []) { const t = by.get(r.w); if (t) t.usedCents += num(r.cents); }
  for (const r of rows.contrib || []) { const t = by.get(r.w); if (t) t.contribCents += num(r.cents); }
  for (const r of rows.players || []) { const t = by.get(r.w); if (t) t.players = num(r.n); }
  const weeksOut = list.map((w) => by.get(w));
  const sum = (f) => weeksOut.reduce((a, t) => a + (f(t) ?? 0), 0);
  const totals = {
    issued: { purchase: sum((t) => t.issued.purchase), game: sum((t) => t.issued.game), gift: sum((t) => t.issued.gift), other: sum((t) => t.issued.other), total: sum((t) => t.issued.total) },
    redeemed: sum((t) => t.redeemed), soldCents: sum((t) => t.soldCents), soldCount: sum((t) => t.soldCount), usedCents: sum((t) => t.usedCents),
    contribCents: rows.contrib ? sum((t) => t.contribCents) : null,
    players: rows.players ? num(rows.playersPeriod) : null, // distinct customers over the whole period, not the sum of the weeks
  };
  return { weeks: weeksOut, totals };
}

/** The customers table: `order` 'cold' = longest without receiving points first; anything else = the most recent first. */
export const parseOrder = (raw) => (raw === 'recent' ? 'recent' : 'cold');
export const presentReportCustomer = (r) => ({
  id: Number(r.id), name: r.name || '', email: r.email || '', firstAt: Number(r.first_at), lastAt: Number(r.last_at), receivedPoints: num(r.received), movements: num(r.n),
});
