'use client';
import React from 'react';
import Link from 'next/link';
import { LanguageProvider } from '@/context/LanguageContext';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import WhatsAppFloat from '@/components/WhatsAppFloat';
import CookieBanner from '@/components/CookieBanner';
import { Silhouette, SILHOUETTES, type SilhouetteName } from '@/components/Silhouettes';
import { WHAT_WE_BUY, BUY_STEPS, DESIGNER_JEWELRY, type BuyStep } from '@/data/precious-metals';
import { COMPRO_ORO_FAQ, SELL_GOLD } from '@/data/compro-oro';
import { trackedWhatsAppHref } from '@/lib/tracking';

const MESSAGE = 'Hola, quisiera vender oro, plata o piedras preciosas.';
const WHATSAPP = trackedWhatsAppHref({ channel: 'sell-to-us', message: MESSAGE });

const STEP_SILHOUETTES: Record<BuyStep['slug'], SilhouetteName> = {
  'bring-in': 'ring',
  valuation: 'scale',
  offer: 'quote',
  payment: 'coins',
};

// The same page as /precious-metals, in Spanish only and in the server HTML. The English page serves English to a
// search engine and shows Spanish only after the visitor flips the toggle, so it cannot rank for Spanish searches.
// `forceLang="es"` makes the header, footer and every label render Spanish on the first byte; `lang="es"` tells
// the browser and the crawler the same.
function CompraOroContent() {
  return (
    <div lang="es" className="page-enter min-h-screen bg-navy">
      <Header />

      <section className="relative bg-navy pt-32 pb-20 px-6 overflow-hidden">
        <div className="grid-overlay-subtle" />
        <div className="relative max-w-4xl mx-auto">
          <p className="text-2xs text-gold-dark tracking-ultra uppercase mb-6">Compra de oro · Ciudad de Panamá</p>
          <h1 className="font-display text-5xl md:text-7xl text-offwhite font-light leading-tight mb-6">
            {SELL_GOLD.h1.es}
          </h1>
          <p className="text-offwhite/80 text-lg md:text-xl max-w-2xl leading-relaxed mb-4">
            {SELL_GOLD.subtitle.es}
          </p>
          <p className="text-offwhite/60 text-base md:text-lg max-w-2xl leading-relaxed">
            {SELL_GOLD.lead.es}
          </p>
          <p className="text-offwhite/60 text-sm mt-4 max-w-2xl leading-relaxed">
            ¿Buscas un reloj de lujo? Mira nuestra <Link href="/collection" className="underline underline-offset-4 hover:text-offwhite">colección de relojes</Link>{' '}
            o consulta cómo <Link href="/sell-to-us" className="underline underline-offset-4 hover:text-offwhite">vender un reloj</Link>.
          </p>
          <div className="flex flex-wrap gap-4 mt-10">
            <a href={WHATSAPP} target="_blank" rel="noopener noreferrer" className="btn-primary px-6 py-3">
              Vender mi oro por WhatsApp
            </a>
            <Link
              href="/precious-metals"
              hrefLang="en"
              className="px-6 py-3 text-xs tracking-widest uppercase border border-gold/30 text-offwhite/80 hover:border-gold/60 transition-colors"
            >
              <span lang="en">English version</span>
            </Link>
          </div>
        </div>
      </section>

      <section className="py-12 px-6 bg-navy">
        <div className="max-w-4xl mx-auto border border-white/10 p-8 md:p-10 flex flex-col md:flex-row md:items-center gap-6">
          <div className="flex-1">
            <h2 className="font-subhead text-2xl text-offwhite mb-2">Antes de visitarnos, lee tu pieza</h2>
            <p className="text-offwhite/60 text-sm leading-relaxed">
              Con el sello y el material sabes qué tienes. Daniel lo confirma en el local. Los precios solo se dan en el local.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link href="/consulta-digital/quilate" className="btn-primary px-6 py-3">Leer con Quilate</Link>
            <Link
              href="/consulta-digital/buril"
              className="px-6 py-3 text-xs tracking-widest uppercase border border-gold/40 text-gold hover:border-gold transition-colors"
            >
              Ver Buril
            </Link>
          </div>
        </div>
      </section>

      <section className="py-20 px-6 bg-navy-mid">
        <div className="max-w-7xl mx-auto">
          <h2 className="font-display text-3xl md:text-4xl text-offwhite font-light mb-12">Qué oro, plata y joyas compramos en Panamá</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-px bg-white/10">
            {WHAT_WE_BUY.map((item) => (
              <div key={item.titleEn} className="bg-navy p-8">
                <h3 className="font-subhead text-2xl text-offwhite mb-3">{item.titleEs}</h3>
                <p className="text-offwhite/60 text-sm leading-relaxed">{item.descEs}</p>
              </div>
            ))}
          </div>

          <div className="mt-px bg-white/10 p-px">
            <div className="bg-navy p-8 md:p-10 flex flex-col md:flex-row md:items-start gap-6">
              <div className="shrink-0">
                <Silhouette>{SILHOUETTES.necklace}</Silhouette>
              </div>
              <div>
                <h3 className="font-subhead text-2xl text-offwhite mb-3">{DESIGNER_JEWELRY.titleEs}</h3>
                <p className="text-offwhite/60 text-sm leading-relaxed max-w-3xl">{DESIGNER_JEWELRY.descEs}</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="py-20 px-6 bg-navy">
        <div className="max-w-7xl mx-auto">
          <h2 className="font-display text-3xl md:text-4xl text-offwhite font-light mb-12">Cómo vender tu oro en Panamá, en 4 pasos</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
            {BUY_STEPS.map((step, i) => (
              <div key={step.slug} id={`paso-${i + 1}`} className="scroll-mt-28">
                <Silhouette>{SILHOUETTES[STEP_SILHOUETTES[step.slug]]}</Silhouette>
                <h3 className="font-subhead text-xl text-offwhite mb-2">{step.titleEs}</h3>
                <p className="text-offwhite/60 text-sm leading-relaxed">{step.descEs}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="precio" className="py-20 px-6 bg-navy-mid scroll-mt-28">
        <div className="max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-12">
          <div>
            <h2 className="font-display text-3xl md:text-4xl text-offwhite font-light mb-6">{SELL_GOLD.price.title.es}</h2>
            <p className="text-offwhite/60 text-sm leading-relaxed">{SELL_GOLD.price.text.es}</p>
          </div>
          <div>
            <h2 className="font-display text-3xl md:text-4xl text-offwhite font-light mb-6">{SELL_GOLD.bring.title.es}</h2>
            <p className="text-offwhite/60 text-sm leading-relaxed">{SELL_GOLD.bring.text.es}</p>
          </div>
        </div>
      </section>

      <section id="donde-y-cuando" className="py-20 px-6 bg-navy scroll-mt-28">
        <div className="max-w-4xl mx-auto">
          <h2 className="font-display text-3xl md:text-4xl text-offwhite font-light mb-6">{SELL_GOLD.where.title.es}</h2>
          <p className="text-offwhite/60 text-sm leading-relaxed max-w-2xl mb-4">{SELL_GOLD.where.text.es}</p>
          <p className="text-offwhite/80 text-sm leading-relaxed">
            {SELL_GOLD.where.hoursWeek.es}<br />
            {SELL_GOLD.where.hoursSat.es}<br />
            {SELL_GOLD.where.hoursSun.es}
          </p>
          <div className="flex flex-wrap gap-4 mt-8">
            <a href={WHATSAPP} target="_blank" rel="noopener noreferrer" className="btn-primary px-6 py-3">
              Escríbenos por WhatsApp
            </a>
            <Link
              href="/about"
              className="px-6 py-3 text-xs tracking-widest uppercase border border-gold/30 text-offwhite/80 hover:border-gold/60 transition-colors"
            >
              Cómo llegar
            </Link>
          </div>
        </div>
      </section>

      <section className="py-20 px-6 bg-navy-mid">
        <div className="max-w-3xl mx-auto">
          <h2 className="font-display text-3xl md:text-4xl text-offwhite font-light mb-10">Preguntas frecuentes sobre vender oro</h2>
          <div className="divide-y divide-white/10 border-y border-white/10">
            {COMPRO_ORO_FAQ.map((item) => (
              <div key={item.q} className="py-6">
                <h3 className="font-subhead text-xl text-offwhite mb-2">{item.q}</h3>
                <p className="text-offwhite/60 text-sm leading-relaxed">{item.a}</p>
              </div>
            ))}
          </div>
          <p className="text-offwhite/60 text-sm mt-8">
            Más respuestas en <Link href="/faq" className="underline underline-offset-4 hover:text-offwhite">preguntas frecuentes</Link> y en{' '}
            <Link href="/about" className="underline underline-offset-4 hover:text-offwhite">Nosotros</Link>.
          </p>
        </div>
      </section>

      <section className="py-20 px-6 bg-navy">
        <div className="max-w-3xl mx-auto text-center">
          <h2 className="font-display text-4xl md:text-5xl text-offwhite font-light mb-4">Convierte tu oro en efectivo</h2>
          <p className="text-offwhite/60 text-sm leading-relaxed mb-10">
            Valoración gratuita y sin compromiso. Visítanos al lado de Repostería Aida, Casa 97, Vía Belisario Porras, San Francisco, Ciudad de
            Panamá.
          </p>
          <a href={WHATSAPP} target="_blank" rel="noopener noreferrer" className="btn-primary px-8 py-3 inline-block">
            Escríbenos por WhatsApp
          </a>
        </div>
      </section>

      <Footer />
      <WhatsAppFloat message={MESSAGE} />
      <CookieBanner />
    </div>
  );
}

export default function CompraOroPage() {
  return (
    <LanguageProvider forceLang="es">
      <CompraOroContent />
    </LanguageProvider>
  );
}
