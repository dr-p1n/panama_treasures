// Loyalty, wallet and gift certificates (Panama Treasures 3.0), pure: the rules the customer routes use. No imports (type-only at most), so `node --test`
// runs it without Next (scripts/test-loyalty.mjs). The admin has its own plain-JS copy of the money rules (admin/src/lib/loyalty.js); a parity test
// keeps both in step.
//
// What this guarantees (each has a test):
//  * Points are only ever INSERTED into points_ledger (triggers block UPDATE/DELETE). A balance is always SUM(delta), never a stored number.
//  * Redeeming is ONE atomic batch: the ledger row is written only if the balance covers it, and the in-store discount (DS-XXXX) only if that row was
//    written. A double tap or a race cannot overdraw and cannot create a discount without charging the points. Points no longer turn into gold bars.
//  * Nothing is invented: the value of a point, the levels, the rewards and the expiry are settings the shop sets in the admin. Until they are set the
//    screen says so (or hides that part) instead of showing a made-up number.
//  * A certificate is created ONLY from a payment the server marked confirmed (createGiftCardFromPayment), once per payment, and the buyer's points
//    for it use the unique ref `payment:<id>`, so a repeated webhook cannot pay points twice.
//  * A certificate code is `PT-XXXX-XXXX` from an alphabet without look-alike characters, drawn uniformly; the recipient claims it by signing in
//    with the e-mail it was sent to.
import type { Db } from './account-logic';
import { copyFrom, type ClientCopy } from './client-copy-logic.ts';

// The amounts a lingote can be bought for are SETTINGS the owner edits in Admin → Lealtad → Ajustes (loyalty_settings: gift_quick_amounts,
// gift_custom_min_cents, gift_custom_max_cents). These are only the values used until the owner changes them (the ones the brief gave).
export interface GiftLimits {
  quickCents: number[];  // the quick buttons ($100 / $250 / $500 / $1,000 by default)
  minCents: number;      // "Otro": the buyer types a whole-dollar amount from here ($25 by default)...
  maxCents: number;      // ...up to here ($2,000 by default)
}
export const DEFAULT_GIFT_LIMITS: GiftLimits = { quickCents: [10_000, 25_000, 50_000, 100_000], minCents: 2_500, maxCents: 200_000 };
export const GIFT_LIMIT_BOUNDS = { minCents: 100, maxCents: 5_000_000, quickMax: 6 } as const; // what the admin may set: $1 up to $50,000, 1 to 6 quick buttons
const isWholeDollars = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n > 0 && n % 100 === 0;

/** The three stored values → the limits. Anything missing or inconsistent falls back to the defaults, all together (never a half-applied set). */
export function giftLimitsFrom(minRaw: unknown, maxRaw: unknown, quickRaw: unknown): GiftLimits {
  const num = (v: unknown): number => (typeof v === 'number' ? v : typeof v === 'string' && /^\d{1,10}$/.test(v.trim()) ? Number(v) : NaN);
  let min = num(minRaw); let max = num(maxRaw);
  if (!(isWholeDollars(min) && isWholeDollars(max) && min >= GIFT_LIMIT_BOUNDS.minCents && max <= GIFT_LIMIT_BOUNDS.maxCents && min <= max)) { min = DEFAULT_GIFT_LIMITS.minCents; max = DEFAULT_GIFT_LIMITS.maxCents; }
  let v: unknown = quickRaw;
  if (typeof quickRaw === 'string') { try { v = JSON.parse(quickRaw); } catch { v = null; } }
  const quick = Array.isArray(v) && v.length >= 1 && v.length <= GIFT_LIMIT_BOUNDS.quickMax && v.every((n) => isWholeDollars(n) && n >= min && n <= max) ? [...new Set(v as number[])].sort((a, b) => a - b) : null;
  if (quick) return { quickCents: quick, minCents: min, maxCents: max };
  // quick buttons unset (or not valid for this range): the default ones that fit the range, or the two ends of it
  const fitting = DEFAULT_GIFT_LIMITS.quickCents.filter((n) => n >= min && n <= max);
  return { quickCents: fitting.length ? fitting : [...new Set([min, max])], minCents: min, maxCents: max };
}

/** Is this a lingote amount the shop sells? `limits` null = only check it is a positive whole-dollar amount (an order that was ALREADY PAID is never refused for a limit changed later). */
export function isGiftAmount(cents: number, limits: GiftLimits | null): boolean {
  if (!isWholeDollars(cents)) return false;
  if (!limits) return true;
  if (limits.quickCents.includes(cents)) return true;
  return cents >= limits.minCents && cents <= limits.maxCents;
}
// The limits of a WISHLIST (lista de deseos) are SETTINGS too (loyalty_settings: wish_goal_min_cents, wish_goal_max_cents, wish_max_open, wish_quick_cap_cents),
// edited in Admin → Lealtad → Ajustes. These are only the values used until the owner changes them.
export interface WishLimits {
  goalMinCents: number;   // smallest goal of a "Bóveda" list ($100 by default)
  goalMaxCents: number;   // largest goal ($10,000 by default)
  maxOpen: number;        // lists one customer may keep open at once (5 by default)
  quickCapCents: number;  // quick contribution buttons are the shop's lingote buttons up to this amount ($500 by default)
}
export const DEFAULT_WISH_LIMITS: WishLimits = { goalMinCents: 10_000, goalMaxCents: 1_000_000, maxOpen: 5, quickCapCents: 50_000 };
export const WISH_LIMIT_BOUNDS = { minCents: 100, maxCents: 5_000_000, maxOpen: 50 } as const; // what the admin may set: $1 up to $50,000; 1 to 50 open lists

