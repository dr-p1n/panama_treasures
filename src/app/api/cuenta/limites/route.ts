import { loadSettings } from '@/lib/loyalty-logic';
import { getDb, reply } from '@/lib/account-server';

export const runtime = 'edge';

// GET: the amounts a lingote can be bought for (quick buttons and the "Otro" range), set by the shop in Admin → Lealtad → Ajustes. PUBLIC (a shared
// wishlist page needs it before sign-in) and it carries nothing else: no customer, no other setting.
export async function GET() {
  const db = getDb();
  if (!db) return reply(503, { ok: false, error: 'unavailable' });
  try {
    return reply(200, { ok: true, limits: (await loadSettings(db)).gift });
  } catch {
    return reply(503, { ok: false, error: 'unavailable' });
  }
}
