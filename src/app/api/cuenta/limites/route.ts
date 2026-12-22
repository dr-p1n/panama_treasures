import { loadClientCopy, loadSettings } from '@/lib/loyalty-logic';
import { getDb, reply } from '@/lib/account-server';
import { onlinePaymentsOpen } from '@/lib/payments-open';

export const runtime = 'edge';

// GET: the amounts a lingote can be bought for (quick buttons and the "Otro" range) and the wishlist limits (goal range, open lists, quick-button cap), set by the shop in Admin → Lealtad → Ajustes. PUBLIC (a shared
// wishlist page needs it before sign-in) and the texts the shop edited in Admin → Lealtad → Textos (`copy`), and whether the site can take payments (`payments`). It carries nothing else: no customer, no other setting.
export async function GET() {
  const db = getDb();
  if (!db) return reply(503, { ok: false, error: 'unavailable' });
  try {
    const [s, copy] = await Promise.all([loadSettings(db), loadClientCopy(db)]);
    return reply(200, { ok: true, limits: s.gift, wish: s.wish, copy, payments: onlinePaymentsOpen() });
  } catch {
    return reply(503, { ok: false, error: 'unavailable' });
  }
}