/** The four stored values → the limits. The goal range falls back to the defaults as a PAIR; the other two fall back one by one. */
export function wishLimitsFrom(goalMinRaw: unknown, goalMaxRaw: unknown, maxOpenRaw: unknown, quickCapRaw: unknown): WishLimits {
  const num = (v: unknown): number => (typeof v === 'number' ? v : typeof v === 'string' && /^\d{1,10}$/.test(v.trim()) ? Number(v) : NaN);
  const B = WISH_LIMIT_BOUNDS; const D = DEFAULT_WISH_LIMITS;
  let goalMinCents = num(goalMinRaw); let goalMaxCents = num(goalMaxRaw);
  if (!(isWholeDollars(goalMinCents) && isWholeDollars(goalMaxCents) && goalMinCents >= B.minCents && goalMaxCents <= B.maxCents && goalMinCents <= goalMaxCents)) { goalMinCents = D.goalMinCents; goalMaxCents = D.goalMaxCents; }
  let maxOpen = num(maxOpenRaw);
  if (!(Number.isInteger(maxOpen) && maxOpen >= 1 && maxOpen <= B.maxOpen)) maxOpen = D.maxOpen;
  let quickCapCents = num(quickCapRaw);
  if (!(isWholeDollars(quickCapCents) && quickCapCents >= B.minCents && quickCapCents <= B.maxCents)) quickCapCents = D.quickCapCents;
  return { goalMinCents, goalMaxCents, maxOpen, quickCapCents };
}

export const GIFT_METHODS = ['yappy', 'paguelofacil'] as const;
export const DAY_MS = 86_400_000;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 32 symbols, no 0/O/1/I
const CONTROL = /[\u0000-\u001f\u007f]/g;

/** Statement a batch can run. D1's bound statements and the test harness's both fit. */
export interface Stmt {
  run(): Promise<{ meta?: { changes?: number; last_row_id?: number } }>;
  first<T = unknown>(): Promise<T | null>;
  all<T = unknown>(): Promise<{ results?: T[] }>;
}
export interface DbBatch extends Db {
  batch(statements: unknown[]): Promise<Array<{ meta?: { changes?: number; last_row_id?: number } }>>;
}
type Prepared = { bind(...values: unknown[]): Stmt };
const prep = (db: Db, sql: string): Prepared => db.prepare(sql) as unknown as Prepared;

// ───────────────────────────── settings ─────────────────────────────

export interface Level { name: string; min: number; benefits: string[] }
export interface Settings {
  pointValueCents: number | null; // dollars one point is worth when redeemed; null until the shop decides (a purchase cannot be approved without it)
  earnPercent: number;            // 1 = "1% de cada compra" (brief)
  multiplier: 1 | 2;              // x2 campaign switch
  giftExpiryDays: number | null;  // null = certificates (gold bars) do not expire (until decided)
  discountExpiryDays: number | null; // days an in-store discount lasts; null = it does not expire (until decided)
  giftPartialUse: boolean;        // the counter may use part of a gold bar's balance (on unless the owner turns it off in Admin → Lealtad)
  wish: WishLimits;               // goal range, open lists and the quick-button cap of a wishlist (Admin → Lealtad → Ajustes; the draft numbers until changed)
  gift: GiftLimits;               // quick buttons and the "Otro" range of a lingote purchase (Admin → Lealtad → Ajustes; the brief's numbers until changed)
  levels: Level[];                // [] until the shop defines them: the screen then shows no level
}

export const DEFAULT_SETTINGS: Settings = { pointValueCents: null, earnPercent: 1, multiplier: 1, giftExpiryDays: null, discountExpiryDays: null, giftPartialUse: true, gift: DEFAULT_GIFT_LIMITS, wish: DEFAULT_WISH_LIMITS, levels: [] };

const posInt = (v: unknown, max = 1e9): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && /^\d{1,10}$/.test(v.trim()) ? Number(v) : NaN;
  return Number.isInteger(n) && n > 0 && n <= max ? n : null;
};

const BENEFIT_MAX = 120; const BENEFITS_MAX = 8;
function parseBenefits(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  for (const b of v) {
    const t = typeof b === 'string' ? b.replace(CONTROL, '').trim().slice(0, BENEFIT_MAX) : '';
    if (t) out.push(t);
    if (out.length === BENEFITS_MAX) break;
  }
  return out;
}

