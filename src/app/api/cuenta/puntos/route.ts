import { getPointsView } from '@/lib/loyalty-logic';
import { reply, withCustomer } from '@/lib/loyalty-server';

export const runtime = 'edge';

// GET: the signed-in customer's points screen (balance, level, progress, rewards, recent activity), read from the ledger.
export async function GET(request: Request) {
  return withCustomer(request, async (c, db) => reply(200, { ok: true, points: await getPointsView(db, c.id) }));
}
