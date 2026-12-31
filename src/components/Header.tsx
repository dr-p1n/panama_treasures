'use client';
import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useLanguage } from '@/context/LanguageContext';
import AppLogo from '@/components/ui/AppLogo';
import { CampaignBanner } from '@/components/CampaignPromo';
import { navBrands } from '@/lib/nav-brands';

type GroupId = 'buy' | 'sell' | 'about';

// Read once from the inventory (brands with 3+ pieces for sale).
const BRANDS = navBrands();

function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      width="10"
      height="10"
      viewBox="0 0 10 10"
      fill="none"
      aria-hidden="true"
      className={`nav-chevron ${open ? 'nav-chevron-open' : ''}`}
    >
      <path d="M2 3.5 5 6.5 8 3.5" stroke="currentColor" strokeWidth="1.2" />
    </svg>
  );
}

export default function Header() {
  const { t, lang } = useLanguage();
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  // Desktop: the dropdown that is open. Mobile: the accordion section that is open.
  const [open, setOpen] = useState<GroupId | null>(null);
  const [mobileOpen, setMobileOpen] = useState<GroupId | null>(null);
  const navRef = useRef<HTMLElement>(null);
  const triggers = useRef<Partial<Record<GroupId, HTMLButtonElement | null>>>({});

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 40);
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Esc closes the open dropdown and returns focus to its button; a click or
  // focus outside the nav closes it too.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        triggers.current[open]?.focus();
        setOpen(null);
      }
    };
    const onOutside = (e: Event) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) setOpen(null);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onOutside);
    document.addEventListener('focusin', onOutside);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onOutside);
      document.removeEventListener('focusin', onOutside);
    };
  }, [open]);

  const closeAll = () => {
    setOpen(null);
    setMenuOpen(false);
    setMobileOpen(null);
  };

  // One list of links per group, shared by the desktop dropdowns and the mobile accordion.
  const sellGold = t('/compro-oro-panama', '/precious-metals');
  const groups: { id: GroupId; label: string; panelId: string }[] = [
    { id: 'buy', label: t('Comprar', 'Buy'), panelId: 'nav-panel-buy' },
    { id: 'sell', label: t('Vender', 'Sell'), panelId: 'nav-panel-sell' },
    { id: 'about', label: t('Nosotros', 'About'), panelId: 'nav-panel-about' },
  ];

  const panel = (id: GroupId, cls: string) => {
    const link = 'nav-link nav-sub-link';
    if (id === 'buy') {
      return (
        <>
          <p className="nav-label">{t('Relojes por marca', 'Watches by brand')}</p>
          <ul className={`nav-brand-grid ${cls}`} style={{ gridTemplateRows: `repeat(${Math.ceil(BRANDS.length / 2)}, auto)` }}>
            {BRANDS.map((b) => (
              <li key={b.slug}>
                <Link href={`/watches/${b.slug}`} className={link} onClick={closeAll}>
                  {b.brand}
                </Link>
              </li>
            ))}
          </ul>
          <Link href="/collection" className={`${link} nav-view-all`} onClick={closeAll}>
            {t('Ver todos los relojes', 'View all watches')}
          </Link>
          <Link href="/jewelry" className={`${link} nav-view-all`} onClick={closeAll}>
            {t('Joyas y gemas', 'Jewelry and gems')}
          </Link>
          <Link href="/collectibles" className={`${link} nav-view-all`} onClick={closeAll}>
            {t('Coleccionables', 'Collectibles')}
          </Link>
        </>
      );
    }
    if (id === 'sell') {
      return (
        <ul>
          <li>
            <Link href={sellGold} className={link} onClick={closeAll}>
              {t('Vende tu oro', 'Sell your gold')}
            </Link>
          </li>
          {lang !== 'es' && (
            <li>
              {/* Fixed Spanish anchor, only while the menu is in English (the server HTML is English): it gives crawlers the
                  Spanish gold page. In Spanish "Vende tu oro" already points to it, so this one would be a duplicate. */}
              <Link href="/compro-oro-panama" hrefLang="es" lang="es" className={link} onClick={closeAll}>
                Vender oro en Panamá
              </Link>
            </li>
          )}
          <li>
            {/* Fixed Spanish anchor: the page behind it is Spanish only. */}
            <Link href="/consulta-digital" hrefLang="es" lang="es" className={link} onClick={closeAll}>
              Consulta digital
            </Link>
          </li>
        </ul>
      );
    }
    return (
      <ul>
        <li>
          <Link href="/about" className={link} onClick={closeAll}>
            {t('Quiénes somos', 'About us')}
          </Link>
        </li>
        <li>
          <Link href="/services" className={link} onClick={closeAll}>
            {t('Servicios', 'Services')}
          </Link>
        </li>
        <li>
          <Link href="/resources" className={link} onClick={closeAll}>
            {t('Recursos / Guías', 'Resources & Guides')}
          </Link>
        </li>
        <li>
          <Link href="/about" className={link} onClick={closeAll}>
            {t('Encuéntranos', 'Find us')}
          </Link>
        </li>
      </ul>
    );
  };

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

        {/* Desktop Nav. The panels are always in the HTML (hidden, not removed)
            so the links reach crawlers and no-JS readers. */}
        <nav
          ref={navRef}
          aria-label={t('Principal', 'Main')}
          className="hidden md:flex items-center gap-8 ml-auto"
        >
          {groups.map((g) => (
            <div key={g.id} className="relative">
              <button
                type="button"
                ref={(el) => {
                  triggers.current[g.id] = el;
                }}
                className="nav-link nav-trigger"
                aria-expanded={open === g.id}
                aria-controls={g.panelId}
                onClick={() => setOpen(open === g.id ? null : g.id)}
              >
                {g.label}
                <Chevron open={open === g.id} />
              </button>
              <div id={g.panelId} className="nav-panel" hidden={open !== g.id}>
                {panel(g.id, 'nav-brand-grid-desktop')}
              </div>
            </div>
          ))}
          {/* Customer account (3.0): Spanish in both languages, per the brief. DRAFT label, Julio approves it. */}
          <Link href="/cuenta" className="nav-link">
            Mi Bóveda
          </Link>
          <Link href="/sell-to-us" className="nav-cta">
            {t('Agenda una sesión', 'Schedule a Session')}
          </Link>
        </nav>

        {/* Right: Mobile hamburger */}
        <div className="flex items-center gap-4 md:hidden">
          {/* Mobile Hamburger */}
          <button
            className="md:hidden text-offwhite nav-hamburger"
            onClick={() => setMenuOpen(!menuOpen)}
            aria-label={t('Menú', 'Menu')}
            aria-expanded={menuOpen}
            aria-controls="mobile-menu"
          >
            <svg width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden="true">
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

      {/* Mobile Menu: one accordion per group, then the button. */}
      {menuOpen && (
        <div id="mobile-menu" className="md:hidden border-t border-white/10 px-6 py-4 flex flex-col">
          {groups.map((g) => (
            <div key={g.id} className="nav-accordion">
              <button
                type="button"
                className="nav-link nav-trigger nav-trigger-mobile"
                aria-expanded={mobileOpen === g.id}
                aria-controls={`${g.panelId}-m`}
                onClick={() => setMobileOpen(mobileOpen === g.id ? null : g.id)}
              >
                {g.label}
                <Chevron open={mobileOpen === g.id} />
              </button>
              <div id={`${g.panelId}-m`} className="nav-accordion-panel" hidden={mobileOpen !== g.id}>
                {panel(g.id, 'nav-brand-grid-mobile')}
              </div>
            </div>
          ))}
          <Link href="/cuenta" className="nav-link nav-trigger nav-trigger-mobile" onClick={closeAll}>
            Mi Bóveda
          </Link>
          <Link href="/sell-to-us" className="nav-cta nav-cta-mobile" onClick={closeAll}>
            {t('Agenda una sesión', 'Schedule a Session')}
          </Link>
        </div>
      )}
    </header>
    </>
  );
}
