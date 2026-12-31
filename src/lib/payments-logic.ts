// Payments core (Panama Treasures 3.0), provider-NEUTRAL. Tests: scripts/test-payments.mjs.
//
// What this guarantees (each has a test):
//  * An order (lingote purchase or list contribution) is written as PENDING before the customer is sent to pay. Nothing is issued from a pending row.
//  * A provider notice (webhook or verification) is turned into a ProviderEvent by the provider's adapter (it verifies the signature there) and given to settle().
//    settle() confirms the order ONCE and only if the provider, the order and the AMOUNT match; then the lingote / contribution is created through the same
//    idempotent functions as before (createGiftCardFromPayment, confirmContribution). The same notice twice, or a crash between the two steps and a retry, never
//    issues twice and never loses a paid order.
//  * A confirmed order is never downgraded by a later "failed" notice. An order that expired on our side but was paid anyway IS confirmed (the money arrived),
//    except with Yappy: a payment notice for a failed or expired Yappy order issues nothing and is recorded as 'manual_review' for the shop (Julio, 2026-12-31).
//  * Mails (recipient of a lingote, "goal reached") are sent only on the FIRST confirmation and never undo it if they fail.
//
// NOT here (needs the providers' OFFICIAL documentation and the shop's credentials, see src/lib/payment-providers.ts): how a checkout is created, how a notice is
// authenticated and what it looks like. Until an adapter exists, getProvider() answers null and the routes keep answering `payments_unavailable`.
import type { Db, MailStatus } from './account-logic';
import { GIFT_METHODS, createGiftCardFromPayment, buildGiftMail, type CreatedCard, type DbBatch, type GiftOrder, type Stmt } from './loyalty-logic.ts';
import { confirmContribution, notifyGoalReached, type Contribution, type ConfirmResult } from './wishlist-logic.ts';

type Prepared = { bind(...values: unknown[]): Stmt };
const prep = (db: Db, sql: string): Prepared => db.prepare(sql) as unknown as Prepared;

export type Provider = (typeof GIFT_METHODS)[number];
export type PaymentKind = 'gift_card' | 'contribution';
export const isProvider = (v: unknown): v is Provider => (GIFT_METHODS as readonly unknown[]).includes(v);

/** DRAFT: how long a checkout may stay pending before we mark it expired (a payment that arrives later is still honoured; Yappy: manual review). Julio approves the figure. */
export const PENDING_TTL_MS = 2 * 60 * 60 * 1000;

/** What an adapter hands to settle() once it has verified the provider's notice. `id` is OUR id (payments.id or wishlist_contributions.id). */
export interface ProviderEvent {
  provider: Provider;
  eventId: string;       // the provider's id of this notice/transaction: the idempotency key
  kind: PaymentKind;
  id: number;
  outcome: 'confirmed' | 'failed';
  amountCents: number;   // what the provider says it charged, in USD cents
  providerRef: string;   // the provider's order/transaction id ('' if none)
}

/** Finds OUR order by the provider's order id, for notices that carry nothing else (see findOrderByRef). */
export type OrderLookup = (provider: Provider, providerRef: string) => Promise<{ kind: PaymentKind; id: number; amountCents: number } | null>;

/** The contract an adapter must fulfil. */
export interface PaymentProvider {
  id: Provider;
  /** Start a payment for an order we already wrote as pending. `checkout` is passed to the browser as is (url, token, whatever the provider needs). */
  createCheckout(args: { kind: PaymentKind; id: number; amountCents: number; description: string; payerPhone?: string; notifyUrl?: string }): Promise<{ providerRef: string | null; checkout: Record<string, unknown> }>;
  /** Verify and read a notice from the provider. null when it is not authentic or not about a payment of ours. Must not trust anything unsigned. */
  readEvent(request: Request, lookup: OrderLookup): Promise<ProviderEvent | null>;
}

const TABLE: Record<PaymentKind, 'payments' | 'wishlist_contributions'> = { gift_card: 'payments', contribution: 'wishlist_contributions' };

// ───────────────────────────── pending orders ─────────────────────────────

