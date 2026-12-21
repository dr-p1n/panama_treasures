import { redeemDiscount } from '@/lib/loyalty-logic';
import { readJson } from '@/lib/account-server';
import { reply, sameOrigin, withCustomer } from '@/lib/loyalty-server';

export const runtime = 'edge';

// POST { rewardId, nonce }: spend points on a reward and get its in-store discount (DS-XXXX) (one atomic batch; see redeemDiscount).
export async function POST(request: Request) {
  if (!sameOrigin(request)) return reply(403, { ok: false, error: 'forbidden' });
  const body = await readJson(request);
  if (!body.ok) return reply(body.status, { ok: false, error: 'invalid' });
  return withCustomer(request, async (c, db) => {
    const r = await redeemDiscount({ db, customerId: c.id, rewardId: body.body.rewardId, nonce: body.body.nonce, now: Date.now() });
    return reply(r.status, r.body);
  });
}
