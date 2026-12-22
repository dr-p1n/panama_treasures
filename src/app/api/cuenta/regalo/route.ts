import { loadSettings, parseGiftOrder } from '@/lib/loyalty-logic';
import { readJson } from '@/lib/account-server';
import { reply, sameOrigin, withCustomer } from '@/lib/loyalty-server';

export const runtime = 'edge';

// POST an order of the 4-step gift flow. The order is validated here; the payment itself (Yappy, PagueloFacil) is NOT wired yet: it needs the shop's
// credentials and the providers' official documentation (brief, rule 6), so this answers `payments_unavailable` and writes nothing. When the
// providers are wired, this route creates the `payments` row and returns the provider's checkout; the certificate is then born ONLY in
// createGiftCardFromPayment(), after the server confirms the payment (never from the browser).
export async function POST(request: Request) {
  if (!sameOrigin(request)) return reply(403, { ok: false, error: 'forbidden' });
  const body = await readJson(request, 4096);
  if (!body.ok) return reply(body.status, { ok: false, error: 'invalid' });
  return withCustomer(request, async (_c, db) => {
    const p = parseGiftOrder(body.body, (await loadSettings(db)).gift);
    if (!p.ok) return reply(400, { ok: false, error: 'invalid', fields: p.fields });
    return reply(503, { ok: false, error: 'payments_unavailable' });
  });
}
