// Wishlist = group gift (Panama Treasures 3.0, moved up from Sprint 2 by Julio on 2026-12-07), pure: the rules the routes use. Tests: scripts/test-wishlist.mjs.
//
// What this guarantees (each has a test):
//  * The public link carries a 10-character random slug and shows only: the list's title, occasion and message, the piece (title, image, goal), the
//    owner's first name + last initial, and the contributors' first name + last initial with their amount. Never an e-mail or a phone.
//  * A list is a PIECE of the catalog (title, image and price are copied from the catalog by the server, never taken from the browser) or a contribution
//    to the owner's Bóveda (the owner picks a goal inside draft limits).
//  * Only a CONFIRMED contribution counts toward the goal. It becomes ONE lingote in the owner's Bóveda (once, however many times the webhook repeats)
//    and pays the contributor gems through the same ledger as every purchase (ref `wishlist:<id>`, so it cannot pay twice).
//  * The "goal reached" notice is raised once per list.
//  * A closed list takes no more contributions; only its owner can close it.
// Payments (Yappy / PagueloFacil) are NOT wired: the route validates and answers `payments_unavailable`; the confirm step below is what the provider's
// webhook will call once the payment is verified on the server.
import type { Db, MailStatus } from './account-logic';
import { fillCopy, resolveCopy } from './client-copy-logic.ts';
import {
  DAY_MS, GIFT_METHODS, earnForPurchase, loadSettings, newGiftCode, usd,
  type DbBatch, type GiftLimits, type Stmt, type WishLimits,
} from './loyalty-logic.ts';
import { publicName } from './nugget-logic.ts';