/** `levels` is stored as JSON text: [{name, min, benefits?}] sorted by min. Anything malformed is ignored (no level is shown), never guessed. */
export function parseLevels(raw: unknown): Level[] {
  let v: unknown = raw;
  if (typeof raw === 'string') { try { v = JSON.parse(raw); } catch { return []; } }
  if (!Array.isArray(v)) return [];
  const out: Level[] = [];
  for (const l of v.slice(0, 12)) {
    const name = typeof l?.name === 'string' ? l.name.replace(CONTROL, '').trim().slice(0, 40) : '';
    const min = Number(l?.min);
    if (name && Number.isInteger(min) && min >= 0 && min <= 1e9) out.push({ name, min, benefits: parseBenefits(l?.benefits) });
  }
  return out.sort((a, b) => a.min - b.min);
}

export function settingsFrom(rows: Array<{ key: string; value: string }>): Settings {
  const m = new Map(rows.map((r) => [r.key, r.value]));
  return {
    pointValueCents: posInt(m.get('point_value_cents')),
    earnPercent: posInt(m.get('earn_percent'), 100) ?? DEFAULT_SETTINGS.earnPercent,
    multiplier: m.get('multiplier') === '2' ? 2 : 1,
    giftExpiryDays: posInt(m.get('gift_expiry_days'), 3650),
    discountExpiryDays: posInt(m.get('discount_expiry_days'), 3650),
    giftPartialUse: m.get('gift_partial_use') !== '0',
    gift: giftLimitsFrom(m.get('gift_custom_min_cents'), m.get('gift_custom_max_cents'), m.get('gift_quick_amounts')),
    wish: wishLimitsFrom(m.get('wish_goal_min_cents'), m.get('wish_goal_max_cents'), m.get('wish_max_open'), m.get('wish_quick_cap_cents')),
    levels: parseLevels(m.get('levels')),
  };
}

export async function loadSettings(db: Db): Promise<Settings> {
  const r = await prep(db, `SELECT key, value FROM loyalty_settings`).bind().all<{ key: string; value: string }>();
  return settingsFrom(r.results ?? []);
}

/** The customer-screen texts the shop edited in Admin → Lealtad → Textos (only those; the screens use the draft for the rest). */
export async function loadClientCopy(db: Db): Promise<Partial<ClientCopy>> {
  const r = await prep(db, `SELECT key, value FROM loyalty_settings WHERE substr(key, 1, 5) = 'copy_'`).bind().all<{ key: string; value: string }>();
  return copyFrom(r.results ?? []);
}

// ───────────────────────────── earning and levels ─────────────────────────────

/**
 * Points for an in-store purchase: earnPercent % of the amount comes back as money, and money becomes points at the value of one point.
 * 100 cents * percent / 100 / value: amount_cents * percent / (100 * pointValueCents), rounded down, times the campaign multiplier.
 * Returns an error (never a default) when the value of a point is not set.
 */
export function earnForPurchase(amountCents: number, s: Settings): { points: number; multiplier: 1 | 2 } | { error: 'point_value_unset' | 'invalid_amount' } {
  if (!Number.isInteger(amountCents) || amountCents <= 0) return { error: 'invalid_amount' };
  if (!s.pointValueCents) return { error: 'point_value_unset' };
  const base = Math.floor((amountCents * s.earnPercent) / (100 * s.pointValueCents));
  return { points: base * s.multiplier, multiplier: s.multiplier };
}

/** The level for the points EVER earned (not the balance: spending points never lowers a level), plus how far the next one is. */
export function levelFor(earnedTotal: number, levels: Level[]): { name: string; next: { name: string; missing: number } | null } | null {
  if (!levels.length) return null;
  let cur = levels[0];
  for (const l of levels) if (earnedTotal >= l.min) cur = l;
  if (earnedTotal < levels[0].min) return null;
  const nxt = levels.find((l) => l.min > earnedTotal);
  return { name: cur.name, next: nxt ? { name: nxt.name, missing: nxt.min - earnedTotal } : null };
}

// ───────────────────────────── the points screen ─────────────────────────────

export interface DiscountRow { code: string; amount_cents: number; expires_at: number | null }
export interface RewardRow { id: number; title: string; points_cost: number; amount_cents: number }
export interface RewardView { id: number; title: string; pointsCost: number; amountCents: number; unlocked: boolean }
export interface PointsView {
  balance: number;
  earnedTotal: number;
  memberSince: number | null; // unix ms of the account
  level: { name: string; next: { name: string; missing: number } | null } | null;
  /** Toward the cheapest reward that is still locked (the design's bar); null when there is no reward or all are unlocked. */
  progress: { toTitle: string; missing: number; pct: number } | null;
  rules: { earnPercent: number; multiplier: 1 | 2; pointValueSet: boolean };
  rewards: RewardView[];
  activity: Array<{ delta: number; reason: string; label: string; at: number; multiplier: number }>;
  /** The levels the shop defined, with the benefits each one gives (a setting of the admin; [] until set), the person's own level marked. */
  tiers: Array<{ name: string; benefits: string[]; current: boolean }>;
  /** The in-store discounts the person has redeemed and not used yet (ready and not expired), soonest to expire first. */
  discounts: Array<{ code: string; amountCents: number; expiresAt: number | null }>;
}

