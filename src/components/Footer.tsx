'use client';
import React, { useState, useEffect } from 'react';
import Link from 'next/link';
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

  useEffect(() => {
    setYear(new Date()?.getFullYear()?.toString());
  }, []);

  return (
    <footer className="bg-navy border-t border-gold/10 py-16 px-6">
      <div className="max-w-7xl mx-auto">
        {/* Main row: logo+tagline left, links right */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-10 mb-10">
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

          {/* Right: links */}
          <nav className="flex flex-wrap items-center gap-8">
            <Link href="/collection" className="nav-link text-xs">
              {t('Colección de Relojes', 'Watch Collection')}
            </Link>
            <Link href="/sell-to-us" className="nav-link text-xs">
              {t('Agenda una sesión', 'Schedule a Session')}
            </Link>
            <Link href="/catalog" className="nav-link text-xs">
              {t('Catálogo', 'Catalog')}
            </Link>
            {HAS_SOLD && (
              <Link href="/sold" className="nav-link text-xs">
                {t('Vendidas', 'Sold')}
              </Link>
            )}
            <Link href="/services" className="nav-link text-xs">
              {t('Servicios', 'Services')}
            </Link>
            {/* A fixed Spanish anchor: a crawler reads the English HTML, and this is the link to the Spanish gold page. */}
            <Link href="/compro-oro-panama" hrefLang="es" lang="es" className="nav-link text-xs">
              Compro oro en Panamá
            </Link>
            <Link href="/consulta-digital" hrefLang="es" lang="es" className="nav-link text-xs">
              Consulta digital
            </Link>
            <Link href="/consulta-digital/quilate" hrefLang="es" lang="es" className="nav-link text-xs">
              Quilate
            </Link>
            <Link href="/consulta-digital/buril" hrefLang="es" lang="es" className="nav-link text-xs">
              Buril
            </Link>
            <Link href="/resources" className="nav-link text-xs">
              {t('Recursos', 'Resources')}
            </Link>
            <Link href="/about" className="nav-link text-xs">
              {t('Nosotros', 'About')}
            </Link>
            <Link href="/faq" className="nav-link text-xs">
              {t('Preguntas', 'FAQ')}
            </Link>
            <Link href="/privacy-policy" className="nav-link text-xs">
              {t('Privacidad', 'Privacy')}
            </Link>
            <Link href="/return-policy" className="nav-link text-xs">
              {t('Devoluciones', 'Returns')}
            </Link>
            <Link href="/arco-rights" className="nav-link text-xs">
              {t('Derechos ARCO', 'ARCO Rights')}
            </Link>
            {/* Social icons */}
            <a
              href="https://instagram.com/panama.treasures"
              target="_blank"
              rel="noopener noreferrer"
              className="text-offwhite/50 hover:text-gold transition-colors"
              aria-label="Instagram"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                <rect x="2" y="2" width="20" height="20" rx="5" />
                <circle cx="12" cy="12" r="4" />
                <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
              </svg>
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
              className="text-offwhite/50 hover:text-gold transition-colors"
              aria-label="WhatsApp"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347z" />
                <path d="M12 0C5.373 0 0 5.373 0 12c0 2.127.558 4.126 1.533 5.858L.057 23.985l6.304-1.65A11.94 11.94 0 0012 24c6.627 0 12-5.373 12-12S18.627 0 12 0zm0 21.818a9.818 9.818 0 01-5.032-1.385l-.36-.214-3.742.98 1-3.644-.235-.374A9.818 9.818 0 1112 21.818z" />
              </svg>
            </a>
          </nav>
        </div>

        {/* Google reviews — visible text only. No Review/AggregateRating markup:
            Google disallows a business marking up reviews of itself. */}
        <div className="border-t border-gold/10 py-10 mb-8">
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

        {/* Bottom row */}
        <div className="flex flex-col md:flex-row justify-between items-center gap-4">
          <p className="text-offwhite/60 text-2xs tracking-ultra uppercase">
            © {year} Panama Treasures. {t('Todos los derechos reservados.', 'All rights reserved.')}
          </p>
          <p className="text-offwhite/60 text-2xs tracking-wide uppercase">
            {t('Protegido bajo Ley 81 de 2019', 'Protected under Ley 81 de 2019')}
          </p>
          {/* For the shop's own staff. The admin is behind Cloudflare Access: a visitor who follows this link meets a sign-in wall, nothing else. */}
          <a
            href="https://admin.panamatreasures.com"
            rel="nofollow noopener noreferrer"
            className="inline-flex items-center gap-2 border border-gold/70 px-3 py-1.5 text-offwhite/60 hover:text-gold hover:bg-gold/10 hover:border-gold text-2xs font-bold tracking-ultra uppercase transition-colors"
            aria-label={t('STAFF: acceso del equipo', 'STAFF: team access')}
          >
            {/* Treasure chest */}
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M3 11V8a5 5 0 015-5h8a5 5 0 015 5v3" />
              <rect x="3" y="11" width="18" height="9" rx="1" />
              <path d="M3 14h18" />
              <rect x="10.5" y="12.5" width="3" height="3.5" rx="0.6" fill="currentColor" />
            </svg>
            STAFF
          </a>
        </div>
      </div>
    </footer>
  );
}