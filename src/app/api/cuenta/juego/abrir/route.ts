import { openRun } from '@/lib/nugget-logic';
import { readEnv } from '@/lib/runtime-env';
import { reply, sameOrigin, withCustomer } from '@/lib/loyalty-server';

export const runtime = 'edge';

// POST: the player taps "start". The server writes the run with ITS clock and answers { runId, seed, theme } only while the game has a live launch (an admin campaign between its dates). The seed comes from the secret
// GAME_RUN_SECRET (set by Julio as a Pages secret); without it the game says it is not ready instead of using a seed the player could pick.
export async function POST(request: Request) {
  if (!sameOrigin(request)) return reply(403, { ok: false, error: 'forbidden' });
  return withCustomer(request, async (c, db) => {
    const r = await openRun({ db, customerId: c.id, secret: readEnv('GAME_RUN_SECRET'), now: Date.now() });
    return reply(r.status, r.body);
  });
}
