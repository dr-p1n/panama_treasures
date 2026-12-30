'use client';
import React, { useState } from 'react';
import { LanguageProvider, useLanguage } from '@/context/LanguageContext';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import CookieBanner from '@/components/CookieBanner';
import { contentParts, SITE_URL } from '@/lib/schema';

export type LegalDoc = {
  path: string;
  title: { es: string; en: string };
  updated: { es: string; en: string };
  intro: { es: string; en: string };
  sections: Record<'es' | 'en', { title: string; content: string }[]>;
};

function Content({ doc }: { doc: LegalDoc }) {
  const { t } = useLanguage();
  const [docLang, setDocLang] = useState<'es' | 'en'>('es');
  const url = `${SITE_URL}${doc.path}`;
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    '@id': `${url}#webpage`,
    name: `${doc.title.en} — Panama Treasures`,
    url,
    inLanguage: ['es', 'en'],
    isPartOf: { '@id': `${SITE_URL}/#website` },
    publisher: { '@id': `${SITE_URL}/#organization` },
    hasPart: contentParts(`${url}#webpage`, doc.sections.en.map((s) => ({ name: s.title, text: s.content }))),
  };

  return (
    <div className="page-enter min-h-screen bg-navy">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }} />
      <Header />
      <div className="bg-navy pt-36 pb-16 px-6">
        <div className="max-w-3xl mx-auto">
          <p className="text-2xs text-gold-dark tracking-ultra uppercase mb-4">Legal</p>
          <h1 className="font-display text-5xl text-offwhite font-light mb-4">{t(doc.title.es, doc.title.en)}</h1>
          <p className="text-offwhite/60 text-xs tracking-wide">{t(doc.updated.es, doc.updated.en)}</p>
        </div>
      </div>
      <div className="bg-navy-mid border-b border-gold/10 sticky top-[60px] z-40">
        <div className="max-w-3xl mx-auto px-6 py-4 flex items-center gap-4">
          <span className="text-2xs text-offwhite/50 tracking-wide uppercase">
            {t('Idioma del documento:', 'Document language:')}
          </span>
          <div className="flex gap-1">
            {(['es', 'en'] as const).map((lang) => (
              <button
                key={lang}
                onClick={() => setDocLang(lang)}
                className={`text-xs px-4 py-1.5 border transition-colors ${
                  docLang === lang ? 'border-navy bg-navy text-gold' : 'border-gold/10 text-offwhite/50 hover:border-navy'
                }`}
              >
                {lang === 'es' ? 'Español' : 'English'}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="max-w-3xl mx-auto px-6 py-16">
        <p className="text-offwhite/60 text-sm leading-relaxed mb-12 pb-12 border-b border-gold/10">{doc.intro[docLang]}</p>
        <div className="space-y-10">
          {doc.sections[docLang].map((section) => (
            <div key={section.title} className="pb-10 border-b border-gold/10 last:border-b-0">
              <h2 className="font-display text-2xl text-offwhite mb-4">{section.title}</h2>
              <div className="text-offwhite/60 text-sm leading-relaxed whitespace-pre-line">{section.content}</div>
            </div>
          ))}
        </div>
      </div>
      <Footer />
      <CookieBanner />
    </div>
  );
}

export default function LegalPage({ doc }: { doc: LegalDoc }) {
  return (
    <LanguageProvider>
      <Content doc={doc} />
    </LanguageProvider>
  );
}