export const REASON_LABEL: Record<string, string> = {
  purchase: 'Compra en tienda', game: 'Nugget Racing', gift_purchase: 'Compra de un lingote de regalo', redeem: 'Canje de puntos', adjustment: 'Ajuste del equipo',
};

export function buildPointsView(args: {
  balance: number; earnedTotal: number; memberSince: number | null; settings: Settings; rewards: RewardRow[];
  ledger: Array<{ delta: number; reason: string; note: string; created_at: number; multiplier: number }>;
  discounts?: DiscountRow[];
}): PointsView {
  const { balance, earnedTotal, settings: s } = args;
  const level = levelFor(earnedTotal, s.levels);
  const rewards = args.rewards.map((r) => ({ id: r.id, title: r.title, pointsCost: r.points_cost, amountCents: r.amount_cents, unlocked: balance >= r.points_cost })).sort((a, b) => a.pointsCost - b.pointsCost);
  const target = rewards.find((r) => !r.unlocked);
  const progress = target ? { toTitle: target.title, missing: target.pointsCost - balance, pct: Math.max(0, Math.min(100, Math.floor((balance / target.pointsCost) * 100))) } : null;
  return {
    balance, earnedTotal, memberSince: args.memberSince,
    level, progress,
    tiers: s.levels.map((l) => ({ name: l.name, benefits: l.benefits, current: level?.name === l.name })),
    discounts: (args.discounts ?? []).map((d) => ({ code: d.code, amountCents: Number(d.amount_cents), expiresAt: d.expires_at === null ? null : Number(d.expires_at) })),
    rules: { earnPercent: s.earnPercent, multiplier: s.multiplier, pointValueSet: s.pointValueCents !== null },
    rewards,
    activity: args.ledger.map((l) => ({ delta: l.delta, reason: l.reason, label: REASON_LABEL[l.reason] ?? 'Movimiento', at: l.created_at, multiplier: l.multiplier })),
  };
}

export async function getPointsView(db: Db, customerId: number, now: number = Date.now()): Promise<PointsView> {
  const [bal, cust, settings, rewards, ledger, discounts] = await Promise.all([
    prep(db, `SELECT balance, earned_total FROM points_balance WHERE customer_id = ?`).bind(customerId).first<{ balance: number; earned_total: number }>(),
    prep(db, `SELECT created_at FROM customers WHERE id = ?`).bind(customerId).first<{ created_at: number }>(),
    loadSettings(db),
    prep(db, `SELECT id, title, points_cost, amount_cents FROM rewards WHERE active = 1 ORDER BY sort, points_cost`).bind().all<RewardRow>(),
    prep(db, `SELECT delta, reason, note, created_at, multiplier FROM points_ledger WHERE customer_id = ? ORDER BY created_at DESC, id DESC LIMIT 10`).bind(customerId).all<{ delta: number; reason: string; note: string; created_at: number; multiplier: number }>(),
    prep(db, `SELECT code, amount_cents, expires_at FROM store_discounts WHERE customer_id = ? AND status = 'ready' AND (expires_at IS NULL OR expires_at > ?)
                ORDER BY expires_at IS NULL, expires_at, id`).bind(customerId, now).all<DiscountRow>(),
  ]);
  return buildPointsView({
    balance: Number(bal?.balance ?? 0), earnedTotal: Number(bal?.earned_total ?? 0), memberSince: cust ? Number(cust.created_at) : null,
    settings, rewards: rewards.results ?? [], ledger: ledger.results ?? [], discounts: discounts.results ?? [],
  });
}

// ───────────────────────────── certificate codes and balances ─────────────────────────────

/** `PT-XXXX-XXXX`, uniform over a 32-symbol alphabet (256 is a multiple of 32, so a byte maps without bias). */
export function newGiftCode(): string {
  const b = crypto.getRandomValues(new Uint8Array(8));
  const s = [...b].map((x) => CODE_ALPHABET[x % 32]).join('');
  return `PT-${s.slice(0, 4)}-${s.slice(4)}`;
}

/** What a person or a scanner typed → the canonical code, or '' when it cannot be one. Case, spaces and dashes are forgiven. */
export function normCode(input: unknown): string {
  if (typeof input !== 'string') return '';
  const s = input.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!/^PT[A-Z0-9]{8}$/.test(s)) return '';
  const body = s.slice(2);
  for (const ch of body) if (!CODE_ALPHABET.includes(ch)) return '';
  return `PT-${body.slice(0, 4)}-${body.slice(4)}`;
}

