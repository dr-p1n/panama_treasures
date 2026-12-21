import { createWishlist, listMyWishlists, parseListInput } from '@/lib/wishlist-logic';
import { findPiece } from '@/lib/wishlist-catalog';
import { readJson } from '@/lib/account-server';
import { loadSettings } from '@/lib/loyalty-logic';
import { reply, sameOrigin, withCustomer } from '@/lib/loyalty-server';

export const runtime = 'edge';

// GET: my wishlists with their totals. POST: create one. The piece, its title, image and price come from the catalog on the server, never from the browser.
export async function GET(request: Request) {
  return withCustomer(request, async (c, db) => reply(200, { ok: true, lists: await listMyWishlists(db, c.id) }));
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return reply(403, { ok: false, error: 'forbidden' });
  const body = await readJson(request, 4096);
  if (!body.ok) return reply(body.status, { ok: false, error: 'invalid' });
  return withCustomer(request, async (c, db) => {
    const { wish } = await loadSettings(db); // the goal range and the open-lists limit the shop set (Admin → Lealtad → Ajustes)
    const p = parseListInput(body.body, findPiece, wish);
    if (!p.ok) return reply(400, { ok: false, error: 'invalid', fields: p.fields });
    const r = await createWishlist({ db, ownerId: c.id, input: p.input, piece: p.piece, now: Date.now(), maxOpen: wish.maxOpen });
    return r.ok ? reply(200, { ok: true, slug: r.slug }) : reply(r.error === 'too_many_open' ? 409 : 503, { ok: false, error: r.error });
  });
}