/** Write the pending purchase of a lingote. The order is stored so the lingote can be created later from the server's own copy, never from the browser. */
export async function createPendingGiftPayment(args: { db: DbBatch; customerId: number; order: GiftOrder; now: number }): Promise<number> {
  const { db, customerId, order, now } = args;
  const r = await prep(db, `INSERT INTO payments (customer_id, provider, purpose, amount_cents, status, order_payload, created_at) VALUES (?, ?, 'gift_card', ?, 'pending', ?, ?)`)
    .bind(customerId, order.method, order.amountCents, JSON.stringify(order), now).run();
  return Number(r.meta?.last_row_id);
}

/** Write the pending contribution to an OPEN list. null when the list does not exist or is closed. */
export async function createPendingContribution(args: { db: DbBatch; customerId: number; contribution: Contribution; now: number }): Promise<number | null> {
  const { db, customerId, contribution: k, now } = args;
  const w = await prep(db, `SELECT id FROM wishlists WHERE slug = ? AND status = 'open'`).bind(k.slug).first<{ id: number }>();
  if (!w) return null;
  const r = await prep(db, `INSERT INTO wishlist_contributions (wishlist_id, contributor_customer_id, amount_cents, provider, status, message, created_at) VALUES (?, ?, ?, ?, 'pending', ?, ?)`)
    .bind(w.id, customerId, k.amountCents, k.method, k.message, now).run();
  return Number(r.meta?.last_row_id);
}

/** The provider refused to start the checkout: close the pending row so it does not wait for nothing. Never touches a confirmed one. */
export async function markCheckoutFailed(db: Db, kind: PaymentKind, id: number): Promise<void> {
  await prep(db, `UPDATE ${TABLE[kind]} SET status = 'failed' WHERE id = ? AND status = 'pending'`).bind(id).run();
}

/** Keep the provider's order id at checkout time, when it gives one. A second order with the same id is refused by the unique index: returns false. */
export async function attachProviderRef(db: Db, kind: PaymentKind, id: number, ref: string | null): Promise<boolean> {
  if (!ref) return true;
  try {
    await prep(db, `UPDATE ${TABLE[kind]} SET provider_ref = ? WHERE id = ? AND provider_ref IS NULL`).bind(ref, id).run();
    return true;
  } catch {
    return false;
  }
}

/** The order that owns a provider's order id (unique per provider in each table), with the amount frozen when it was created. */
export async function findOrderByRef(db: Db, provider: Provider, providerRef: string): ReturnType<OrderLookup> {
  for (const [kind, table] of Object.entries(TABLE) as [PaymentKind, string][]) {
    const r = await prep(db, `SELECT id, amount_cents FROM ${table} WHERE provider = ? AND provider_ref = ?`).bind(provider, providerRef).first<{ id: number; amount_cents: number }>();
    if (r) return { kind, id: Number(r.id), amountCents: Number(r.amount_cents) };
  }
  return null;
}

/** Mark old pending orders as expired. Returns how many. A payment that still arrives later is confirmed by settle() (Yappy: manual review). */
export async function expireStalePending(db: Db, now: number, ttlMs: number = PENDING_TTL_MS): Promise<number> {
  let n = 0;
  for (const t of Object.values(TABLE)) {
    const r = await prep(db, `UPDATE ${t} SET status = 'expired' WHERE status = 'pending' AND created_at < ?`).bind(now - ttlMs).run();
    n += Number(r.meta?.changes ?? 0);
  }
  return n;
}

// ───────────────────────────── settling ─────────────────────────────

export type SettleResult =
  | { ok: true; outcome: 'confirmed'; duplicate: boolean; gift?: CreatedCard; contribution?: Extract<ConfirmResult, { ok: true }>; problem?: string }
  | { ok: true; outcome: 'failed' | 'pending' | 'expired'; duplicate: boolean; problem?: 'manual_review' }
  | { ok: false; error: 'not_found' | 'provider_mismatch' | 'amount_mismatch' | 'ref_conflict' };

const isUnique = (e: unknown) => /UNIQUE constraint failed/i.test(String((e as Error)?.message ?? e));

/**
 * Apply a verified provider notice. Safe to call any number of times with the same notice. The order is confirmed only when provider and amount match what we
 * stored; a notice that does not match is recorded and changes nothing (the order stays pending, the shop can look at `payment_events`).
 */
