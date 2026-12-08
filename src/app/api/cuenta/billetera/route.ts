import { getWalletView } from '@/lib/loyalty-logic';
import { reply, withCustomer } from '@/lib/loyalty-server';

export const runtime = 'edge';

// GET: the wallet (certificates with balance and expiry, points, gifts sent). Claims, first, the certificates sent to this customer's e-mail.
export async function GET(request: Request) {
  return withCustomer(request, async (c, db) => reply(200, { ok: true, wallet: await getWalletView(db, c, Date.now()) }));
}
