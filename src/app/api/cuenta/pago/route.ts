import { reply, withCustomer } from '@/lib/loyalty-server';
import { getPaymentStatus } from '@/lib/payments-logic';

export const runtime = 'edge';

// GET ?kind=gift_card|contribution&id=N : status of the signed-in customer's OWN order (pending / confirmed / failed / expired), for the confirmation screen
// to poll after the provider's checkout. The lingote's code appears once its payment is confirmed. Someone else's id answers 404.
export async function GET(request: Request) {
  const url = new URL(request.url);
  const kind = url.searchParams.get('kind');
  const id = Number(url.searchParams.get('id'));
  if ((kind !== 'gift_card' && kind !== 'contribution') || !Number.isSafeInteger(id) || id <= 0) return reply(400, { ok: false, error: 'invalid' });
  return withCustomer(request, async (c, db) => {
    const s = await getPaymentStatus(db, c.id, kind, id);
    return s ? reply(200, { ok: true, status: s.status, code: s.code }) : reply(404, { ok: false, error: 'not_found' });
  });
}
