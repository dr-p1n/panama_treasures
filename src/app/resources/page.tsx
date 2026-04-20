'use client';
import React, { useState } from 'react';
import Link from 'next/link';
import { LanguageProvider, useLanguage } from '@/context/LanguageContext';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import WhatsAppFloat from '@/components/WhatsAppFloat';
import CookieBanner from '@/components/CookieBanner';

const tabs = [
  { id: 'educational', labelEs: 'Contenido Educativo', labelEn: 'Educational Content' },
  { id: 'events', labelEs: 'Eventos de Networking', labelEn: 'Networking Events' },
  { id: 'market', labelEs: 'Actualizaciones del Mercado', labelEn: 'Market Updates' },
  { id: 'news', labelEs: 'Noticias', labelEn: 'News' },
];

interface Article {
  titleEs: string;
  titleEn: string;
  excerptEs: string;
  excerptEn: string;
  tag: string;
  date: string;
}

const articles: Record<string, Article[]> = {
  educational: [
    {
      titleEs: 'Guía para identificar un Rolex auténtico',
      titleEn: 'Guide to Identifying an Authentic Rolex',
      excerptEs: 'Aprenda los puntos clave de verificación para identificar un Rolex genuino.',
      excerptEn: 'Learn the key verification points to identify a genuine Rolex.',
      tag: 'Guides',
      date: '2026-03-15',
    },
    {
      titleEs: 'Entendiendo los movimientos de relojes',
      titleEn: 'Understanding Watch Movements',
      excerptEs: 'Manual, automático, cuarzo — descubra las diferencias y qué buscar en cada tipo.',
      excerptEn: 'Manual, automatic, quartz — discover the differences and what to look for in each type.',
      tag: 'Education',
      date: '2026-03-01',
    },
  ],
  events: [
    {
      titleEs: 'Encuentro de Coleccionistas — Abril 2026',
      titleEn: 'Collectors Meetup — April 2026',
      excerptEs: 'Únase a nosotros en nuestra tienda para una noche exclusiva de networking entre coleccionistas.',
      excerptEn: 'Join us at our store for an exclusive evening of networking among collectors.',
      tag: 'Event',
      date: '2026-04-12',
    },
  ],
  market: [
    {
      titleEs: 'Tendencias del mercado relojero Q1 2026',
      titleEn: 'Watch Market Trends Q1 2026',
      excerptEs: 'Análisis de los modelos con mayor apreciación y las referencias más buscadas del trimestre.',
      excerptEn: 'Analysis of the most appreciated models and most sought-after references of the quarter.',
      tag: 'Market',
      date: '2026-03-20',
    },
  ],
  news: [
    {
      titleEs: 'Panama Treasures expande envío internacional',
      titleEn: 'Panama Treasures Expands International Shipping',
      excerptEs: 'Ahora ofrecemos envío asegurado a más de 30 países con servicio de guante blanco.',
      excerptEn: 'We now offer insured shipping to over 30 countries with white-glove service.',
      tag: 'News',
      date: '2026-02-28',
    },
  ],
};

const allArticles = Object.values(articles).flat();
const resourcesSchema = {
  '@context': 'https://schema.org',
  '@type': 'CollectionPage',
  name: 'Panama Treasures — Resources & Knowledge',
  description: 'Articles, guides, and market updates for collectors and investors of precious metals, jewelry, luxury watches, and antique coins.',
  url: 'https://panamatreasures.com/resources',
  inLanguage: ['es', 'en'],
  isPartOf: { '@id': 'https://panamatreasures.com/#website' },
  publisher: { '@id': 'https://panamatreasures.com/#organization' },
  hasPart: allArticles.map((article) => ({
    '@type': 'Article',
    headline: article.titleEn,
    description: article.excerptEn,
    datePublished: article.date,
    inLanguage: ['es', 'en'],
    publisher: { '@id': 'https://panamatreasures.com/#organization' },
    keywords: article.tag,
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
            <div className="gold-line" />
            <p className="text-2xs text-gold tracking-ultra uppercase">
              {t('Aprende y descubre', 'Learn & discover')}
            </p>
          </div>
          <h1 className="font-display text-5xl md:text-7xl text-offwhite font-light leading-tight mb-6">
            {t('Recursos y', 'Resources &')}{' '}
            <span className="italic text-gold-gradient">{t('Conocimiento', 'Knowledge')}</span>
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
            {(articles[activeTab] || []).map((article, i) => (
              <div
                key={i}
                className="bg-navy-mid border border-gold/10 p-8 hover:border-gold/30 transition-all duration-300 group"
              >
                <div className="flex items-center gap-3 mb-4">
                  <span className="text-2xs text-gold tracking-ultra uppercase font-semibold">
                    {article.tag}
                  </span>
                  <span className="text-2xs text-offwhite/50">{article.date}</span>
                </div>
                <h3 className="font-display text-2xl text-offwhite mb-3 group-hover:text-gold transition-colors duration-300">
                  {t(article.titleEs, article.titleEn)}
                </h3>
                <p className="text-offwhite/60 text-sm leading-relaxed">
                  {t(article.excerptEs, article.excerptEn)}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Newsletter */}
      <section className="py-20 px-6 bg-navy">
        <div className="max-w-2xl mx-auto text-center">
          <div className="flex items-center justify-center gap-4 mb-6">
            <div className="gold-line" />
            <p className="text-2xs text-gold tracking-ultra uppercase">
              {t('Boletín', 'Newsletter')}
            </p>
            <div className="gold-line" style={{ background: 'linear-gradient(to left, var(--gold), transparent)' }} />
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
                <Link href="/privacy-policy" className="text-gold/60 underline underline-offset-2 hover:text-gold/80">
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
