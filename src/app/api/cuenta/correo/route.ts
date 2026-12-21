import { SESSION_COOKIE, confirmEmailChange, readCookie, requestEmailChange } from '@/lib/account-logic';
import { getDb, pepper, readJson, reply, sameOrigin, sendPinMail } from '@/lib/account-server';

export const runtime = 'edge';

// POST { correo }: mails a PIN to the new address. POST { correo, pin }: confirms it and switches the account to that address.
export async function POST(request: Request) {
  if (!sameOrigin(request)) return reply(403, { ok: false, error: 'forbidden' });
  const body = await readJson(request);
  if (!body.ok) return reply(body.status, { ok: false, error: 'invalid' });
  const token = readCookie(request.headers.get('cookie'), SESSION_COOKIE);
  const base = { token, newEmail: body.body.correo, db: getDb(), pepper: pepper(), now: Date.now() };
  const r = body.body.pin === undefined ? await requestEmailChange({ ...base, send: sendPinMail }) : await confirmEmailChange({ ...base, pin: body.body.pin });
  return reply(r.status, r.body);
}