export type CardState = 'active' | 'used' | 'expired' | 'void';
export interface CardRow {
  id: number; code: string; amount_cents: number; used_cents: number; source: 'purchase' | 'reward'; status: 'active' | 'void';
  recipient_name: string; message: string; buyer_name: string; created_at: number; expires_at: number | null; reward_title: string | null;
}

export const cardBalance = (c: Pick<CardRow, 'amount_cents' | 'used_cents'>): number => Math.max(0, c.amount_cents - c.used_cents);

export function cardState(c: Pick<CardRow, 'amount_cents' | 'used_cents' | 'status' | 'expires_at'>, now: number): CardState {
  if (c.status === 'void') return 'void';
  if (cardBalance(c) === 0) return 'used';
  if (c.expires_at !== null && c.expires_at <= now) return 'expired';
  return 'active';
}

export const CARD_STATE_LABEL: Record<CardState, string> = { active: 'Vigente', used: 'Usado', expired: 'Vencido', void: 'Anulado' };

export interface WalletView {
  certificatesCents: number; // what can still be spent today (active cards only)
  points: number;
  cards: Array<{ code: string; title: string; amountCents: number; balanceCents: number; state: CardState; from: string; message: string; expiresAt: number | null }>;
  sent: Array<{ to: string; amountCents: number; claimed: boolean; at: number }>;
  claimedNow: number;
}

export function buildWalletView(rows: CardRow[], sent: WalletView['sent'], points: number, now: number, claimedNow = 0): WalletView {
  const cards = rows.map((c) => ({
    code: c.code,
    title: c.source === 'reward' ? (c.reward_title || 'Premio del juego') : 'Lingote',
    amountCents: c.amount_cents, balanceCents: cardBalance(c), state: cardState(c, now),
    from: c.source === 'reward' ? (c.reward_title ? 'Canjeado con puntos' : 'Premio del #1 de la tabla') : c.buyer_name ? `De: ${c.buyer_name}` : '',
    message: c.message, expiresAt: c.expires_at,
  }));
  const order: Record<CardState, number> = { active: 0, expired: 1, used: 2, void: 3 };
  cards.sort((a, b) => order[a.state] - order[b.state]);
  return { certificatesCents: cards.filter((c) => c.state === 'active').reduce((n, c) => n + c.balanceCents, 0), points, cards, sent, claimedNow };
}

/**
 * Wallet of a signed-in customer. Certificates sent to this person's e-mail (and not yet claimed) are claimed first: proving the e-mail with a PIN is
 * the claim. Reads only; the one write is the claim, a conditional UPDATE that cannot take a card someone else already holds.
 */
export async function getWalletView(db: Db, customer: { id: number; email: string }, now: number): Promise<WalletView> {
  const claim = await prep(db, `UPDATE gift_cards SET owner_customer_id = ?, claimed_at = ? WHERE owner_customer_id IS NULL AND status = 'active' AND recipient_email = ? AND source = 'purchase'`)
    .bind(customer.id, now, customer.email).run();
  const cards = await prep(db, `
    SELECT g.id, g.code, g.amount_cents, COALESCE((SELECT SUM(u.amount_cents) FROM gift_card_uses u WHERE u.gift_card_id = g.id), 0) AS used_cents,
           g.source, g.status, g.recipient_name, g.message, g.created_at, g.expires_at, r.title AS reward_title,
           CASE WHEN g.buyer_customer_id = g.owner_customer_id THEN '' ELSE b.name END AS buyer_name -- one bought for oneself says no «De:»
      FROM gift_cards g LEFT JOIN rewards r ON r.id = g.reward_id LEFT JOIN customers b ON b.id = g.buyer_customer_id
     WHERE g.owner_customer_id = ? ORDER BY g.created_at DESC LIMIT 100`).bind(customer.id).all<CardRow>();
  const sent = await prep(db, `SELECT recipient_name, amount_cents, owner_customer_id, created_at FROM gift_cards WHERE buyer_customer_id = ? AND source = 'purchase' AND (owner_customer_id IS NULL OR owner_customer_id != ?) ORDER BY created_at DESC LIMIT 50`)
    .bind(customer.id, customer.id).all<{ recipient_name: string; amount_cents: number; owner_customer_id: number | null; created_at: number }>();
  const pts = await prep(db, `SELECT balance FROM points_balance WHERE customer_id = ?`).bind(customer.id).first<{ balance: number }>();
  return buildWalletView(
    (cards.results ?? []).map((c) => ({ ...c, id: Number(c.id), amount_cents: Number(c.amount_cents), used_cents: Number(c.used_cents) })),
    (sent.results ?? []).map((s) => ({ to: s.recipient_name, amountCents: Number(s.amount_cents), claimed: s.owner_customer_id !== null, at: Number(s.created_at) })),
    Number(pts?.balance ?? 0), now, Number(claim.meta?.changes ?? 0),
  );
}

// ───────────────────────────── redeem ─────────────────────────────