export async function settle(args: { db: DbBatch; event: ProviderEvent; now: number; code?: string }): Promise<SettleResult> {
  const { db, event: ev, now } = args;
  const table = TABLE[ev.kind];
  const record = (outcome: string) =>
    prep(db, `INSERT OR IGNORE INTO payment_events (payment_id, provider, event_id, outcome, at) VALUES (?, ?, ?, ?, ?)`).bind(ev.kind === 'gift_card' ? ev.id : null, ev.provider, ev.eventId, outcome, now);
  const row = await prep(db, `SELECT id, provider, amount_cents, status FROM ${table} WHERE id = ?`).bind(ev.id).first<{ id: number; provider: string; amount_cents: number; status: string }>();
  if (!row) { await record('ignored').run(); return { ok: false, error: 'not_found' }; }
  if (row.provider !== ev.provider) { await record('ignored').run(); return { ok: false, error: 'provider_mismatch' }; }
  if (ev.outcome === 'confirmed' && Number(ev.amountCents) !== Number(row.amount_cents)) { await record('amount_mismatch').run(); return { ok: false, error: 'amount_mismatch' }; }

  let duplicate = false;
  let seenBefore = false;
  const payable = ev.provider === 'yappy' ? `('pending')` : `('pending','expired')`; // statuses a payment notice may still confirm
  let extra = false; // a NEW transaction for an order that was already paid: the second payment is not issued again, the shop must look at it (refund or not)
  if (ev.outcome === 'confirmed' && row.status === 'confirmed') {
    const seen = await prep(db, `SELECT 1 AS x FROM payment_events WHERE provider = ? AND event_id = ?`).bind(ev.provider, ev.eventId).first();
    if (!seen) { await record('extra_payment').run(); extra = true; }
  }
  if (ev.outcome === 'confirmed' && !extra) {
    try {
      const out = await db.batch([
        record('confirmed'),
        prep(db, `UPDATE ${table} SET status = 'confirmed', provider_ref = COALESCE(provider_ref, ?), confirmed_at = ? WHERE id = ? AND status IN ${payable}`).bind(ev.providerRef || null, now, ev.id),
      ]);
      seenBefore = Number(out[0]?.meta?.changes ?? 0) === 0;
      duplicate = Number(out[1]?.meta?.changes ?? 0) === 0;
    } catch (e) {
      if (isUnique(e)) return { ok: false, error: 'ref_conflict' }; // the batch rolled back: that provider id already belongs to another order
      throw e;
    }
  } else if (ev.outcome === 'failed') {
    // a failure never undoes a confirmation: it is recorded as ignored and the order is left as it is
    const r = await db.batch([
      record(row.status === 'confirmed' ? 'ignored' : 'failed'),
      prep(db, `UPDATE ${table} SET status = 'failed' WHERE id = ? AND status = 'pending'`).bind(ev.id),
    ]);
    duplicate = Number(r[0]?.meta?.changes ?? 0) === 0;
  }

  const now2 = await prep(db, `SELECT status FROM ${table} WHERE id = ?`).bind(ev.id).first<{ status: string }>();
  const status = now2?.status ?? row.status;
  if (status !== 'confirmed') {
    const unpaid = status as 'failed' | 'pending' | 'expired';
    if (ev.outcome !== 'confirmed') return { ok: true, outcome: unpaid, duplicate };
    // the provider says it was paid but our order could no longer be confirmed: nothing is issued, the shop looks at it
    await prep(db, `UPDATE payment_events SET outcome = 'manual_review' WHERE provider = ? AND event_id = ?`).bind(ev.provider, ev.eventId).run();
    return { ok: true, outcome: unpaid, duplicate: seenBefore, problem: 'manual_review' };
  }

  // created through the idempotent functions: a repeat (or a retry after a crash right here) returns the same lingote and writes nothing more
  if (ev.kind === 'gift_card') {
    const g = await createGiftCardFromPayment({ db, paymentId: ev.id, now, code: args.code });
    if ('error' in g) return { ok: true, outcome: 'confirmed', duplicate, problem: g.error };
    return { ok: true, outcome: 'confirmed', duplicate: duplicate || extra, gift: g, ...(extra ? { problem: 'extra_payment' } : {}) };
  }
  const c = await confirmContribution({ db, contributionId: ev.id, now, code: args.code });
  if (!c.ok) return { ok: true, outcome: 'confirmed', duplicate, problem: c.error };
  return { ok: true, outcome: 'confirmed', duplicate: duplicate || extra, contribution: c, ...(extra ? { problem: 'extra_payment' } : {}) };
}

