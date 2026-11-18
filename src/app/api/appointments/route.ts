import { getRequestContext } from '@cloudflare/next-on-pages';
import { bodyTooLarge, handleAppointment, handleSlots, type Db } from '@/lib/appointment-logic';
import { findInvite } from '@/lib/vip-logic';

export const runtime = 'edge';

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

function binding(): Db | undefined {
  try {
    return (getRequestContext().env as { DB?: Db }).DB;
  } catch {
    return undefined;
  }
}

// GET: the free slots, read live from D1. POST: one appointment REQUEST (the shop confirms by WhatsApp and has the last word).
// Every rule lives in src/lib/appointment-logic.ts (tested without Next); this wrapper only reads the request and the DB binding.
// Nothing about the visitor is logged and the IP is never read.
export async function GET() {
  const result = await handleSlots({ db: binding(), now: Date.now() });
  return reply(result.status, result.body);
}

export async function POST(request: Request) {
  // A browser always sends Origin on a cross-site POST; a form on another site must not be able to fill the board.
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) return reply(403, { ok: false, error: 'forbidden' });

  const text = await request.text();
  if (bodyTooLarge(text)) return reply(413, { ok: false, error: 'too_large' });
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return reply(400, { ok: false, error: 'invalid' });
  }
  const db = binding();
  const now = Date.now();
  // A request that came through the VIP page carries its invite code; a wrong one is just an ordinary request.
  let inviteId: number | null = null;
  const vip = body && typeof body === 'object' ? (body as Record<string, unknown>).vip : undefined;
  if (db && vip) {
    try {
      inviteId = (await findInvite(db, vip, now))?.id ?? null;
    } catch {
      inviteId = null;
    }
  }
  const result = await handleAppointment({ body, db, now, inviteId });
  return reply(result.status, result.body);
}
