// The opt-out from VIP e-mail, pure: no imports, so `node --test` can run it without Next (scripts/test-vip-email.mjs) and the route stays a thin
// wrapper. Every VIP e-mail carries the client's opt-out token (admin/src/lib/vip-email.js makes it); this switches e-mail off for that one client.
//
// Quiet on purpose: a token that matches nobody answers the same "ok" as one that did, so the page never tells anyone who is on the list.
// The history keeps only the client's id and the word "email_optout"; no address, no name.

export const TOKEN_RE = /^[a-z0-9]{24}$/;

export interface Db {
  prepare(sql: string): { bind(...values: unknown[]): { run(): Promise<{ meta?: { changes?: number } }> } };
}

export interface HandlerResult {
  status: number;
  body: { ok: boolean; error?: string };
}

export async function handleUnsubscribe(args: { token: unknown; db: Db | undefined; now: number }): Promise<HandlerResult> {
  const { token, db, now } = args;
  if (typeof token !== 'string' || !TOKEN_RE.test(token)) return { status: 400, body: { ok: false, error: 'invalid' } };
  if (!db) return { status: 503, body: { ok: false, error: 'unavailable' } };
  try {
    // First opt-out only: a second press (or a mail app that calls twice) does not move the date or add a second history line.
    const res = await db.prepare(`UPDATE vip_clients SET email_optout_at = ? WHERE email_token = ? AND email_token != '' AND email_optout_at IS NULL`).bind(now, token).run();
    if ((res.meta?.changes ?? 0) === 1) {
      await db.prepare(`INSERT INTO vip_client_events (client_id, field, actor, at) SELECT id, 'email_optout', 'client', ? FROM vip_clients WHERE email_token = ?`).bind(now, token).run();
    }
  } catch {
    return { status: 503, body: { ok: false, error: 'unavailable' } };
  }
  return { status: 200, body: { ok: true } };
}
