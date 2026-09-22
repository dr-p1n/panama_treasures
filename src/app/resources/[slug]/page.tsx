import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getArticle, getArticlesWithPages } from '@/data/articles';
import ArticleClient from './ArticleClient';
import { webPage } from '@/lib/schema';

export const dynamicParams = false;

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://panamatreasures.com';

export function generateStaticParams() {
  return getArticlesWithPages().map((a) => ({ slug: a.slug! }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const article = getArticle(slug);
  if (!article) {
    return { title: { absolute: '404 — Panama Treasures' }, robots: { index: false } };
  }
  const title = `${article.titleEn} — Panama Treasures`;
  const canonical = `/resources/${slug}`;
  return {
    title: { absolute: title },
    description: article.excerptEn,
    alternates: { canonical },
    openGraph: {
      title,
      description: article.excerptEn,
      url: canonical,
      type: 'article',
      siteName: 'Panama Treasures',
    },
    twitter: { card: 'summary_large_image', title, description: article.excerptEn },
  };
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const article = getArticle(slug);
  if (!article || !article.bodyEn || !article.bodyEs) notFound();

  const articleSchema = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: article.titleEn,
    description: article.excerptEn,
    datePublished: article.date,
    dateModified: article.date,
    // Article rich results require an image. These pieces carry no art of their
    // own, so the site's own OG image stands in rather than inventing one.
    image: [`${SITE_URL}/og-default.jpg`],
    inLanguage: ['es', 'en'],
    author: { '@type': 'Organization', name: 'Panama Treasures', '@id': `${SITE_URL}/#organization` },
    publisher: { '@id': `${SITE_URL}/#organization` },
    '@id': `${SITE_URL}/resources/${slug}#article`,
    mainEntityOfPage: { '@id': `${SITE_URL}/resources/${slug}#webpage` },
    keywords: article.tag,
  };

  const breadcrumbId = `${SITE_URL}/resources/${slug}#breadcrumb`;

  const breadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    '@id': breadcrumbId,
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
      { '@type': 'ListItem', position: 2, name: 'Resources', item: `${SITE_URL}/resources` },
      { '@type': 'ListItem', position: 3, name: article.titleEn, item: `${SITE_URL}/resources/${slug}` },
    ],
  };

  const pageSchema = {
    '@context': 'https://schema.org',
    ...webPage({
      path: `/resources/${slug}`,
      name: article.titleEn,
      description: article.excerptEn,
      breadcrumbId,
    }),
    mainEntity: { '@id': `${SITE_URL}/resources/${slug}#article` },
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(articleSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(pageSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }} />
      <ArticleClient article={article} />
    </>
  );
}
