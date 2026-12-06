'use client';
import React from 'react';
import Link from 'next/link';
import { LanguageProvider, useLanguage } from '@/context/LanguageContext';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import CookieBanner from '@/components/CookieBanner';
import AppImage from '@/components/ui/AppImage';
import { Watch } from '@/data/watches';
import { soldMonth } from '@/lib/sold';

function SoldContent({ watches }: { watches: Watch[] }) {
  const { t, lang } = useLanguage();
  const l = lang === 'es' ? 'es' : 'en';
  const brands = Array.from(new Set(watches.map((w) => w.brand))).sort();

  return (
    <div className="page-enter min-h-screen bg-navy">
      <Header />
      <main className="max-w-7xl mx-auto px-6 pt-32 pb-24">
        <p className="text-2xs tracking-ultra uppercase text-gold-dark mb-3">{t('Archivo', 'Archive')}</p>
        <h1 className="font-display text-4xl lg:text-5xl text-offwhite">{t('Relojes vendidos', 'Sold pieces')}</h1>
        <p className="text-offwhite/70 mt-4 max-w-2xl leading-relaxed">
          {t(
            'Relojes que pasaron por Panama Treasures. No mostramos precios de piezas vendidas; si buscas una parecida, escríbenos y la buscamos.',
            'Watches that passed through Panama Treasures. We do not show prices for sold pieces; if you want one like it, write to us and we will look for it.'
          )}
        </p>
        <p className="text-offwhite/60 text-sm mt-2">
          <Link href="/collection" className="underline underline-offset-4 hover:text-gold transition-colors">
            {t('Ver las piezas disponibles', 'See what is available now')}
          </Link>
        </p>

        {brands.map((brand) => (
          <section key={brand} className="mt-14" aria-labelledby={`sold-${brand}`}>
            <h2 id={`sold-${brand}`} className="font-display text-2xl text-offwhite mb-6">{brand}</h2>
            <ul className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
              {watches.filter((w) => w.brand === brand).map((w) => {
                const when = soldMonth(w.soldAt, l);
                return (
                  <li key={w.id}>
                    <Link href={`/product/${w.slug}`} className="group block">
                      <div className="relative overflow-hidden aspect-square bg-navy-light mb-3">
                        <AppImage
                          src={w.images[0]}
                          alt={`${w.brand} ${w.model} ${w.reference}`}
                          fill
                          sizes="(max-width: 768px) 50vw, 25vw"
                          className="object-cover"
                        />
                        <span className="absolute top-3 left-3 text-2xs px-2 py-1 font-semibold tracking-wide uppercase bg-navy/80 text-offwhite border border-offwhite/30">
                          {t('Vendido', 'Sold')}
                        </span>
                      </div>
                      <p className="font-display text-offwhite leading-tight group-hover:text-gold transition-colors">{w.model}</p>
                      <p className="text-2xs text-offwhite/60 tracking-wide uppercase mt-1">Ref. {w.reference}</p>
                      {when && <p className="text-2xs text-offwhite/60 mt-1">{when}</p>}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </main>
      <Footer />
      <CookieBanner />
    </div>
  );
}

export default function SoldClient({ watches }: { watches: Watch[] }) {
  return (
    <LanguageProvider>
      <SoldContent watches={watches} />
    </LanguageProvider>
  );
}
