import { SESSION_COOKIE, handleMe, readCookie } from '@/lib/account-logic';
import { getDb, reply } from '@/lib/account-server';

export const runtime = 'edge';

// GET: who is signed in (name, e-mail, WhatsApp), or 401.
export async function GET(request: Request) {
  const r = await handleMe({ token: readCookie(request.headers.get('cookie'), SESSION_COOKIE), db: getDb(), now: Date.now() });
  return reply(r.status, r.body);
}
