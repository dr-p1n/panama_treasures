import { requestPin } from '@/lib/account-logic';
import { getDb, pepper, readJson, reply, sameOrigin, sendPinMail } from '@/lib/account-server';

export const runtime = 'edge';

// POST { email, mode: 'login' | 'register' }: mails a 6-digit PIN. The answer is the same whether or not the address has an account.
export async function POST(request: Request) {
  if (!sameOrigin(request)) return reply(403, { ok: false, error: 'forbidden' });
  const body = await readJson(request);
  if (!body.ok) return reply(body.status, { ok: false, error: 'invalid' });
  const r = await requestPin({ email: body.body.email, mode: body.body.mode, db: getDb(), pepper: pepper(), now: Date.now(), send: sendPinMail });
  return reply(r.status, r.body);
}
