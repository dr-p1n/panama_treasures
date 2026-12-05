'use client';
import React from 'react';
import { useLanguage } from '@/context/LanguageContext';
import type { PageFaqItem } from '@/data/page-faqs';

// The visible half of a page's FAQPage JSON-LD: same list (src/data/page-faqs.ts), same words.
export default function PageFaq({ items }: { items: PageFaqItem[] }) {
  const { t } = useLanguage();
  return (
    <section id="faq" className="py-20 px-6 bg-navy-mid scroll-mt-28">
      <div className="max-w-3xl mx-auto">
        <h2 className="font-display text-3xl md:text-4xl text-offwhite font-light mb-10">
          {t('Preguntas frecuentes', 'Frequently asked questions')}
        </h2>
        <div className="divide-y divide-white/10 border-y border-white/10">
          {items.map((item) => (
            <div key={item.qEn} className="py-6">
              <h3 className="font-subhead text-xl text-offwhite mb-2">{t(item.qEs, item.qEn)}</h3>
              <p className="text-offwhite/60 text-sm leading-relaxed">{t(item.aEs, item.aEn)}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
