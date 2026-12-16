import { loadSettings, parseGiftOrder } from '@/lib/loyalty-logic';
import { readJson } from '@/lib/account-server';
import { reply, sameOrigin, withCustomer } from '@/lib/loyalty-server';
import { getProvider } from '@/lib/payment-providers';
import { attachProviderRef, createPendingGiftPayment, expireStalePending, markCheckoutFailed } from '@/lib/payments-logic';

export const runtime = 'edge';

// POST an order of the 4-step gift flow. It is validated here; if the chosen method has a provider adapter the order is written as PENDING and the provider's
// checkout is returned. The lingote is born ONLY in createGiftCardFromPayment(), after the server confirms the payment (settle(), never from the browser).
// With no adapter for the method (no official docs / credentials yet) it answers `payments_unavailable` and writes nothing.
export async function POST(request: Request) {
  if (!sameOrigin(request)) return reply(403, { ok: false, error: 'forbidden' });
  const body = await readJson(request, 4096);
  if (!body.ok) return reply(body.status, { ok: false, error: 'invalid' });
  return withCustomer(request, async (c, db) => {
    const p = parseGiftOrder(body.body, (await loadSettings(db)).gift);
    if (!p.ok) return reply(400, { ok: false, error: 'invalid', fields: p.fields });
    const provider = getProvider(p.order.method);
    if (!provider) return reply(503, { ok: false, error: 'payments_unavailable' });
    const now = Date.now();
    await expireStalePending(db, now);
    const id = await createPendingGiftPayment({ db, customerId: c.id, order: p.order, now });
    try {
      const started = await provider.createCheckout({ kind: 'gift_card', id, amountCents: p.order.amountCents, description: 'Lingote Panama Treasures' });
      if (!(await attachProviderRef(db, 'gift_card', id, started.providerRef))) throw new Error('ref');
      return reply(200, { ok: true, kind: 'gift_card', id, provider: p.order.method, checkout: started.checkout });
    } catch {
      await markCheckoutFailed(db, 'gift_card', id);
      return reply(502, { ok: false, error: 'provider_error' });
    }
  });
}
