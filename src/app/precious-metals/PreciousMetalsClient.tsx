'use client';
import React from 'react';
import Link from 'next/link';
import { LanguageProvider, useLanguage } from '@/context/LanguageContext';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import WhatsAppFloat from '@/components/WhatsAppFloat';
import CookieBanner from '@/components/CookieBanner';
import { WHAT_WE_BUY, BUY_STEPS } from '@/data/precious-metals';

const WHATSAPP = 'https://wa.me/50767313004';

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
          <p className="text-2xs text-gold tracking-ultra uppercase mb-6">
            {t('Compramos', 'We Buy')}
          </p>
          <h1 className="font-display text-5xl md:text-7xl text-offwhite font-light leading-tight mb-6">
            {t('Oro, plata y', 'Gold, silver &')}{' '}
            {t('piedras preciosas', 'precious gemstones')}
          </h1>
          <p className="text-offwhite/60 text-base md:text-lg max-w-2xl leading-relaxed">
            {t(
              'Pagamos al instante por tu oro, plata, metales preciosos, diamantes y piedras preciosas. Valoración gratuita por nuestros expertos en Ciudad de Panamá.',
              'We pay on the spot for your gold, silver, precious metals, diamonds and gemstones. Free expert valuation in Panama City.'
            )}
          </p>
          <p className="text-offwhite/40 text-xs mt-4 max-w-2xl leading-relaxed">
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
          </div>
        </div>
      </section>

      {/* What we buy */}
      <section className="py-20 px-6 bg-navy-mid">
        <div className="max-w-7xl mx-auto">
          <h2 className="font-display text-3xl md:text-4xl text-offwhite font-light mb-12">
            {t('Qué compramos', 'What we buy')}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-px bg-gold/10">
            {whatWeBuy.map((item, i) => (
              <div key={i} className="bg-navy p-8">
                <h3 className="font-display text-2xl text-offwhite mb-3">
                  {t(item.titleEs, item.titleEn)}
                </h3>
                <p className="text-offwhite/60 text-sm leading-relaxed">
                  {t(item.descEs, item.descEn)}
                </p>
              </div>
            ))}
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
              <div key={i}>
                <h3 className="font-display text-xl text-offwhite mb-2">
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

      {/* CTA */}
      <section className="py-20 px-6 bg-navy-mid">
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
