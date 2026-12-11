import { loadSettings } from '@/lib/loyalty-logic';
import { getPublicWishlist, parseContribution } from '@/lib/wishlist-logic';
import { readJson } from '@/lib/account-server';
import { reply, sameOrigin, withCustomer } from '@/lib/loyalty-server';

export const runtime = 'edge';

// POST a contribution to a list. Validated here; the payment itself (Yappy, PagueloFacil) is NOT wired yet (it needs the shop's credentials and the providers'
// official documentation), so this answers `payments_unavailable` and writes nothing. When wired, the contribution is confirmed on the server and only then
// does confirmContribution() create the lingote in the owner's Bóveda and pay the contributor's gems.
export async function POST(request: Request) {
  if (!sameOrigin(request)) return reply(403, { ok: false, error: 'forbidden' });
  const body = await readJson(request, 4096);
  if (!body.ok) return reply(body.status, { ok: false, error: 'invalid' });
  return withCustomer(request, async (c, db) => {
    const { gift, wish } = await loadSettings(db);
    const p = parseContribution(body.body, gift, wish);
    if (!p.ok) return reply(400, { ok: false, error: 'invalid', fields: p.fields });
    const list = await getPublicWishlist(db, p.contribution.slug);
    if (!list) return reply(404, { ok: false, error: 'not_found' });
    if (!list.open) return reply(409, { ok: false, error: 'closed' });
    const mine = await db.prepare(`SELECT 1 AS x FROM wishlists WHERE slug = ? AND owner_customer_id = ?`).bind(p.contribution.slug, c.id).first();
    if (mine) return reply(409, { ok: false, error: 'own_list' });
    return reply(503, { ok: false, error: 'payments_unavailable' });
  });
}
