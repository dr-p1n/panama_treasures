import { listLiveGames } from '@/lib/nugget-logic';
import { reply, withCustomer } from '@/lib/loyalty-server';

export const runtime = 'edge';

// GET: the arcade. Only the games with a LIVE launch (a campaign between its dates); a game the team retired, or whose campaign ended, is not here.
export async function GET(request: Request) {
  return withCustomer(request, async (_c, db) => reply(200, { ok: true, games: await listLiveGames(db, Date.now()) }));
}
