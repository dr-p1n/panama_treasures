// The thin Next side of the loyalty / wallet / gift routes: who is signed in, the D1 binding, the replies. The rules live in loyalty-logic.ts.
import { SESSION_COOKIE, customerForToken, readCookie, type Customer } from '@/lib/account-logic';
import type { DbBatch } from '@/lib/loyalty-logic';
import { getDb, reply, sameOrigin } from '@/lib/account-server';

export { reply, sameOrigin };

/** Run `fn` for the signed-in customer. 503 without a database, 401 without a valid session. */
export async function withCustomer(request: Request, fn: (c: Customer, db: DbBatch) => Promise<Response>): Promise<Response> {
  const db = getDb();
  if (!db) return reply(503, { ok: false, error: 'unavailable' });
  try {
    const customer = await customerForToken(db, readCookie(request.headers.get('cookie'), SESSION_COOKIE), Date.now());
    if (!customer) return reply(401, { ok: false, error: 'no_session' });
    return await fn(customer, db as unknown as DbBatch);
  } catch {
    return reply(503, { ok: false, error: 'unavailable' });
  }
}
