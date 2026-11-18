import { getRequestContext } from '@cloudflare/next-on-pages';
import { handleMenu, type Db } from '@/lib/vip-logic';

export const runtime = 'edge';

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' },
  });

// POST { code }: opens the invite-only menu. POST, not GET, so a code never sits in a URL, a log or a cache. A wrong, revoked or expired
// code is one and the same 404. No IP is read or stored; the rule lives in src/lib/vip-logic.ts (tested without Next).
export async function POST(request: Request) {
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) return reply(403, { ok: false, error: 'forbidden' });
  const text = await request.text();
  if (text.length > 1024) return reply(413, { ok: false, error: 'too_large' });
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
  const code = body && typeof body === 'object' ? (body as Record<string, unknown>).code : undefined;
  const result = await handleMenu({ code, db, now: Date.now() });
  return reply(result.status, result.body);
}
