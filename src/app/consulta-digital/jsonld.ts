import { webPage, graph, absolute } from '@/lib/schema';

// WebPage + BreadcrumbList for one page, in a single @graph. The business is not repeated: the page points at the existing
// #jewelrystore / #organization nodes (webPage() does it). No Review, AggregateRating, Offer or price anywhere on these pages.
export function consultaGraph({ path, name, description, trail }: { path: string; name: string; description: string; trail: { name: string; path: string }[] }) {
  const breadcrumbId = `${absolute(path)}#breadcrumb`;
  return graph(
    { ...webPage({ path, name, description, breadcrumbId }), inLanguage: 'es' },
    {
      '@type': 'BreadcrumbList',
      '@id': breadcrumbId,
      itemListElement: [{ name: 'Inicio', path: '/' }, ...trail].map((item, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name: item.name,
        item: absolute(item.path),
      })),
    },
  );
}
