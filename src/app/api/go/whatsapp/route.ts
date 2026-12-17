import { getRequestContext } from '@cloudflare/next-on-pages';

export const runtime = 'edge';

const WHATSAPP_PHONE = '50767313004';

// Minimal shape of the D1 binding we rely on — avoids depending on
// @cloudflare/workers-types, which isn't installed (see npm ERESOLVE
// conflict between wrangler and @cloudflare/next-on-pages).
interface D1Binding {
  prepare(query: string): {
    bind(...values: unknown[]): { run(): Promise<unknown> };
  };
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const item = searchParams.get('item');
  const slug = searchParams.get('slug');
  const channel = searchParams.get('channel') ?? 'unknown';
  const message = searchParams.get('msg') ?? '';
  // Which campaign page the click came from; anything that is not a campaign id is ignored (the value is only ever stored, never trusted).
  const campaignParam = searchParams.get('campaign') ?? '';
  const campaign = channel === 'campaign' && /^cmp-\d{3,}$/.test(campaignParam) ? campaignParam : null;

  try {
    const db = (getRequestContext().env as { DB?: D1Binding }).DB;
    if (db) {
      const now = Date.now();
      try {
        await db
          .prepare(
            'INSERT INTO enquiries (item_id, item_slug, channel, created_at, campaign_id) VALUES (?, ?, ?, ?, ?)'
          )
          .bind(item, slug, channel, now, campaign)
          .run();
      } catch {
        // The campaign_id column comes with migration 0018: until it is applied (or if anything about it fails), still log the click without it.
        await db
          .prepare(
            'INSERT INTO enquiries (item_id, item_slug, channel, created_at) VALUES (?, ?, ?, ?)'
          )
          .bind(item, slug, channel, now)
          .run();
      }
    }
  } catch {
    // Tracking must never block a customer from reaching WhatsApp.
  }

  const target = `https://wa.me/${WHATSAPP_PHONE}?text=${encodeURIComponent(message)}`;
  return Response.redirect(target, 302);
}
