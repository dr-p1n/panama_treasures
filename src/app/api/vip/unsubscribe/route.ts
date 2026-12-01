import { getRequestContext } from '@cloudflare/next-on-pages';
import { handleUnsubscribe, type Db } from '@/lib/vip-email-logic';

export const runtime = 'edge';

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' },
  });

// POST only, so a mail scanner or a link preview that merely opens a link (a GET) never unsubscribes anyone. Two callers:
//   the /vip/baja page:           POST { "t": token }
//   a mail app's "unsubscribe":   POST ?t=token with the body "List-Unsubscribe=One-Click" (RFC 8058; the e-mails carry that header)
// No Origin check: mail providers post from their servers and send none. The token is the secret, and all it can do is switch e-mail off.
// The rule lives in src/lib/vip-email-logic.ts (tested without Next). No IP is read or stored.
export async function POST(request: Request) {
  const text = await request.text();
  if (text.length > 1024) return reply(413, { ok: false, error: 'too_large' });
  let token: unknown = new URL(request.url).searchParams.get('t');
  if (!token) {
    try {
      const body = JSON.parse(text);
      token = body && typeof body === 'object' ? (body as Record<string, unknown>).t : undefined;
    } catch {
      token = undefined;
    }
  }
  let db: Db | undefined;
  try {
    db = (getRequestContext().env as { DB?: Db }).DB;
  } catch {
    db = undefined;
  }
  const result = await handleUnsubscribe({ token, db, now: Date.now() });
  return reply(result.status, result.body);
}

export async function GET() {
  return reply(405, { ok: false, error: 'method_not_allowed' });
}
