import { SESSION_COOKIE, readCookie, updateProfile } from '@/lib/account-logic';
import { getDb, readJson, reply, sameOrigin } from '@/lib/account-server';

export const runtime = 'edge';

// POST { name, whatsapp }: the signed-in customer edits their contact data.
export async function POST(request: Request) {
  if (!sameOrigin(request)) return reply(403, { ok: false, error: 'forbidden' });
  const body = await readJson(request);
  if (!body.ok) return reply(body.status, { ok: false, error: 'invalid' });
  const r = await updateProfile({ token: readCookie(request.headers.get('cookie'), SESSION_COOKIE), name: body.body.name, whatsapp: body.body.whatsapp, db: getDb(), now: Date.now() });
  return reply(r.status, r.body);
}
