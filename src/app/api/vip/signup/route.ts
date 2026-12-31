import { getRequestContext } from '@cloudflare/next-on-pages';
import { MAX_BODY, handleSignup } from '@/lib/vip-signup-logic';
import type { Db } from '@/lib/vip-logic';

export const runtime = 'edge';

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' },
  });

// POST: one request to join the VIP list, with a personal link (the team approves it in the admin). Every rule lives in src/lib/vip-signup-logic.ts.
export async function POST(request: Request) {
  // A browser always sends Origin on a cross-site POST; a form on another site must not be able to fill the queue.
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) return reply(403, { ok: false, error: 'forbidden' });
  const text = await request.text();
  if (text.length > MAX_BODY) return reply(413, { ok: false, error: 'too_large' });
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return reply(400, { ok: false, error: 'invalid' });
  }
  let db: Db | undefined;
  try {
    db = (getRequestContext().env as { DB?: Db }).DB;
  } catch {
    db = undefined;
  }
  const result = await handleSignup({ body, db, now: Date.now() });
  return reply(result.status, result.body);
}
