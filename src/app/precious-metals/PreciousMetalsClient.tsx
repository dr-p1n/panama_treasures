'use client';
import React from 'react';
import Link from 'next/link';
import { LanguageProvider, useLanguage } from '@/context/LanguageContext';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import WhatsAppFloat from '@/components/WhatsAppFloat';
import CookieBanner from '@/components/CookieBanner';
import { Silhouette, SILHOUETTES, type SilhouetteName } from '@/components/Silhouettes';
import { WHAT_WE_BUY, BUY_STEPS, DESIGNER_JEWELRY, type BuyStep } from '@/data/precious-metals';
import { GOLD_FAQ_NEW, GOLD_FAQ_SELL, SELL_GOLD } from '@/data/compro-oro';

const WHATSAPP = 'https://wa.me/50767313004';

// Keyed by slug, not by position, so reordering BUY_STEPS cannot silently
// pair a step with the wrong picture.
const STEP_SILHOUETTES: Record<BuyStep['slug'], SilhouetteName> = {
  'bring-in': 'ring',
  valuation: 'scale',
  offer: 'quote',
  payment: 'coins',
};

function PreciousMetalsContent() {
  const { t } = useLanguage();

  const whatWeBuy = WHAT_WE_BUY;

  const steps = BUY_STEPS;

  return (
    <div className="page-enter min-h-screen bg-navy">
      <Header />

      {/* Hero */}
      <section className="relative bg-navy pt-32 pb-20 px-6 overflow-hidden">
        <div className="grid-overlay-subtle" />
        <div className="relative max-w-4xl mx-auto">
          <p className="text-2xs text-gold-dark tracking-ultra uppercase mb-6">
            {t('Compramos', 'We Buy')}
          </p>
          <h1 className="font-display text-5xl md:text-7xl text-offwhite font-light leading-tight mb-6">
            {t(SELL_GOLD.h1.es, SELL_GOLD.h1.en)}
          </h1>
          <p className="text-offwhite/80 text-lg md:text-xl max-w-2xl leading-relaxed mb-4">
            {t(SELL_GOLD.subtitle.es, SELL_GOLD.subtitle.en)}
          </p>
          <p className="text-offwhite/60 text-base md:text-lg max-w-2xl leading-relaxed">
            {t(SELL_GOLD.lead.es, SELL_GOLD.lead.en)}
          </p>
          <p className="text-offwhite/60 text-xs mt-4 max-w-2xl leading-relaxed">
            {t(
              'Pagamos al mejor valor por tu oro, plata y piedras preciosas. Para relojes de lujo en venta, visita nuestra colección.',
              'We pay top value for your gold, silver and gemstones. For luxury watches for sale, browse our collection.'
            )}
          </p>
          <div className="flex flex-wrap gap-4 mt-10">
            <a href={WHATSAPP} target="_blank" rel="noopener noreferrer" className="btn-primary px-6 py-3">
              {t('Escríbenos por WhatsApp', 'Message us on WhatsApp')}
            </a>
            <Link
              href="/collection"
              className="px-6 py-3 text-xs tracking-widest uppercase border border-gold/30 text-offwhite/80 hover:border-gold/60 transition-colors"
            >
              {t('Ver relojes en venta', 'See watches for sale')}
            </Link>
            <Link
              href="/compro-oro-panama"
              hrefLang="es"
              lang="es"
              className="px-6 py-3 text-xs tracking-widest uppercase border border-gold/30 text-offwhite/80 hover:border-gold/60 transition-colors"
            >
              Vender oro en Panamá
            </Link>
          </div>
        </div>
      </section>

      {/* What we buy */}
      <section className="py-20 px-6 bg-navy-mid">
        <div className="max-w-7xl mx-auto">
          <h2 className="font-display text-3xl md:text-4xl text-offwhite font-light mb-12">
            {t('Qué compramos', 'What we buy')}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-px bg-white/10">
            {whatWeBuy.map((item, i) => (
              <div key={i} className="bg-navy p-8">
                <h3 className="font-subhead text-2xl text-offwhite mb-3">
                  {t(item.titleEs, item.titleEn)}
                </h3>
                <p className="text-offwhite/60 text-sm leading-relaxed">
                  {t(item.descEs, item.descEn)}
                </p>
              </div>
            ))}
          </div>

          {/* Designer jewelry — a premium above melt value. Stated on its own
              because it is a claim about the piece, not about the material. */}
          <div className="mt-px bg-white/10 p-px">
            <div className="bg-navy p-8 md:p-10 flex flex-col md:flex-row md:items-start gap-6">
              <div className="shrink-0">
                <Silhouette>{SILHOUETTES.necklace}</Silhouette>
              </div>
              <div>
                <h3 className="font-subhead text-2xl text-offwhite mb-3">
                  {t(DESIGNER_JEWELRY.titleEs, DESIGNER_JEWELRY.titleEn)}
                </h3>
                <p className="text-offwhite/60 text-sm leading-relaxed max-w-3xl">
                  {t(DESIGNER_JEWELRY.descEs, DESIGNER_JEWELRY.descEn)}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="py-20 px-6 bg-navy">
        <div className="max-w-7xl mx-auto">
          <h2 className="font-display text-3xl md:text-4xl text-offwhite font-light mb-12">
            {t('Cómo funciona', 'How it works')}
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
            {steps.map((step, i) => (
              // id matches the HowToStep url in page.tsx, which pointed at
              // anchors that did not exist on the page until now.
              <div key={step.slug} id={`step-${i + 1}`} className="scroll-mt-28">
                <Silhouette>{SILHOUETTES[STEP_SILHOUETTES[step.slug]]}</Silhouette>
                <h3 className="font-subhead text-xl text-offwhite mb-2">
                  {t(step.titleEs, step.titleEn)}
                </h3>
                <p className="text-offwhite/60 text-sm leading-relaxed">
                  {t(step.descEs, step.descEn)}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* What decides the price, what to bring, where and when */}
      <section id="price" className="py-20 px-6 bg-navy-mid scroll-mt-28">
        <div className="max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-12">
          <div>
            <h2 className="font-display text-3xl md:text-4xl text-offwhite font-light mb-6">
              {t(SELL_GOLD.price.title.es, SELL_GOLD.price.title.en)}
            </h2>
            <p className="text-offwhite/60 text-sm leading-relaxed">{t(SELL_GOLD.price.text.es, SELL_GOLD.price.text.en)}</p>
          </div>
          <div>
            <h2 className="font-display text-3xl md:text-4xl text-offwhite font-light mb-6">
              {t(SELL_GOLD.bring.title.es, SELL_GOLD.bring.title.en)}
            </h2>
            <p className="text-offwhite/60 text-sm leading-relaxed">{t(SELL_GOLD.bring.text.es, SELL_GOLD.bring.text.en)}</p>
          </div>
        </div>
      </section>

      <section id="where-and-when" className="py-20 px-6 bg-navy scroll-mt-28">
        <div className="max-w-4xl mx-auto">
          <h2 className="font-display text-3xl md:text-4xl text-offwhite font-light mb-6">
            {t(SELL_GOLD.where.title.es, SELL_GOLD.where.title.en)}
          </h2>
          <p className="text-offwhite/60 text-sm leading-relaxed max-w-2xl mb-4">
            {t(SELL_GOLD.where.text.es, SELL_GOLD.where.text.en)}
          </p>
          <p className="text-offwhite/80 text-sm leading-relaxed">
            {t(SELL_GOLD.where.hoursWeek.es, SELL_GOLD.where.hoursWeek.en)}<br />
            {t(SELL_GOLD.where.hoursSat.es, SELL_GOLD.where.hoursSat.en)}<br />
            {t(SELL_GOLD.where.hoursSun.es, SELL_GOLD.where.hoursSun.en)}
          </p>
          <div className="flex flex-wrap gap-4 mt-8">
            <a href={WHATSAPP} target="_blank" rel="noopener noreferrer" className="btn-primary px-6 py-3">
              {t('Escríbenos por WhatsApp', 'Message us on WhatsApp')}
            </a>
            <Link
              href="/about"
              className="px-6 py-3 text-xs tracking-widest uppercase border border-gold/30 text-offwhite/80 hover:border-gold/60 transition-colors"
            >
              {t('Cómo llegar', 'Get directions')}
            </Link>
          </div>
        </div>
      </section>

      {/* FAQ — same words as the FAQPage JSON-LD in page.tsx */}
      <section id="faq" className="py-20 px-6 bg-navy-mid scroll-mt-28">
        <div className="max-w-3xl mx-auto">
          <h2 className="font-display text-3xl md:text-4xl text-offwhite font-light mb-10">
            {t('Preguntas frecuentes', 'Frequently asked questions')}
          </h2>
          <div className="divide-y divide-white/10 border-y border-white/10">
            {[...GOLD_FAQ_NEW, ...GOLD_FAQ_SELL].map((item) => (
              <div key={item.qEn} className="py-6">
                <h3 className="font-subhead text-xl text-offwhite mb-2">{t(item.qEs, item.qEn)}</h3>
                <p className="text-offwhite/60 text-sm leading-relaxed">{t(item.aEs, item.aEn)}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-20 px-6 bg-navy">
        <div className="max-w-3xl mx-auto text-center">
          <h2 className="font-display text-4xl md:text-5xl text-offwhite font-light mb-4">
            {t('Convierte tu oro en efectivo', 'Turn your gold into cash')}
          </h2>
          <p className="text-offwhite/60 text-sm leading-relaxed mb-10">
            {t(
              'Valoración gratuita y sin compromiso. Visítanos en Al lado de Repostería Aida, Casa 97, Vía Belisario Porras, Ciudad de Panamá.',
              'Free, no-obligation valuation. Visit us next to Repostería Aida, House 97, Vía Belisario Porras, Panama City.'
            )}
          </p>
          <a href={WHATSAPP} target="_blank" rel="noopener noreferrer" className="btn-primary px-8 py-3 inline-block">
            {t('Escríbenos por WhatsApp', 'Message us on WhatsApp')}
          </a>
        </div>
      </section>

      <Footer />
      <WhatsAppFloat
        message={t(
          'Hola, quisiera vender oro, plata o piedras preciosas.',
          'Hello, I would like to sell gold, silver or gemstones.'
        )}
      />
      <CookieBanner />
    </div>
  );
}

export default function PreciousMetalsPage() {
  return (
    <LanguageProvider>
      <PreciousMetalsContent />
    </LanguageProvider>
  );
}
