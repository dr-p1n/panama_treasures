import { getBoard } from '@/lib/nugget-logic';
import { reply, withCustomer } from '@/lib/loyalty-server';

export const runtime = 'edge';

// GET: the live campaign's top 10 (first name + last initial), the signed-in player's best and rank, the launch's skin and prize. No live launch: no table.
export async function GET(request: Request) {
  return withCustomer(request, async (c, db) => reply(200, { ok: true, board: await getBoard(db, c.id, Date.now()) }));
}
