'use client';
import React, { useState } from 'react';
import Link from 'next/link';
import { LanguageProvider, useLanguage } from '@/context/LanguageContext';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import WhatsAppFloat from '@/components/WhatsAppFloat';
import CookieBanner from '@/components/CookieBanner';
import { ARTICLES } from '@/data/articles';

const tabs = [
  { id: 'educational', labelEs: 'Contenido Educativo', labelEn: 'Educational Content' },
  { id: 'events', labelEs: 'Eventos de Networking', labelEn: 'Networking Events' },
  { id: 'market', labelEs: 'Actualizaciones del Mercado', labelEn: 'Market Updates' },
  { id: 'news', labelEs: 'Noticias', labelEn: 'News' },
];

const allArticles = ARTICLES;
const resourcesSchema = {
  '@context': 'https://schema.org',
  '@type': 'CollectionPage',
  name: 'Panama Treasures — Resources & Knowledge',
  description: 'Articles, guides, and market updates for collectors and investors of precious metals, jewelry, luxury watches, and antique coins.',
  url: 'https://panamatreasures.com/resources',
  inLanguage: ['es', 'en'],
  isPartOf: { '@id': 'https://panamatreasures.com/#website' },
  publisher: { '@id': 'https://panamatreasures.com/#organization' },
  // One list per tab, so the page's own structure — which section an article
  // sits under — survives into the data instead of collapsing into one pile.
  hasPart: tabs.map((tab) => ({
    '@type': 'ItemList',
    '@id': `https://panamatreasures.com/resources#${tab.id}`,
    name: tab.labelEn,
    numberOfItems: allArticles.filter((a) => a.tab === tab.id).length,
    itemListElement: allArticles
      .filter((a) => a.tab === tab.id)
      .map((article, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        item: {
          '@type': 'Article',
          headline: article.titleEn,
          description: article.excerptEn,
          datePublished: article.date,
          image: ['https://panamatreasures.com/og-default.jpg'],
          author: {
            '@type': 'Organization',
            '@id': 'https://panamatreasures.com/#organization',
            name: 'Panama Treasures',
          },
          publisher: { '@id': 'https://panamatreasures.com/#organization' },
          keywords: article.tag,
          ...(article.slug
            ? { url: `https://panamatreasures.com/resources/${article.slug}` }
            : {}),
        },
      })),
  })),
  mainEntity: allArticles.map((article) => ({
    '@type': 'Article',
    headline: article.titleEn,
    description: article.excerptEn,
    datePublished: article.date,
    image: ['https://panamatreasures.com/og-default.jpg'],
    inLanguage: ['es', 'en'],
    author: { '@type': 'Organization', '@id': 'https://panamatreasures.com/#organization', name: 'Panama Treasures' },
    publisher: { '@id': 'https://panamatreasures.com/#organization' },
    keywords: article.tag,
    ...(article.slug ? { url: `https://panamatreasures.com/resources/${article.slug}` } : {}),
  })),
};

