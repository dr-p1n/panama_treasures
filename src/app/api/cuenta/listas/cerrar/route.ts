import { closeWishlist } from '@/lib/wishlist-logic';
import { readJson } from '@/lib/account-server';
import { reply, sameOrigin, withCustomer } from '@/lib/loyalty-server';

export const runtime = 'edge';

// POST { slug }: close one of MY lists (only its owner can).
export async function POST(request: Request) {
  if (!sameOrigin(request)) return reply(403, { ok: false, error: 'forbidden' });
  const body = await readJson(request);
  if (!body.ok) return reply(body.status, { ok: false, error: 'invalid' });
  return withCustomer(request, async (c, db) => {
    const r = await closeWishlist(db, c.id, body.body.slug, Date.now());
    return r.ok ? reply(200, { ok: true }) : reply(404, { ok: false, error: 'not_found' });
  });
}
