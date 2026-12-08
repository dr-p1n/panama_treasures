import { SESSION_COOKIE, handleLogout, readCookie } from '@/lib/account-logic';
import { clearCookie, getDb, reply, sameOrigin } from '@/lib/account-server';

export const runtime = 'edge';

// POST: closes this session on the server and clears the cookie.
export async function POST(request: Request) {
  if (!sameOrigin(request)) return reply(403, { ok: false, error: 'forbidden' });
  const r = await handleLogout({ token: readCookie(request.headers.get('cookie'), SESSION_COOKIE), db: getDb(), now: Date.now() });
  return reply(r.status, r.body, clearCookie());
}