function ResourcesContent() {
  const { t } = useLanguage();
  const [activeTab, setActiveTab] = useState('educational');
  const [email, setEmail] = useState('');
  const [subscribed, setSubscribed] = useState(false);

  const handleSubscribe = (e: React.FormEvent) => {
    e.preventDefault();
    console.log('Newsletter subscription:', email);
    setSubscribed(true);
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(resourcesSchema) }}
      />
    <div className="page-enter min-h-screen bg-navy">
      <Header />

      {/* Hero */}
      <section className="relative bg-navy pt-32 pb-20 px-6 overflow-hidden">
        <div className="grid-overlay-subtle" />
        <div className="relative max-w-7xl mx-auto">
          <div className="flex items-center gap-4 mb-6">

            <p className="text-2xs text-gold-dark tracking-ultra uppercase">
              {t('Aprende y descubre', 'Learn & discover')}
            </p>
          </div>
          <h1 className="font-display text-5xl md:text-7xl text-offwhite font-light leading-tight mb-6">
            {t('Recursos y', 'Resources &')}{' '}
            {t('Conocimiento', 'Knowledge')}
          </h1>
          <p className="text-offwhite/60 text-base md:text-lg max-w-2xl leading-relaxed">
            {t(
              'Artículos, guías y actualizaciones del mercado para coleccionistas e inversores de metales preciosos, joyería, relojes y monedas antiguas.',
              'Articles, guides, and market updates for collectors and investors of precious metals, jewelry, watches, and antique coins.'
            )}
          </p>
        </div>
      </section>

      {/* Tabs */}
      <section className="py-20 px-6">
        <div className="max-w-7xl mx-auto">
          {/* Tab pills */}
          <div className="flex flex-wrap gap-3 mb-12">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`px-5 py-2 text-2xs tracking-wide uppercase transition-all duration-300 ${
                  activeTab === tab.id
                    ? 'bg-navy text-offwhite'
                    : 'bg-navy-mid text-offwhite/50 border border-gold/10 hover:border-gold/30'
                }`}
              >
                {t(tab.labelEs, tab.labelEn)}
              </button>
            ))}
          </div>

          {/* Article cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            {allArticles.filter((a) => a.tab === activeTab).map((article, i) => {
              const cardClass = 'block bg-navy-mid border border-gold/10 p-8 hover:border-gold/30 transition-all duration-300 group';
              const inner = (
                <>
                  <div className="flex items-center gap-3 mb-4">
                    <span className="text-2xs text-gold-dark tracking-ultra uppercase font-semibold">
                      {article.tag}
                    </span>
                    <span className="text-2xs text-offwhite/50">{article.date}</span>
                  </div>
                  <h3 className="font-subhead text-2xl text-offwhite mb-3 group-hover:text-gold transition-colors duration-300">
                    {t(article.titleEs, article.titleEn)}
                  </h3>
                  <p className="text-offwhite/60 text-sm leading-relaxed">
                    {t(article.excerptEs, article.excerptEn)}
                  </p>
                  {article.slug && (
                    <span className="inline-flex items-center gap-2 text-2xs text-gold tracking-widest uppercase mt-5 border-b border-gold/20 pb-0.5 group-hover:border-gold transition-colors">
                      {t('Leer artículo', 'Read article')} →
                    </span>
                  )}
                </>
              );
              return article.slug ? (
                <Link key={i} href={`/resources/${article.slug}`} className={cardClass}>
                  {inner}
                </Link>
              ) : (
                <div key={i} className={cardClass}>
                  {inner}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Newsletter */}
      <section className="py-20 px-6 bg-navy">
        <div className="max-w-2xl mx-auto text-center">
          <div className="flex items-center justify-center gap-4 mb-6">

            <p className="text-2xs text-gold-dark tracking-ultra uppercase">
              {t('Boletín', 'Newsletter')}
            </p>

          </div>
          <h2 className="font-display text-4xl md:text-5xl text-offwhite font-light mb-4">
            {t('Mantente informado', 'Stay informed')}
          </h2>
          <p className="text-offwhite/60 text-sm leading-relaxed mb-10">
            {t(
              'Recibe actualizaciones del mercado, nuevas piezas y contenido exclusivo directamente en tu correo.',
              'Receive market updates, new pieces, and exclusive content directly to your inbox.'
            )}
          </p>

          {subscribed ? (
            <div className="bg-navy-mid border border-gold/20 p-10 text-center">
              <div className="text-gold mb-4">
                <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.2" className="mx-auto">
                  <circle cx="12" cy="12" r="10" />
                  <polyline points="9 12 11 14 15 10" />
                </svg>
              </div>
              <p className="font-display text-2xl text-offwhite mb-2">
                {t('¡Suscrito!', 'Subscribed!')}
              </p>
              <p className="text-offwhite/60 text-sm">
                {t('Te enviaremos contenido valioso pronto.', 'We\'ll send you valuable content soon.')}
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubscribe} className="max-w-md mx-auto">
              <div className="flex gap-3">
                <input
                  type="email"
                  placeholder={t('Tu correo electrónico', 'Your email address')}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="flex-1 bg-navy-mid border border-gold/20 text-offwhite px-4 py-3 text-sm placeholder:text-offwhite/30 focus:outline-none focus:border-gold/50 transition-colors"
                />
                <button type="submit" className="btn-primary px-6 py-3 whitespace-nowrap">
                  {t('Suscribirse', 'Subscribe')}
                </button>
              </div>
              <p className="text-offwhite/30 text-xs mt-3 leading-relaxed">
                {t('Al suscribirte, aceptas nuestra ', 'By subscribing, you accept our ')}
                <Link href="/privacy-policy" className="text-gold underline underline-offset-2 hover:text-gold">
                  {t('Política de Privacidad', 'Privacy Policy')}
                </Link>
                .
              </p>
            </form>
          )}
        </div>
      </section>

      <Footer />
      <WhatsAppFloat message={t('Hola, me gustaría saber más sobre sus recursos.', 'Hello, I would like to know more about your resources.')} />
      <CookieBanner />
    </div>
    </>
  );
}

export default function ResourcesPage() {
  return (
    <LanguageProvider>
      <ResourcesContent />
    </LanguageProvider>
  );
}
