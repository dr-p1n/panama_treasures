'use client';

import React from 'react';
import Link from 'next/link';
import { LanguageProvider, useLanguage } from '@/context/LanguageContext';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import CookieBanner from '@/components/CookieBanner';
import WhatsAppFloat from '@/components/WhatsAppFloat';
import { FAQS } from '@/data/faqs';
import { trackedWhatsAppHref } from '@/lib/tracking';

// Every answer is rendered, not collapsed behind a click: Google requires an
// FAQPage's answers to be visible on the page, and a question worth answering
// is worth answering in the open.
function FaqContent() {
  const { t } = useLanguage();

  const waHref = trackedWhatsAppHref({
    channel: 'footer',
    message: t(
      'Hola, tengo una pregunta que no está en la página de preguntas frecuentes.',
      'Hello, I have a question that is not on the FAQ page.'
    ),
  });

  return (
    <div className="page-enter min-h-screen bg-navy">
      <Header />

      <section className="relative bg-navy pt-36 pb-16 px-6 overflow-hidden">
        <div className="grid-overlay-subtle" />
        <div className="relative max-w-3xl mx-auto">
          <p className="text-2xs text-gold-dark tracking-ultra uppercase mb-6">
            {t('Preguntas frecuentes', 'Frequently asked questions')}
          </p>
          <h1 className="font-display text-4xl md:text-6xl text-offwhite font-light leading-tight mb-6">
            {t('Lo que más nos preguntan', 'What we get asked most')}
          </h1>
          <p className="text-offwhite/60 text-base leading-relaxed">
            {t(
              'Horario, ubicación, autenticidad, devoluciones y envíos. Si su pregunta no está aquí, escríbanos y le respondemos.',
              'Hours, location, authenticity, returns and shipping. If your question is not here, write to us and we will answer.'
            )}
          </p>
        </div>
      </section>

      <section className="px-6 pb-20">
        <div className="max-w-3xl mx-auto grid gap-px bg-white/10 border border-white/10">
          {FAQS.map((faq) => (
            <article key={faq.questionEn} className="bg-navy p-7 md:p-9">
              <h2 className="faq-question font-display text-xl md:text-2xl text-offwhite mb-3 leading-snug">
                {t(faq.questionEs, faq.questionEn)}
              </h2>
              <p className="text-offwhite/65 text-sm md:text-base leading-relaxed">
                {t(faq.answerEs, faq.answerEn)}
              </p>
            </article>
          ))}
        </div>

        <div className="max-w-3xl mx-auto mt-10 flex flex-wrap items-center gap-4">
          <a
            href={waHref}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-primary inline-block">
            {t('Hacer otra pregunta', 'Ask another question')}
          </a>
          <Link href="/return-policy" className="btn-outline inline-block">
            {t('Política de devoluciones', 'Return policy')}
          </Link>
        </div>
      </section>

      <Footer />
      <WhatsAppFloat />
      <CookieBanner />
    </div>
  );
}

export default function FaqClient() {
  return (
    <LanguageProvider>
      <FaqContent />
    </LanguageProvider>
  );
}
