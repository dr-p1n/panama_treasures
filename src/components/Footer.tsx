'use client';
import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import AppLogo from '@/components/ui/AppLogo';
import { useLanguage } from '@/context/LanguageContext';
import { trackedWhatsAppHref } from '@/lib/tracking';
import { watches } from '@/data/watches';
import { soldWatches } from '@/lib/sold';

// The archive page exists only once something is sold.
const HAS_SOLD = soldWatches(watches).length > 0;
import { googleReviews, GOOGLE_RATING, GOOGLE_REVIEW_COUNT, GOOGLE_REVIEWS_URL } from '@/data/google-reviews';

export default function Footer() {
  const { t } = useLanguage();
  const [year, setYear] = useState('2026');
  // The client's own screens (Mi Bóveda and Hunters) carry no Google reviews.
  const showReviews = !/^\/(cuenta|vip)(\/|$)/.test(usePathname() ?? '');

  useEffect(() => {
    setYear(new Date()?.getFullYear()?.toString());
  }, []);

  return (
    <footer className="bg-navy border-t border-gold/10 pt-16 pb-8 px-6">
      <div className="max-w-7xl mx-auto">
        {/* Main row: logo+tagline left, links right */}
        <div className={`flex flex-col md:flex-row justify-between items-start gap-10 ${showReviews ? 'mb-10' : 'mb-6'}`}>
          {/* Left: Logo + tagline */}
          <div className="flex flex-col gap-3">
            <div className="flex items-center">
              <AppLogo size={76} className="opacity-80" />
            </div>
            <p className="text-offwhite/60 text-xs tracking-widest uppercase font-light">
              {t('Metales preciosos · Joyería · Relojes · Monedas Antiguas', 'Precious Metals · Jewelry · Watches · Antique Coins')}
            </p>
            <address className="not-italic text-offwhite/60 text-xs leading-relaxed font-light mt-1">
              Al lado de Repostería Aida, Casa 97<br />
              Vía Belisario Porras, Frente a, C. Belén<br />
              Panamá, Provincia de Panamá
              <br />
              <a
                href={trackedWhatsAppHref({
                  channel: 'footer',
                  message: t('Hola, me gustaría información.', 'Hello, I would like some information.'),
                })}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-gold transition-colors"
              >
                WhatsApp +507 6731-3004
              </a>
            </address>
          </div>

          {/* Right: every link in one dropdown. The links stay in the HTML while it is closed, so crawlers still reach them. */}
          <details className="w-full md:w-80">
            <summary className="flex min-h-[44px] cursor-pointer items-center justify-between border border-gold/30 px-4 text-xs uppercase tracking-widest text-offwhite/80 hover:text-gold">
              {t('Menú', 'Menu')}
              <span aria-hidden="true">▾</span>
            </summary>
            <nav aria-label={t('Enlaces del sitio', 'Site links')} className="flex flex-col items-start border-x border-b border-gold/30 px-4 py-2">
              <Link href="/collection" className="nav-link py-2 text-xs">
                {t('Colección de Relojes', 'Watch Collection')}
              </Link>
              <Link href="/sell-to-us" className="nav-link py-2 text-xs">
                {t('Agenda una sesión', 'Schedule a Session')}
              </Link>
              <Link href="/catalog" className="nav-link py-2 text-xs">
                {t('Catálogo', 'Catalog')}
              </Link>
              {HAS_SOLD && (
                <Link href="/sold" className="nav-link py-2 text-xs">
                  {t('Vendidas', 'Sold')}
                </Link>
              )}
              <Link href="/services" className="nav-link py-2 text-xs">
                {t('Servicios', 'Services')}
              </Link>
              {/* A fixed Spanish anchor: a crawler reads the English HTML, and this is the link to the Spanish gold page. */}
              <Link href="/compro-oro-panama" hrefLang="es" lang="es" className="nav-link py-2 text-xs">
                Vender oro en Panamá
              </Link>
              <Link href="/consulta-digital" hrefLang="es" lang="es" className="nav-link py-2 text-xs">
                Consulta digital
              </Link>
              <Link href="/consulta-digital/quilate" hrefLang="es" lang="es" className="nav-link py-2 text-xs">
                Quilate
              </Link>
              <Link href="/consulta-digital/buril" hrefLang="es" lang="es" className="nav-link py-2 text-xs">
                Buril
              </Link>
              <Link href="/resources" className="nav-link py-2 text-xs">
                {t('Recursos', 'Resources')}
              </Link>
              <Link href="/about" className="nav-link py-2 text-xs">
                {t('Nosotros', 'About')}
              </Link>
              <Link href="/faq" className="nav-link py-2 text-xs">
                {t('Preguntas', 'FAQ')}
              </Link>
              <Link href="/privacy-policy" className="nav-link py-2 text-xs">
                {t('Privacidad', 'Privacy')}
              </Link>
              <Link href="/terms" className="nav-link py-2 text-xs">
                {t('Términos y Condiciones', 'Terms and Conditions')}
              </Link>
              <Link href="/delivery-policy" className="nav-link py-2 text-xs">
                {t('Entregas', 'Delivery')}
              </Link>
              <Link href="/return-policy" className="nav-link py-2 text-xs">
                {t('Devoluciones', 'Returns')}
              </Link>
              <Link href="/arco-rights" className="nav-link py-2 text-xs">
                {t('Derechos ARCO', 'ARCO Rights')}
              </Link>
              <Link href="/cumplimiento" className="nav-link py-2 text-xs">
                {t('Cumplimiento', 'Compliance')}
              </Link>
              <a href="https://instagram.com/panama.treasures" target="_blank" rel="noopener noreferrer" className="nav-link py-2 text-xs">
                Instagram
              </a>
              <a
                href={trackedWhatsAppHref({
                  channel: 'footer',
                  message: t(
                    'Hola, me interesa conocer más sobre sus artículos de lujo.',
                    'Hello, I am interested in learning more about your luxury items.'
                  ),
                })}
                target="_blank"
                rel="noopener noreferrer"
                className="nav-link py-2 text-xs"
              >
                WhatsApp
              </a>
            </nav>
          </details>
        </div>

        {/* Google reviews — visible text only. No Review/AggregateRating markup:
            Google disallows a business marking up reviews of itself. */}
        {showReviews && (
          <div className="border-t border-gold/10 py-10 mb-6">
          <div className="flex flex-col sm:flex-row items-center justify-center gap-x-6 gap-y-3 mb-8">
            <div className="flex items-center gap-3">
              <span className="text-gold text-2xl font-light leading-none">{GOOGLE_RATING}</span>
              <span className="flex gap-0.5 text-gold" aria-hidden="true">
                {[0, 1, 2, 3, 4].map((i) => (
                  <svg key={i} width="14" height="14" viewBox="0 0 24 24" fill="currentColor" className={i === 4 ? 'opacity-40' : undefined}>
                    <path d="M12 2l3.09 6.26L22 9.27l-5 4.87L18.18 21 12 17.77 5.82 21 7 14.14l-5-4.87 6.91-1.01L12 2z" />
                  </svg>
                ))}
              </span>
              <span className="text-offwhite/70 text-xs tracking-wide">
                {t(`${GOOGLE_REVIEW_COUNT} reseñas en Google`, `${GOOGLE_REVIEW_COUNT} Google reviews`)}
              </span>
            </div>
            <div className="flex items-center gap-6">
              <a href={GOOGLE_REVIEWS_URL} target="_blank" rel="noopener noreferrer" className="nav-link text-xs">
                {t('Leer reseñas', 'Read reviews')}
              </a>
              <a href={GOOGLE_REVIEWS_URL} target="_blank" rel="noopener noreferrer" className="nav-link text-xs">
                {t('Escribe una reseña', 'Write a review')}
              </a>
            </div>
          </div>

          <ul className="grid grid-cols-1 md:grid-cols-3 gap-4 list-none p-0 m-0">
            {googleReviews.map((r) => (
              <li key={r.name} className="flex flex-col justify-between gap-5 panel-glass p-6">
                <div>
                  <span className="flex gap-0.5 text-gold mb-4" role="img" aria-label={t(`${r.stars} de 5 estrellas`, `${r.stars} out of 5 stars`)}>
                    {Array.from({ length: r.stars }).map((_, i) => (
                      <svg key={i} width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                        <path d="M12 2l3.09 6.26L22 9.27l-5 4.87L18.18 21 12 17.77 5.82 21 7 14.14l-5-4.87 6.91-1.01L12 2z" />
                      </svg>
                    ))}
                  </span>
                  <p className="text-offwhite/75 text-sm leading-relaxed font-light" lang={t('es', 'en')}>
                    “{t(r.es, r.en)}”
                  </p>
                </div>
                <p className="text-offwhite/60 text-2xs tracking-wide-md uppercase">
                  {r.name}
                  <span className="text-offwhite/60"> · {t('Reseña de Google', 'Google review')}</span>
                  <span className="text-offwhite/60">
                    {r.originalLanguage === 'es'
                      ? t('', ' · translated from Spanish')
                      : r.originalLanguage === 'en'
                        ? t(' · traducida del inglés', '')
                        : t(' · traducida', ' · translated')}
                  </span>
                </p>
              </li>
            ))}
          </ul>
          </div>
        )}

        {/* Fine print: one quiet block, so it does not read as a heading. */}
        <div className="text-center text-offwhite/50 text-2xs tracking-normal font-light leading-relaxed">
          <p>
            © {year} Panama Treasures. {t('Todos los derechos reservados.', 'All rights reserved.')}
          </p>
          <p>{t('Protegido bajo Ley 81 de 2019', 'Protected under Ley 81 de 2019')}</p>
        </div>
      </div>
    </footer>
  );
}