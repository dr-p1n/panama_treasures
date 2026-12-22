import type { Metadata } from 'next';
import { getDb } from '@/lib/account-server';
import { getPublicWishlist, listPreview, validSlug, type PublicWishlist } from '@/lib/wishlist-logic';
import ListaClient from './ListaClient';

// Rendered per request only so the link preview (WhatsApp) can name the list. The security headers of this route come from src/middleware.ts.
export const runtime = 'edge';

type Props = { searchParams: Promise<{ c?: string | string[] }> };

async function findList(slug: unknown): Promise<PublicWishlist | null> {
  const db = getDb();
  if (!db) return null;
  try { return await getPublicWishlist(db, slug); } catch { return null; } // the preview falls back to the generic text; the page itself still loads
}

// A wishlist is shared by link to a few people: never indexed, not in the sitemap, disallowed in robots.
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const slug = (await searchParams).c;
  const { title, description } = listPreview(await findList(slug));
  const url = validSlug(slug) ? `/lista?c=${slug}` : '/lista'; // without this the preview would follow the root canonical to the home page
  const images = [{ url: '/og-default.jpg', width: 1200, height: 630, alt: 'Panama Treasures' }];
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: url },
    openGraph: { type: 'website', siteName: 'Panama Treasures', locale: 'es_PA', url, title, description, images },
    twitter: { card: 'summary_large_image', title, description, images: ['/og-default.jpg'] },
    robots: { index: false, follow: false, nocache: true },
  };
}

export default function ListaPage() {
  return <ListaClient />;
}
