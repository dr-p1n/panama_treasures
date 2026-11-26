'use client';
import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useLanguage } from '@/context/LanguageContext';
import AppLogo from '@/components/ui/AppLogo';
import jewelryCount from '@/data/jewelry-count.json';
import { CampaignBanner } from '@/components/CampaignPromo';

export default function Header() {
  const { t } = useLanguage();
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 40);
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  return (
    <>
    <CampaignBanner />
    <header
      style={{ top: 'var(--promo-h, 0px)' }}
      className={`fixed top-0 left-0 right-0 z-50 transition-all duration-500 ${
        menuOpen
          ? 'bg-black/70 backdrop-blur-md border-b border-white/10 py-3'
          : scrolled
            ? 'glass border-b py-3' :'bg-transparent py-6'
      }`}
    >
      <div className="max-w-7xl mx-auto px-6 flex items-center justify-between">
        {/* Logo */}
        <Link href="/" className="flex items-center">
          {/* Full size at rest, smaller once the header condenses on scroll.
              The source is 1080x1080, so there is resolution to spare. */}
          <AppLogo size={scrolled ? 72 : 96} className="opacity-90" />
        </Link>

        {/* Desktop Nav */}
        <nav className="hidden md:flex items-center gap-10">
          <Link href="/collection" className="nav-link">
            {t('Colección de Relojes', 'Watch Collection')}
          </Link>
          {jewelryCount.listed > 0 && (
            <Link href="/jewelry" className="nav-link">
              {t('Joyas y Gemas', 'Jewelry & Gems')}
            </Link>
          )}
          <Link href="/sell-to-us" className="nav-link">
            {t('Agenda una sesión', 'Schedule a Session')}
          </Link>
          <Link href="/precious-metals" className="nav-link">
            {t('Metales Preciosos', 'Precious Metals')}
          </Link>
          <Link href="/services" className="nav-link">
            {t('Servicios', 'Services')}
          </Link>
          {/* Fixed Spanish anchor: the page behind it is Spanish only. */}
          <Link href="/consulta-digital" hrefLang="es" lang="es" className="nav-link">
            Consulta digital
          </Link>
          <Link href="/resources" className="nav-link">
            {t('Recursos', 'Resources')}
          </Link>
          <Link href="/about" className="nav-link">
            {t('Nosotros', 'About')}
          </Link>
        </nav>

        {/* Right: Mobile hamburger */}
        <div className="flex items-center gap-4">
          {/* Mobile Hamburger */}
          <button
            className="md:hidden text-offwhite p-1"
            onClick={() => setMenuOpen(!menuOpen)}
            aria-label="Toggle menu"
          >
            <svg width="22" height="22" viewBox="0 0 22 22" fill="none">
              {menuOpen ? (
                <>
                  <line x1="3" y1="3" x2="19" y2="19" stroke="currentColor" strokeWidth="1.5" />
                  <line x1="19" y1="3" x2="3" y2="19" stroke="currentColor" strokeWidth="1.5" />
                </>
              ) : (
                <>
                  <line x1="3" y1="7" x2="19" y2="7" stroke="currentColor" strokeWidth="1.5" />
                  <line x1="3" y1="13" x2="19" y2="13" stroke="currentColor" strokeWidth="1.5" />
                </>
              )}
            </svg>
          </button>
        </div>
      </div>

      {/* Mobile Menu */}
      {menuOpen && (
        <div className="md:hidden border-t border-white/10 px-6 py-8 flex flex-col gap-6">
          <Link
            href="/collection"
            className="nav-link text-base"
            onClick={() => setMenuOpen(false)}
          >
            {t('Colección de Relojes', 'Watch Collection')}
          </Link>
          {jewelryCount.listed > 0 && (
            <Link
              href="/jewelry"
              className="nav-link text-base"
              onClick={() => setMenuOpen(false)}
            >
              {t('Joyas y Gemas', 'Jewelry & Gems')}
            </Link>
          )}
          <Link
            href="/sell-to-us"
            className="nav-link text-base"
            onClick={() => setMenuOpen(false)}
          >
            {t('Agenda una sesión', 'Schedule a Session')}
          </Link>
          <Link
            href="/precious-metals"
            className="nav-link text-base"
            onClick={() => setMenuOpen(false)}
          >
            {t('Metales Preciosos', 'Precious Metals')}
          </Link>
          <Link
            href="/services"
            className="nav-link text-base"
            onClick={() => setMenuOpen(false)}
          >
            {t('Servicios', 'Services')}
          </Link>
          <Link
            href="/consulta-digital"
            hrefLang="es"
            lang="es"
            className="nav-link text-base"
            onClick={() => setMenuOpen(false)}
          >
            Consulta digital
          </Link>
          <Link
            href="/resources"
            className="nav-link text-base"
            onClick={() => setMenuOpen(false)}
          >
            {t('Recursos', 'Resources')}
          </Link>
          <Link
            href="/about"
            className="nav-link text-base"
            onClick={() => setMenuOpen(false)}
          >
            {t('Nosotros', 'About')}
          </Link>
        </div>
      )}
    </header>
    </>
  );
}
