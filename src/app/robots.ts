import { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  const base = process.env.NEXT_PUBLIC_SITE_URL || 'https://panamatreasures.com';

  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: ['/api/', '/_next/', '/admin/', '/portal/', '/cdn-cgi/'],
      },
    ],
    sitemap: `${base}/sitemap.xml`,
  };
}