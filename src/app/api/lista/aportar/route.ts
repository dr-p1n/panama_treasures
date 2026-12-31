import { loadSettings } from '@/lib/loyalty-logic';
import { getPublicWishlist, parseContribution } from '@/lib/wishlist-logic';
import { readJson } from '@/lib/account-server';
import { reply, sameOrigin, withCustomer } from '@/lib/loyalty-server';
import { getProvider } from '@/lib/payment-providers';
import { readEnv } from '@/lib/runtime-env';
import { YappyError, yappyPhone } from '@/lib/yappy';
import { attachProviderRef, createPendingContribution, expireStalePending, markCheckoutFailed } from '@/lib/payments-logic';

export const runtime = 'edge';

// POST a contribution to a list. Validated here; if the chosen method has a provider adapter the contribution is written as PENDING and the provider's checkout
// is returned. Only after the server confirms the payment (settle()) does confirmContribution() create the lingote in the owner's Bóveda and pay the contributor's
// gems. With no adapter for the method it answers `payments_unavailable` and writes nothing.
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
    const provider = getProvider(p.contribution.method, readEnv);
    if (!provider) return reply(503, { ok: false, error: 'payments_unavailable' });
    // Yappy sends the charge request to this number: asked for on every payment, never guessed from the account. Not stored.
    const payerPhone = yappyPhone(body.body.phone);
    if (p.contribution.method === 'yappy' && !payerPhone) return reply(400, { ok: false, error: 'invalid', fields: ['phone'] });
    // the notice comes back to the same site that took the order (a preview keeps its own database)
    const notifyUrl = `${new URL(request.url).origin}/api/yappy/ipn`;
    const now = Date.now();
    await expireStalePending(db, now);
    const id = await createPendingContribution({ db, customerId: c.id, contribution: p.contribution, now });
    if (id === null) return reply(409, { ok: false, error: 'closed' });
    try {
      const started = await provider.createCheckout({ kind: 'contribution', id, amountCents: p.contribution.amountCents, payerPhone: payerPhone ?? undefined, notifyUrl, description: 'Aporte a lista de deseos Panama Treasures' });
      if (!(await attachProviderRef(db, 'contribution', id, started.providerRef))) throw new Error('ref');
      return reply(200, { ok: true, kind: 'contribution', id, provider: p.contribution.method, checkout: started.checkout });
    } catch (e) {
      await markCheckoutFailed(db, 'contribution', id);
      return reply(502, { ok: false, error: 'provider_error', ...(e instanceof YappyError ? { code: e.code } : {}) });
    }
  });
}
