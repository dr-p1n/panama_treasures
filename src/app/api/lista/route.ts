import { getPublicWishlist } from '@/lib/wishlist-logic';
import { getDb, reply } from '@/lib/account-server';

export const runtime = 'edge';

// GET ?c=<slug>: the PUBLIC view of a wishlist (no session needed). Only what getPublicWishlist returns: names as first name + initial, never e-mails or phones.
export async function GET(request: Request) {
  const db = getDb();
  if (!db) return reply(503, { ok: false, error: 'unavailable' });
  try {
    const list = await getPublicWishlist(db, new URL(request.url).searchParams.get('c'));
    return list ? reply(200, { ok: true, list }) : reply(404, { ok: false, error: 'not_found' });
  } catch {
    return reply(503, { ok: false, error: 'unavailable' });
  }
}
