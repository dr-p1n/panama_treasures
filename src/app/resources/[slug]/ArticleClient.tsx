'use client';
import React from 'react';
import Link from 'next/link';
import { LanguageProvider, useLanguage } from '@/context/LanguageContext';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import WhatsAppFloat from '@/components/WhatsAppFloat';
import CookieBanner from '@/components/CookieBanner';
import type { Article } from '@/data/articles';

function ArticleContent({ article }: { article: Article }) {
  const { t, lang } = useLanguage();
  const body = (lang === 'es' ? article.bodyEs : article.bodyEn) ?? [];

  return (
    <div className="page-enter min-h-screen bg-navy">
      <Header />

      <article className="relative bg-navy pt-32 pb-20 px-6 overflow-hidden">
        <div className="grid-overlay-subtle" />
        <div className="relative max-w-3xl mx-auto">
          <Link
            href="/resources"
            className="text-2xs text-gold-dark tracking-ultra uppercase hover:text-gold transition-colors"
          >
            ← {t('Recursos', 'Resources')}
          </Link>

          <div className="flex items-center gap-3 mt-6 mb-5">
            <span className="text-2xs text-gold-dark tracking-ultra uppercase font-semibold">{article.tag}</span>
            <span className="text-2xs text-offwhite/50">{article.date}</span>
          </div>

          <h1 className="font-display text-4xl md:text-5xl text-offwhite font-light leading-tight mb-6">
            {t(article.titleEs, article.titleEn)}
          </h1>

          <p className="text-offwhite/70 text-lg leading-relaxed mb-12 border-l-2 border-gold/30 pl-5">
            {t(article.excerptEs, article.excerptEn)}
          </p>

          <div className="space-y-6">
            {body.map((paragraph, i) => (
              <p key={i} className="text-offwhite/70 text-base leading-relaxed">
                {paragraph}
              </p>
            ))}
          </div>

          {/* CTA */}
          <div className="mt-14 pt-10 border-t border-gold/10">
            <p className="text-offwhite/60 text-sm leading-relaxed mb-6">
              {t(
                '¿Tienes una pieza o una pregunta? Visítanos en Ciudad de Panamá o escríbenos.',
                'Have a piece or a question? Visit us in Panama City or get in touch.'
              )}
            </p>
            <div className="flex flex-wrap gap-4">
              <Link href="/collection" className="btn-primary px-6 py-3">
                {t('Ver colección', 'View collection')}
              </Link>
              <Link
                href="/sell-to-us"
                className="px-6 py-3 text-xs tracking-widest uppercase border border-gold/30 text-offwhite/80 hover:border-gold/60 transition-colors"
              >
                {t('Vende tu pieza', 'Sell your piece')}
              </Link>
            </div>
          </div>
        </div>
      </article>

      <Footer />
      <WhatsAppFloat
        message={t('Hola, tengo una pregunta sobre un artículo.', 'Hello, I have a question about an article.')}
      />
      <CookieBanner />
    </div>
  );
}

export default function ArticlePage({ article }: { article: Article }) {
  return (
    <LanguageProvider>
      <ArticleContent article={article} />
    </LanguageProvider>
  );
}