export type RedeemResult =
  | { status: 200; body: { ok: true; code: string; amountCents: number; balance: number } }
  | { status: 400 | 404 | 409 | 503; body: { ok: false; error: string } };

// ───────────────────────────── in-store discounts (DS-XXXX) ─────────────────────────────

/** `DS-XXXX`: 4 symbols from the same alphabet (about a million codes; the column is UNIQUE and a clash draws another). It is only ever checked at the
 *  counter by a signed-in team member, so the code alone lets nobody spend anything. */
export function newDiscountCode(): string {
  const b = crypto.getRandomValues(new Uint8Array(4));
  return `DS-${[...b].map((x) => CODE_ALPHABET[x % 32]).join('')}`;
}

/** What a person or a team member typed → the canonical `DS-XXXX`, or '' when it cannot be one. */
export function normDiscountCode(input: unknown): string {
  if (typeof input !== 'string') return '';
  const s = input.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!/^DS[A-Z0-9]{4}$/.test(s)) return '';
  for (const ch of s.slice(2)) if (!CODE_ALPHABET.includes(ch)) return '';
  return `DS-${s.slice(2)}`;
}

/** Where the team's phone camera lands when it scans a discount QR: the admin, which opens Lingotes and looks the code up. The query (not a #hash) survives the
 *  sign-in redirect, and the whole link stays under the QR's 62-byte limit. The code alone spends nothing: applying it needs a signed-in team member. */
export const ADMIN_ORIGIN = 'https://admin.panamatreasures.com';
export function discountScanUrl(code: string): string {
  return `${ADMIN_ORIGIN}/?c=${encodeURIComponent(code)}`;
}

export type DiscountState = 'ready' | 'used' | 'expired';
/** 'expired' is derived on read: a ready discount whose date has passed (an expiry exactly at `now` is already over). */
export function discountState(d: { status: string; expires_at: number | null }, now: number): DiscountState {
  if (d.status === 'used') return 'used';
  if (d.status === 'expired') return 'expired';
  return d.expires_at !== null && d.expires_at <= now ? 'expired' : 'ready';
}

/**
 * Spend points on a reward and get its in-store discount, in one batch. Both statements are conditional:
 *   1. the ledger row is inserted only if the balance covers the cost (a guarded INSERT ... SELECT ... WHERE);
 *   2. the discount is inserted only if statement 1 wrote a row (`changes() = 1` within the same transaction).
 * `nonce` makes the ledger ref unique per attempt, so two real redemptions are two rows, while a retry of the SAME request (same nonce) writes nothing.
 * If the random code is already taken (UNIQUE) the whole batch rolls back and another code is drawn, so the points are charged exactly once.
 */
export async function redeemDiscount(args: { db: DbBatch | undefined; customerId: number; rewardId: unknown; nonce: unknown; now: number; code?: string }): Promise<RedeemResult> {
  const { db, customerId, now } = args;
  if (!db) return { status: 503, body: { ok: false, error: 'unavailable' } };
  const rewardId = posInt(args.rewardId);
  const nonce = typeof args.nonce === 'string' && /^[A-Za-z0-9_-]{8,40}$/.test(args.nonce) ? args.nonce : '';
  if (!rewardId || !nonce) return { status: 400, body: { ok: false, error: 'invalid' } };
  try {
    const reward = await prep(db, `SELECT id, title, points_cost, amount_cents FROM rewards WHERE id = ? AND active = 1`).bind(rewardId).first<{ id: number; title: string; points_cost: number; amount_cents: number }>();
    if (!reward) return { status: 404, body: { ok: false, error: 'not_found' } };
    const s = await loadSettings(db);
    const ref = `redeem:${rewardId}:${nonce}`;
    const expires = s.discountExpiryDays ? now + s.discountExpiryDays * DAY_MS : null;
    for (let attempt = 0; attempt < 6; attempt++) {
      const code = attempt === 0 && args.code ? args.code : newDiscountCode();
      let res: Array<{ meta?: { changes?: number } }>;
      try {
        res = await db.batch([
          prep(db, `INSERT INTO points_ledger (customer_id, delta, reason, ref, note, multiplier, created_by, created_at)
                    SELECT ?, ?, 'redeem', ?, '', 1, 'system', ?
                     WHERE (SELECT COALESCE(SUM(delta), 0) FROM points_ledger WHERE customer_id = ?) >= ?
                       AND NOT EXISTS (SELECT 1 FROM points_ledger WHERE customer_id = ? AND ref = ?)`)
            .bind(customerId, -reward.points_cost, ref, now, customerId, reward.points_cost, customerId, ref),
          prep(db, `INSERT INTO store_discounts (code, customer_id, reward_id, title, amount_cents, points_spent, status, created_at, expires_at)
                    SELECT ?, ?, ?, ?, ?, ?, 'ready', ?, ? WHERE changes() = 1`)
            .bind(code, customerId, reward.id, reward.title, reward.amount_cents, reward.points_cost, now, expires),
        ]);
      } catch (e) {
        if (/UNIQUE constraint failed: store_discounts\.code/i.test(String((e as Error)?.message ?? e))) continue; // the batch rolled back: draw another code
        throw e;
      }
      if (Number(res[0]?.meta?.changes ?? 0) !== 1) {
        const dup = await prep(db, `SELECT 1 AS x FROM points_ledger WHERE customer_id = ? AND ref = ?`).bind(customerId, ref).first();
        return dup ? { status: 409, body: { ok: false, error: 'already_done' } } : { status: 409, body: { ok: false, error: 'not_enough_points' } };
      }
      const bal = await prep(db, `SELECT balance FROM points_balance WHERE customer_id = ?`).bind(customerId).first<{ balance: number }>();
      return { status: 200, body: { ok: true, code, amountCents: reward.amount_cents, balance: Number(bal?.balance ?? 0) } };
    }
    return { status: 503, body: { ok: false, error: 'unavailable' } };
  } catch {
    return { status: 503, body: { ok: false, error: 'unavailable' } };
  }
}