export interface SettleDeps {
  siteUrl: string;
  sendGiftMail: (to: string, mail: { subject: string; text: string; html: string }) => Promise<MailStatus>;
  sendGoalMail: (to: string, mail: { subject: string; text: string }) => Promise<MailStatus>;
  copy: () => Promise<Partial<Record<string, unknown>>>;
}

/**
 * settle() plus the mails. The recipient's mail goes out only when THIS call created the lingote; the goal notice only when this confirmation reached the
 * goal (once per list). A mail problem is returned, never thrown, and never undoes the payment.
 */
export async function settleAndNotify(args: { db: DbBatch; event: ProviderEvent; now: number; code?: string }, deps: SettleDeps): Promise<SettleResult & { mail?: MailStatus | 'not_needed' }> {
  const r = await settle(args);
  if (!r.ok || r.outcome !== 'confirmed') return r;
  try {
    if (r.gift?.created) {
      const exp = await prep(args.db, `SELECT expires_at FROM gift_cards WHERE id = ?`).bind(r.gift.cardId).first<{ expires_at: number | null }>();
      const mail = buildGiftMail({ recipientName: r.gift.recipientName, buyerName: r.gift.buyerName, amountCents: r.gift.amountCents, message: r.gift.message, expiresAt: exp?.expires_at ?? null }, deps.siteUrl);
      return { ...r, mail: r.gift.recipientEmail ? await deps.sendGiftMail(r.gift.recipientEmail, mail) : 'not_needed' };
    }
    if (r.contribution?.created) {
      return { ...r, mail: await notifyGoalReached(r.contribution, deps.siteUrl, { copy: deps.copy, send: deps.sendGoalMail }) };
    }
  } catch {
    return { ...r, mail: 'failed' };
  }
  return { ...r, mail: 'not_needed' };
}

/**
 * A provider's notice, end to end: verify it (the adapter), find our order, settle, send the mails. `known: false` means it is not authentic or not about
 * an order of ours. A verified notice for an order we do not have is still recorded ('unknown_order'): money may have been taken for it.
 */
export async function receiveNotice(args: { db: DbBatch; provider: PaymentProvider; request: Request; now: number; code?: string }, deps: SettleDeps): Promise<{ known: boolean; result?: SettleResult }> {
  const { db, provider, request, now, code } = args;
  let missing = '';
  const event = await provider.readEvent(request, async (id, ref) => {
    const order = await findOrderByRef(db, id, ref);
    if (!order) missing = ref; // the adapter only looks up after verifying the signature
    return order;
  });
  if (!event) {
    if (missing) {
      const status = new URL(request.url).searchParams.get('status') ?? '';
      await prep(db, `INSERT OR IGNORE INTO payment_events (payment_id, provider, event_id, outcome, at) VALUES (?, ?, ?, 'unknown_order', ?)`).bind(null, provider.id, `${missing}:${status}`, now).run();
    }
    return { known: false };
  }
  return { known: true, result: await settleAndNotify({ db, event, now, code }, deps) };
}

// ───────────────────────────── what the customer sees ─────────────────────────────

/** Status of the customer's OWN order, for the confirmation screen to poll. Someone else's id answers null. The lingote's code is shown to its buyer once confirmed. */
export async function getPaymentStatus(db: Db, customerId: number, kind: PaymentKind, id: number): Promise<{ status: string; code: string | null } | null> {
  if (kind === 'gift_card') {
    const p = await prep(db, `SELECT p.status, g.code FROM payments p LEFT JOIN gift_cards g ON g.payment_id = p.id WHERE p.id = ? AND p.customer_id = ? AND p.purpose = 'gift_card'`)
      .bind(id, customerId).first<{ status: string; code: string | null }>();
    return p ? { status: p.status, code: p.status === 'confirmed' ? p.code : null } : null;
  }
  const k = await prep(db, `SELECT status FROM wishlist_contributions WHERE id = ? AND contributor_customer_id = ?`).bind(id, customerId).first<{ status: string }>();
  return k ? { status: k.status, code: null } : null;
}
