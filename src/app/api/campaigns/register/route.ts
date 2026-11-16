import { getRequestContext } from '@cloudflare/next-on-pages';
import { getCampaignBySlug } from '@/data/campaigns';
import { bodyTooLarge, handleRegistration, type Db } from '@/lib/campaign-logic';

export const runtime = 'edge';

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

// A campaign page's registration form posts here. Every rule lives in src/lib/campaign-logic.ts (tested without Next);
// this wrapper only reads the request and the D1 binding. Nothing about the visitor is logged, and the IP is never read.
export async function POST(request: Request) {
  // A browser always sends Origin on a cross-site POST; a form on another site must not be able to fill this list.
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

  const slug = body && typeof body === 'object' ? (body as Record<string, unknown>).slug : undefined;
  const campaign = typeof slug === 'string' ? getCampaignBySlug(slug) : undefined;

  let db: Db | undefined;
  try {
    db = (getRequestContext().env as { DB?: Db }).DB;
  } catch {
    db = undefined;
  }

  const result = await handleRegistration({
    campaign: campaign && { id: campaign.id, slug: campaign.slug, startsAt: campaign.startsAt, endsAt: campaign.endsAt, form: campaign.form },
    body,
    db,
    now: Date.now(),
  });
  return reply(result.status, result.body);
}
