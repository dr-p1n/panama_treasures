import type { Metadata } from 'next';

// Indexable on purpose (no robots override: the site default is index, follow). The demos on workers.dev stay noindex.
export function consultaMetadata({ title, description, path }: { title: string; description: string; path: string }): Metadata {
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: path },
    openGraph: { title, description, url: path, type: 'website', siteName: 'Panama Treasures', locale: 'es_PA' },
    twitter: { card: 'summary_large_image', title, description },
  };
}
