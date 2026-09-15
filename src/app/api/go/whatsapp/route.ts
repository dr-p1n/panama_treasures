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

  try {
    const db = (getRequestContext().env as { DB?: D1Binding }).DB;
    if (db) {
      await db
        .prepare(
          'INSERT INTO enquiries (item_id, item_slug, channel, created_at) VALUES (?, ?, ?, ?)'
        )
        .bind(item, slug, channel, Date.now())
        .run();
    }
  } catch {
    // Tracking must never block a customer from reaching WhatsApp.
  }

  const target = `https://wa.me/${WHATSAPP_PHONE}?text=${encodeURIComponent(message)}`;
  return Response.redirect(target, 302);
}