// ───────────────────────────── buying a certificate ─────────────────────────────

export interface GiftOrder { amountCents: number; recipientName: string; recipientEmail: string; recipientWhatsapp: string; message: string; method: (typeof GIFT_METHODS)[number] }

const EMAIL_RE = /^[^\s@<>"',;]{1,64}@[^\s@<>"',;]{1,255}\.[^\s@<>"',;]{2,}$/;
const clean = (v: unknown, max: number): string => (typeof v === 'string' ? v.replace(CONTROL, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');

/** Validate the order of step 1 to 3. Returns the order or the names of the fields to fix. `limits` are the shop's current ones (settings.gift); null only when re-reading an order that was already paid. */
export function parseGiftOrder(body: unknown, limits: GiftLimits | null): { ok: true; order: GiftOrder } | { ok: false; fields: string[] } {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const fields: string[] = [];
  const amountCents = Number(b.amountCents);
  if (!isGiftAmount(amountCents, limits)) fields.push('amount');
  const recipientName = clean(b.recipientName, 60);
  if (!recipientName) fields.push('recipientName');
  const recipientEmail = typeof b.recipientEmail === 'string' ? b.recipientEmail.trim().toLowerCase() : '';
  if (!(recipientEmail.length <= 254 && EMAIL_RE.test(recipientEmail))) fields.push('recipientEmail');
  const waRaw = typeof b.recipientWhatsapp === 'string' ? b.recipientWhatsapp.replace(/\D/g, '') : '';
  if (waRaw && (waRaw.length < 8 || waRaw.length > 15)) fields.push('recipientWhatsapp');
  const message = clean(b.message, 200);
  const method = (GIFT_METHODS as readonly unknown[]).includes(b.method) ? (b.method as GiftOrder['method']) : null;
  if (!method) fields.push('method');
  if (fields.length) return { ok: false, fields };
  return { ok: true, order: { amountCents, recipientName, recipientEmail, recipientWhatsapp: waRaw, message, method: method as GiftOrder['method'] } };
}

export interface CreatedCard { cardId: number; code: string; recipientEmail: string; recipientName: string; message: string; amountCents: number; buyerName: string; created: boolean }

/**
 * The ONLY place a purchased certificate is born, called by the payment webhook / verification AFTER the server marked the payment confirmed.
 * Idempotent: a second call for the same payment returns the existing card and writes nothing more. Also pays the buyer's points for the purchase.
 */
export async function createGiftCardFromPayment(args: { db: DbBatch; paymentId: number; now: number; code?: string }): Promise<CreatedCard | { error: 'not_found' | 'not_confirmed' | 'bad_order' | 'point_value_unset' }> {
  const { db, paymentId, now } = args;
  const pay = await prep(db, `SELECT id, customer_id, purpose, amount_cents, status, order_payload FROM payments WHERE id = ?`).bind(paymentId)
    .first<{ id: number; customer_id: number; purpose: string; amount_cents: number; status: string; order_payload: string }>();
  if (!pay || pay.purpose !== 'gift_card') return { error: 'not_found' };
  if (pay.status !== 'confirmed') return { error: 'not_confirmed' };
  const buyer = await prep(db, `SELECT name FROM customers WHERE id = ?`).bind(pay.customer_id).first<{ name: string }>();
  const existing = await prep(db, `SELECT id, code, recipient_email, recipient_name, message, amount_cents FROM gift_cards WHERE payment_id = ?`).bind(paymentId)
    .first<{ id: number; code: string; recipient_email: string; recipient_name: string; message: string; amount_cents: number }>();
  if (existing) return { cardId: existing.id, code: existing.code, recipientEmail: existing.recipient_email, recipientName: existing.recipient_name, message: existing.message, amountCents: existing.amount_cents, buyerName: buyer?.name ?? '', created: false };
  let order: GiftOrder;
  try {
    const p = parseGiftOrder({ ...JSON.parse(pay.order_payload), method: 'yappy' }, null); // the method was already used to pay, and so was the amount: only the rest is re-checked
    if (!p.ok || p.order.amountCents !== Number(pay.amount_cents)) return { error: 'bad_order' };
    order = p.order;
  } catch {
    return { error: 'bad_order' };
  }
  const s = await loadSettings(db);
  const earn = earnForPurchase(order.amountCents, s);
  const code = args.code ?? newGiftCode();
  const expires = s.giftExpiryDays ? now + s.giftExpiryDays * DAY_MS : null;
  const points = 'points' in earn ? earn.points : 0; // with no value set the certificate is still issued; the buyer's points are then 0 and the admin sees it
  const statements = [
    prep(db, `INSERT INTO gift_cards (code, amount_cents, source, payment_id, buyer_customer_id, recipient_name, recipient_whatsapp, recipient_email, message, status, created_at, expires_at)
              SELECT ?, ?, 'purchase', ?, ?, ?, ?, ?, ?, 'active', ?, ? WHERE NOT EXISTS (SELECT 1 FROM gift_cards WHERE payment_id = ?)`)
      .bind(code, order.amountCents, paymentId, pay.customer_id, order.recipientName, order.recipientWhatsapp, order.recipientEmail, order.message, now, expires, paymentId),
  ];
  if (points > 0) {
    statements.push(prep(db, `INSERT OR IGNORE INTO points_ledger (customer_id, delta, reason, ref, note, multiplier, created_by, created_at) VALUES (?, ?, 'gift_purchase', ?, '', ?, 'system', ?)`)
      .bind(pay.customer_id, points, `payment:${paymentId}`, 'multiplier' in earn ? earn.multiplier : 1, now));
  }
  await db.batch(statements);
  const card = await prep(db, `SELECT id, code, recipient_email, recipient_name, message, amount_cents FROM gift_cards WHERE payment_id = ?`).bind(paymentId)
    .first<{ id: number; code: string; recipient_email: string; recipient_name: string; message: string; amount_cents: number }>();
  if (!card) return { error: 'bad_order' };
  return { cardId: card.id, code: card.code, recipientEmail: card.recipient_email, recipientName: card.recipient_name, message: card.message, amountCents: card.amount_cents, buyerName: buyer?.name ?? '', created: card.code === code };
}

/** E-mail to the person who receives the gift. DRAFT wording: Julio approves it before it is sent to anyone. */
export function buildGiftMail(c: { recipientName: string; buyerName: string; amountCents: number; message: string; expiresAt: number | null }, siteUrl: string): { subject: string; text: string; html: string } {
  const amount = usd(c.amountCents);
  const from = c.buyerName ? `${c.buyerName} le ha regalado` : 'Le han regalado';
  const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] as string);
  const note = c.message ? `\n\n«${c.message}»` : '';
  const until = c.expiresAt ? `\n\nVálido hasta el ${formatDate(c.expiresAt)}.` : '';
  const text = `${c.recipientName}: ${from} un lingote de ${amount} en Panama Treasures.${note}\n\nPara verlo, entre a su Bóveda con este mismo correo: ${siteUrl}/cuenta/billetera${until}\n\nPanama Treasures · Ciudad de Panamá`;
  const html =
    `<div style="font-family:Arial,Helvetica,sans-serif;background:#0E0D0B;color:#F3EEE3;padding:32px;max-width:480px">` +
    `<p style="margin:0 0 16px;color:#C9C2B3">${esc(c.recipientName)}: ${esc(from)} un lingote de</p>` +
    `<p style="margin:0 0 16px;font-size:34px;color:#D9B44A;font-weight:bold">${esc(amount)}</p>` +
    (c.message ? `<p style="margin:0 0 16px;color:#F3EEE3">«${esc(c.message)}»</p>` : '') +
    `<p style="margin:0 0 16px;color:#C9C2B3">Para verlo, entre a su Bóveda con este mismo correo.</p>` +
    `<p style="margin:0"><a href="${esc(siteUrl)}/cuenta/billetera" style="color:#D9B44A">Abrir mi Bóveda</a></p></div>`;
  return { subject: `${c.buyerName || 'Alguien'} le regaló un lingote de ${amount}`, text, html };
}

// ───────────────────────────── formatting ─────────────────────────────

/** 25000 → "$250"; 1250 → "$12.50". Whole dollars show no decimals. */
export function usd(cents: number): string {
  const d = Math.floor(Math.abs(cents) / 100);
  const c = Math.abs(cents) % 100;
  const sign = cents < 0 ? '-' : '';
  return `${sign}$${d.toLocaleString('en-US')}${c ? `.${String(c).padStart(2, '0')}` : ''}`;
}

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
/** Panama has no daylight saving time: UTC-5 all year. "6 de diciembre de 2026". */
export function formatDate(ms: number): string {
  const d = new Date(ms - 5 * 3_600_000);
  return `${d.getUTCDate()} de ${MONTHS[d.getUTCMonth()]} de ${d.getUTCFullYear()}`;
}
