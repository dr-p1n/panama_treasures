import { buildWelcomeMail, verifyPin } from '@/lib/account-logic';
import { getDb, pepper, readJson, reply, sameOrigin, sendWelcomeMail, sessionCookie } from '@/lib/account-server';

export const runtime = 'edge';

// POST { email, pin, register?: { name, whatsapp, consent } }: checks the PIN, creates the account if it is new, and sets the session cookie.
export async function POST(request: Request) {
  if (!sameOrigin(request)) return reply(403, { ok: false, error: 'forbidden' });
  const body = await readJson(request);
  if (!body.ok) return reply(body.status, { ok: false, error: 'invalid' });
  const reg = body.body.register;
  const r = await verifyPin({
    email: body.body.email,
    pin: body.body.pin,
    register: reg && typeof reg === 'object' && !Array.isArray(reg) ? (reg as Record<string, unknown>) : null,
    db: getDb(),
    pepper: pepper(),
    now: Date.now(),
  });
  if (r.created) await sendWelcomeMail(r.created.email, buildWelcomeMail(r.created.name));
  return reply(r.status, r.body, r.token ? sessionCookie(r.token) : undefined);
}