type Prepared = { bind(...values: unknown[]): Stmt };
const prep = (db: Db, sql: string): Prepared => db.prepare(sql) as unknown as Prepared;
const CONTROL = /[\u0000-\u001f\u007f]/g;
const clean = (v: unknown, max: number): string => (typeof v === 'string' ? v.replace(CONTROL, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');

// DRAFT limits and words: Julio approves them.
export const OCCASIONS = [
  { id: 'cumpleanos', label: 'Cumpleaños' }, { id: 'aniversario', label: 'Aniversario' }, { id: 'boda', label: 'Boda' },
  { id: 'navidad', label: 'Navidad' }, { id: 'evento', label: 'Evento especial' }, { id: 'otra', label: 'Otra ocasión' },
] as const;
export type Occasion = (typeof OCCASIONS)[number]['id'];
// The goal range, the open lists per customer and the quick-button cap are SETTINGS (WishLimits, Admin → Lealtad → Ajustes), not constants here.
// The quick buttons of a contribution are the shop's lingote buttons up to the wishlist cap, then "Otro" in the shop's own range.
export const wishQuickAmounts = (limits: GiftLimits, wish: WishLimits): number[] => limits.quickCents.filter((a) => a <= wish.quickCapCents);
const SLUG_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'; // 31 symbols, no look-alikes

export function newWishSlug(): string {
  const b = crypto.getRandomValues(new Uint8Array(10));
  return [...b].map((x) => SLUG_ALPHABET[x % SLUG_ALPHABET.length]).join('');
}
export const validSlug = (s: unknown): s is string => typeof s === 'string' && /^[a-z2-9]{10}$/.test(s);

/** `limits` and `wish` null = only check it is a positive whole-dollar amount (a contribution that was ALREADY PAID is never refused for a limit changed later). */
export function isContributionAmount(cents: number, limits: GiftLimits | null, wish: WishLimits | null): boolean {
  if (!Number.isInteger(cents) || cents <= 0 || cents % 100 !== 0) return false;
  if (!limits || !wish) return true;
  if (wishQuickAmounts(limits, wish).includes(cents)) return true;
  return cents >= limits.minCents && cents <= limits.maxCents;
}

export interface Piece { id: string; title: string; image: string; priceCents: number }
export type ListKind = 'piece' | 'wallet' | 'open'; // a piece of the catalog / an amount for my Bóveda / "regalos de Panama Treasures" with no figure (goal 0)
export interface ListInput { kind: ListKind; occasion: Occasion; title: string; message: string; pieceId: string; goalCents: number }

/** Validate the "create a list" form. `findPiece` is the catalog (the route passes the real one): the browser never sends a price or a title. */
export function parseListInput(body: unknown, findPiece: (id: string) => Piece | null, wish: WishLimits): { ok: true; input: ListInput; piece: Piece | null } | { ok: false; fields: string[] } {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const fields: string[] = [];
  const kind = b.kind === 'piece' || b.kind === 'wallet' || b.kind === 'open' ? b.kind : null;
  if (!kind) fields.push('kind');
  const occasion = OCCASIONS.find((o) => o.id === b.occasion)?.id ?? null;
  if (!occasion) fields.push('occasion');
  const message = clean(b.message, 200);
  let title = clean(b.title, 60);
  let piece: Piece | null = null;
  let goalCents = 0;
  if (kind === 'piece') {
    piece = typeof b.pieceId === 'string' ? findPiece(b.pieceId) : null;
    if (!piece) fields.push('pieceId');
    else { goalCents = piece.priceCents; if (!title) title = piece.title; }
  } else if (kind === 'wallet') {
    goalCents = Number(b.goalCents);
    if (!Number.isInteger(goalCents) || goalCents % 100 !== 0 || goalCents < wish.goalMinCents || goalCents > wish.goalMaxCents) fields.push('goalCents');
    if (!title) fields.push('title');
  } else if (kind === 'open') {
    if (!title) fields.push('title'); // no goal: any contribution counts and the list stays open until its owner closes it
  }
  if (fields.length) return { ok: false, fields };
  return { ok: true, piece, input: { kind: kind as ListKind, occasion: occasion as Occasion, title, message, pieceId: piece?.id ?? '', goalCents } };
}

export async function createWishlist(args: { db: DbBatch; ownerId: number; input: ListInput; piece: Piece | null; now: number; maxOpen: number; slug?: string }):
  Promise<{ ok: true; slug: string } | { ok: false; error: 'too_many_open' | 'unavailable' }> {
  const { db, ownerId, input, piece, now, maxOpen } = args;
  const open = await prep(db, `SELECT COUNT(*) AS n FROM wishlists WHERE owner_customer_id = ? AND status = 'open'`).bind(ownerId).first<{ n: number }>();
  if (Number(open?.n ?? 0) >= maxOpen) return { ok: false, error: 'too_many_open' };
  for (let i = 0; i < 3; i++) { // a slug clash is astronomically unlikely, but a retry costs nothing
    const slug = i === 0 && args.slug ? args.slug : newWishSlug();
    const r = await prep(db, `INSERT OR IGNORE INTO wishlists (owner_customer_id, slug, title, occasion, kind, piece_id, piece_title, piece_image, goal_cents, message, status, created_at)
                              VALUES (?,?,?,?,?,?,?,?,?,?,'open',?)`)
      .bind(ownerId, slug, input.title, input.occasion, input.kind, input.pieceId, piece?.title ?? '', piece?.image ?? '', input.goalCents, input.message, now).run();
    if (Number(r.meta?.changes ?? 0) === 1) return { ok: true, slug };
  }
  return { ok: false, error: 'unavailable' };
}

interface ListRow { id: number; owner_customer_id: number; slug: string; title: string; occasion: Occasion; kind: ListKind; piece_title: string; piece_image: string; goal_cents: number; message: string; status: 'open' | 'closed'; created_at: number; owner_name?: string }

export interface PublicWishlist {
  slug: string; title: string; occasion: Occasion; occasionLabel: string; kind: ListKind; pieceTitle: string; pieceImage: string;
  ownerName: string; message: string; goalCents: number; raisedCents: number; pct: number; reached: boolean; open: boolean; count: number;
  contributions: Array<{ name: string; amountCents: number; message: string; at: number }>;
}

const occasionLabel = (o: string) => OCCASIONS.find((x) => x.id === o)?.label ?? 'Otra ocasión';
const pctOf = (raised: number, goal: number) => (goal > 0 ? Math.min(100, Math.floor((raised * 100) / goal)) : 0); // goal 0 = a list with no figure
const reachedOf = (raised: number, goal: number) => goal > 0 && raised >= goal;

/** What anybody holding the link may see. Names are first name + last initial; no e-mails, no phones, no ids. */
export async function getPublicWishlist(db: Db, slug: unknown): Promise<PublicWishlist | null> {
  if (!validSlug(slug)) return null;
  const l = await prep(db, `SELECT w.*, c.name AS owner_name FROM wishlists w JOIN customers c ON c.id = w.owner_customer_id WHERE w.slug = ?`).bind(slug).first<ListRow>();
  if (!l) return null;
  const agg = await prep(db, `SELECT COALESCE(SUM(amount_cents),0) AS raised, COUNT(*) AS n FROM wishlist_contributions WHERE wishlist_id = ? AND status = 'confirmed'`).bind(l.id).first<{ raised: number; n: number }>();
  const rows = await prep(db, `SELECT c.name, k.amount_cents, k.message, k.confirmed_at FROM wishlist_contributions k JOIN customers c ON c.id = k.contributor_customer_id
                               WHERE k.wishlist_id = ? AND k.status = 'confirmed' ORDER BY k.confirmed_at DESC, k.id DESC LIMIT 20`).bind(l.id).all<{ name: string; amount_cents: number; message: string; confirmed_at: number }>();
  const raised = Number(agg?.raised ?? 0);
  return {
    slug: l.slug, title: l.title, occasion: l.occasion, occasionLabel: occasionLabel(l.occasion), kind: l.kind, pieceTitle: l.piece_title, pieceImage: l.piece_image,
    ownerName: publicName(l.owner_name), message: l.message, goalCents: Number(l.goal_cents), raisedCents: raised, pct: pctOf(raised, Number(l.goal_cents)),
    reached: reachedOf(raised, Number(l.goal_cents)), open: l.status === 'open', count: Number(agg?.n ?? 0),
    contributions: (rows.results ?? []).map((r) => ({ name: publicName(r.name), amountCents: Number(r.amount_cents), message: r.message, at: Number(r.confirmed_at) })),
  };
}

/**
 * What WhatsApp and friends show for a shared list link. Only the list's name and the owner as "Nombre I.", the same as the public page: no message,
 * amounts or contributors. A list that does not exist gets the generic text. DRAFT TEXTS: Julio approves them.
 */
export function listPreview(list: Pick<PublicWishlist, 'title' | 'ownerName'> | null): { title: string; description: string } {
  return list
    ? { title: `${list.title} — lista de deseos de ${list.ownerName}`, description: `Lista de deseos de ${list.ownerName} en Panama Treasures. Abra el enlace para verla.` }
    : { title: 'Lista de deseos — Panama Treasures', description: 'Listas de deseos en Panama Treasures. Abra el enlace para verla.' };
}

export interface MyWishlist { slug: string; title: string; occasionLabel: string; kind: ListKind; pieceImage: string; goalCents: number; raisedCents: number; pct: number; reached: boolean; open: boolean; count: number; createdAt: number }

export async function listMyWishlists(db: Db, ownerId: number): Promise<MyWishlist[]> {
  const r = await prep(db, `SELECT w.*, COALESCE((SELECT SUM(amount_cents) FROM wishlist_contributions k WHERE k.wishlist_id = w.id AND k.status = 'confirmed'),0) AS raised,
                                    (SELECT COUNT(*) FROM wishlist_contributions k WHERE k.wishlist_id = w.id AND k.status = 'confirmed') AS n
                              FROM wishlists w WHERE w.owner_customer_id = ? ORDER BY (w.status = 'open') DESC, w.created_at DESC LIMIT 50`)
    .bind(ownerId).all<ListRow & { raised: number; n: number }>();
  return (r.results ?? []).map((l) => ({
    slug: l.slug, title: l.title, occasionLabel: occasionLabel(l.occasion), kind: l.kind, pieceImage: l.piece_image, goalCents: Number(l.goal_cents),
    raisedCents: Number(l.raised), pct: pctOf(Number(l.raised), Number(l.goal_cents)), reached: reachedOf(Number(l.raised), Number(l.goal_cents)), open: l.status === 'open',
    count: Number(l.n), createdAt: Number(l.created_at),
  }));
}

/** Only the owner may close it; a second close changes nothing. */
export async function closeWishlist(db: Db, ownerId: number, slug: unknown, now: number): Promise<{ ok: boolean }> {
  if (!validSlug(slug)) return { ok: false };
  const r = await prep(db, `UPDATE wishlists SET status = 'closed', closed_at = ? WHERE slug = ? AND owner_customer_id = ? AND status = 'open'`).bind(now, slug, ownerId).run();
  return { ok: Number(r.meta?.changes ?? 0) === 1 };
}

export interface Contribution { slug: string; amountCents: number; message: string; method: (typeof GIFT_METHODS)[number] }

/** Validate a contribution request (before any payment). A list that is closed, or that belongs to the contributor, is refused by the route using the view. */
export function parseContribution(body: unknown, limits: GiftLimits, wish: WishLimits): { ok: true; contribution: Contribution } | { ok: false; fields: string[] } {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const fields: string[] = [];
  if (!validSlug(b.slug)) fields.push('slug');
  const amountCents = Number(b.amountCents);
  if (!isContributionAmount(amountCents, limits, wish)) fields.push('amount');
  const method = (GIFT_METHODS as readonly unknown[]).includes(b.method) ? (b.method as Contribution['method']) : null;
  if (!method) fields.push('method');
  if (fields.length) return { ok: false, fields };
  return { ok: true, contribution: { slug: b.slug as string, amountCents, message: clean(b.message, 140), method: method as Contribution['method'] } };
}

export type ConfirmResult =
  | { ok: true; created: boolean; code: string; cardId: number; goalReachedNow: boolean; ownerEmail: string; ownerName: string; title: string; goalCents: number }
  | { ok: false; error: 'not_found' | 'not_confirmed' | 'bad_order' };

/**
 * Called by the payment webhook / verification AFTER the server marked the contribution confirmed. Idempotent: the lingote is inserted only if this
 * contribution has none, the contributor's gems use the unique ref `wishlist:<id>`, and the "goal reached" flag flips once.
 */
export async function confirmContribution(args: { db: DbBatch; contributionId: number; now: number; code?: string }): Promise<ConfirmResult> {
  const { db, contributionId, now } = args;
  const k = await prep(db, `SELECT k.id, k.wishlist_id, k.contributor_customer_id, k.amount_cents, k.status, k.message, k.gift_card_id,
                                   w.owner_customer_id, w.title, w.goal_cents, o.name AS owner_name, o.email AS owner_email
                              FROM wishlist_contributions k JOIN wishlists w ON w.id = k.wishlist_id JOIN customers o ON o.id = w.owner_customer_id WHERE k.id = ?`)
    .bind(contributionId).first<{ id: number; wishlist_id: number; contributor_customer_id: number; amount_cents: number; status: string; message: string; gift_card_id: number | null;
      owner_customer_id: number; title: string; goal_cents: number; owner_name: string; owner_email: string }>();
  if (!k) return { ok: false, error: 'not_found' };
  if (k.status !== 'confirmed') return { ok: false, error: 'not_confirmed' };
  if (!isContributionAmount(Number(k.amount_cents), null, null)) return { ok: false, error: 'bad_order' }; // already paid: only sanity-checked, not against today's limits
  const done = (cardId: number, code: string, created: boolean, goalReachedNow: boolean): ConfirmResult =>
    ({ ok: true, created, code, cardId, goalReachedNow, ownerEmail: k.owner_email, ownerName: k.owner_name, title: k.title, goalCents: Number(k.goal_cents) });
  if (k.gift_card_id) {
    const c = await prep(db, `SELECT id, code FROM gift_cards WHERE id = ?`).bind(k.gift_card_id).first<{ id: number; code: string }>();
    if (c) return done(c.id, c.code, false, false);
  }
  const s = await loadSettings(db);
  const earn = earnForPurchase(Number(k.amount_cents), s);
  const points = 'points' in earn ? earn.points : 0; // no point value set: the lingote is still issued, the contributor's gems are 0 and the admin sees it
  const code = args.code ?? newGiftCode();
  const expires = s.giftExpiryDays ? now + s.giftExpiryDays * DAY_MS : null;
  const statements = [
    prep(db, `INSERT INTO gift_cards (code, amount_cents, source, payment_id, buyer_customer_id, recipient_name, recipient_whatsapp, recipient_email, message, owner_customer_id, claimed_at, status, created_at, expires_at)
              SELECT ?, ?, 'purchase', NULL, ?, ?, '', ?, ?, ?, ?, 'active', ?, ? WHERE NOT EXISTS (SELECT 1 FROM wishlist_contributions WHERE id = ? AND gift_card_id IS NOT NULL)`)
      .bind(code, k.amount_cents, k.contributor_customer_id, k.owner_name, k.owner_email, k.message, k.owner_customer_id, now, now, expires, contributionId),
    prep(db, `UPDATE wishlist_contributions SET gift_card_id = (SELECT id FROM gift_cards WHERE code = ?) WHERE id = ? AND gift_card_id IS NULL`).bind(code, contributionId),
  ];
  if (points > 0) {
    statements.push(prep(db, `INSERT OR IGNORE INTO points_ledger (customer_id, delta, reason, ref, note, multiplier, created_by, created_at) VALUES (?, ?, 'gift_purchase', ?, '', ?, 'system', ?)`)
      .bind(k.contributor_customer_id, points, `wishlist:${contributionId}`, 'multiplier' in earn ? earn.multiplier : 1, now));
  }
  // the goal flag flips in the same batch, once: only when the confirmed total already reaches the goal and nobody flipped it before
  statements.push(prep(db, `UPDATE wishlists SET goal_notified_at = ? WHERE id = ? AND goal_notified_at IS NULL AND goal_cents > 0
                            AND (SELECT COALESCE(SUM(amount_cents),0) FROM wishlist_contributions WHERE wishlist_id = ? AND status = 'confirmed') >= goal_cents`).bind(now, k.wishlist_id, k.wishlist_id));
  const out = await db.batch(statements);
  const card = await prep(db, `SELECT g.id, g.code FROM wishlist_contributions k JOIN gift_cards g ON g.id = k.gift_card_id WHERE k.id = ?`).bind(contributionId).first<{ id: number; code: string }>();
  if (!card) return { ok: false, error: 'bad_order' };
  const goalReachedNow = Number(out[out.length - 1]?.meta?.changes ?? 0) === 1;
  return done(card.id, card.code, card.code === code, goalReachedNow);
}

/**
 * "Your list reached its goal" notice for the owner. The subject and body are the texts the shop edits in Admin → Lealtad → Textos
 * (`goal_mail_subject`, `goal_mail_body`); pass `copy` = what loadClientCopy returned, or nothing for the draft wording. The signature is fixed.
 */
export function buildGoalMail(c: { ownerName: string; title: string; goalCents: number }, siteUrl: string, copy?: Partial<Record<string, unknown>> | null): { subject: string; text: string } {
  const t = resolveCopy(copy);
  const vars = { nombre: c.ownerName.trim().split(/\s+/)[0] || 'Hola', lista: c.title, monto: usd(c.goalCents), enlace: `${siteUrl}/cuenta/billetera` };
  return { subject: fillCopy(t.goal_mail_subject, vars), text: `${fillCopy(t.goal_mail_body, vars)}\n\nPanama Treasures · Ciudad de Panamá` };
}

/**
 * Sends the "goal reached" notice after a contribution was confirmed. Call it with the result of confirmContribution; it does nothing unless the list
 * reached its goal in THAT confirmation (goalReachedNow is true once per list), and it never throws: a mail problem must not undo the contribution
 * (the lingote and the gems are already saved). `deps.send` is the mail sender (sendGoalMail in account-server.ts), `deps.copy` loads the texts the
 * shop edited (loadClientCopy). Returns 'not_needed' when there is nothing to send. NOT connected yet: there is no payment webhook (see the file header).
 */
export async function notifyGoalReached(
  r: ConfirmResult,
  siteUrl: string,
  deps: { copy: () => Promise<Partial<Record<string, unknown>>>; send: (to: string, mail: { subject: string; text: string }) => Promise<MailStatus> },
): Promise<MailStatus | 'not_needed'> {
  if (!r.ok || !r.goalReachedNow || !r.ownerEmail) return 'not_needed';
  try {
    let copy: Partial<Record<string, unknown>> = {};
    try { copy = await deps.copy(); } catch { /* the draft wording is used */ }
    return await deps.send(r.ownerEmail, buildGoalMail({ ownerName: r.ownerName, title: r.title, goalCents: r.goalCents }, siteUrl, copy));
  } catch {
    return 'failed';
  }
}
