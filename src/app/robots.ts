import { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  const base = process.env.NEXT_PUBLIC_SITE_URL || 'https://panamatreasures.com';

  // The same disallow list for everyone. The AI crawlers are named explicitly
  // rather than left to the wildcard: naming them states that this site wants
  // to be read and cited, and — because a named group replaces the wildcard for
  // that agent — it also guarantees they inherit the same three exclusions
  // instead of a laxer default.
  const disallow = ['/api/', '/_next/', '/admin/', '/portal/', '/cdn-cgi/', '/vip'];
  const aiAgents = [
    'GPTBot',
    'OAI-SearchBot',
    'ChatGPT-User',
    'ClaudeBot',
    'Claude-User',
    'PerplexityBot',
    'Google-Extended',
    'Applebot-Extended',
    'CCBot',
    'meta-externalagent',
  ];

  return {
    rules: [
      { userAgent: '*', allow: '/', disallow },
      ...aiAgents.map((userAgent) => ({ userAgent, allow: '/', disallow })),
    ],
    sitemap: `${base}/sitemap.xml`,
  };
}