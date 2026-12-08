import { closeRun } from '@/lib/nugget-logic';
import { readJson } from '@/lib/account-server';
import { readEnv } from '@/lib/runtime-env';
import { reply, sameOrigin, withCustomer } from '@/lib/loyalty-server';

export const runtime = 'edge';

// POST { runId, plata, oro, diamante }: the player's run ended. The server measures the duration, recomputes the score and judges it against the
// seeded course (see closeRun). Answers the score and the personal bests (the game pays no loyalty points).
export async function POST(request: Request) {
  if (!sameOrigin(request)) return reply(403, { ok: false, error: 'forbidden' });
  const body = await readJson(request, 512);
  if (!body.ok) return reply(body.status, { ok: false, error: 'invalid' });
  return withCustomer(request, async (c, db) => {
    const r = await closeRun({ db, customerId: c.id, body: body.body, secret: readEnv('GAME_RUN_SECRET'), now: Date.now() });
    return reply(r.status, r.body);
  });
}
