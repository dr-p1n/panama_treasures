'use client';
import React from 'react';
import Link from 'next/link';
import { LanguageProvider, useLanguage } from '@/context/LanguageContext';
import { CompareProvider } from '@/context/CompareContext';
import CompareTray from '@/components/CompareTray';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import PageFaq from '@/components/PageFaq';
import { brandFaq } from '@/data/page-faqs';
import WhatsAppFloat from '@/components/WhatsAppFloat';
import CookieBanner from '@/components/CookieBanner';
import WatchCard from '@/components/WatchCard';
import type { Watch } from '@/data/watches';

interface BrandClientProps {
  brand: string;
  brandSlug: string;
  items: Watch[];
}

// Brand-specific intro copy (English + Spanish). Keys are exact brand display names.
// Default falls through to a generic geo-targeted intro.
const BRAND_INTROS: Record<string, { es: string; en: string }> = {
  Rolex: {
    es: 'Rolex es la referencia mundial en relojería de lujo. En Panama Treasures, en Ciudad de Panamá, ofrecemos una selección curada de Rolex pre-owned autenticados — Submariner, Datejust, Daytona, Explorer, GMT-Master y más. Cada pieza es inspeccionada por nuestros expertos antes de venderse.',
    en: 'Rolex is the world standard in luxury watches. At Panama Treasures in Panama City we offer a curated selection of authenticated pre-owned Rolex — Submariner, Datejust, Daytona, Explorer, GMT-Master and more. Every piece is inspected by our experts before sale.',
  },
  Cartier: {
    es: 'Cartier — joyero de reyes, rey de los joyeros. Descubra nuestra selección de Cartier pre-owned en Ciudad de Panamá: Santos, Tank, Pasha, Ballon Bleu, Roadster, Must de Cartier. Piezas vintage y modernas, autenticadas por Panama Treasures.',
    en: "Cartier — jeweler of kings, king of jewelers. Discover our pre-owned Cartier selection in Panama City: Santos, Tank, Pasha, Ballon Bleu, Roadster, Must de Cartier. Vintage and modern pieces, authenticated by Panama Treasures.",
  },
  Omega: {
    es: 'Omega es sinónimo de innovación suiza y precisión deportiva. Nuestra colección en Panamá incluye Speedmaster, Seamaster, Constellation, De Ville y Aqua Terra — pre-owned, autenticados, en Ciudad de Panamá.',
    en: 'Omega is synonymous with Swiss innovation and sporting precision. Our Panama collection includes Speedmaster, Seamaster, Constellation, De Ville and Aqua Terra — pre-owned, authenticated, in Panama City.',
  },
  'TAG Heuer': {
    es: 'TAG Heuer es el reloj suizo del cronógrafo deportivo. En Panama Treasures encontrará Carrera, Aquaracer, Formula 1, Monaco y Professional pre-owned, autenticados, en Ciudad de Panamá.',
    en: 'TAG Heuer is the Swiss sports chronograph icon. At Panama Treasures you will find Carrera, Aquaracer, Formula 1, Monaco and Professional pre-owned, authenticated, in Panama City.',
  },
  Longines: {
    es: 'Longines combina herencia suiza con elegancia accesible. Nuestra selección en Ciudad de Panamá: Master Collection, Hydro Conquest, Conquest, La Grande Classique, Elegant — todas pre-owned y autenticadas.',
    en: 'Longines combines Swiss heritage with accessible elegance. Our Panama City selection: Master Collection, Hydro Conquest, Conquest, La Grande Classique, Elegant — all pre-owned and authenticated.',
  },
  Tudor: {
    es: 'Tudor — la hermana deportiva de Rolex, con identidad propia. Nuestra colección incluye Hydronaut, Double Date y otros modelos pre-owned, autenticados en Ciudad de Panamá.',
    en: 'Tudor — Rolex\'s sportier sibling with its own identity. Our collection includes Hydronaut, Double Date and other pre-owned models, authenticated in Panama City.',
  },
  Bvlgari: {
    es: 'Bvlgari une diseño italiano y relojería suiza. En Panama Treasures, Ciudad de Panamá: Aluminum, Diagono y otros pre-owned autenticados.',
    en: 'Bvlgari blends Italian design and Swiss watchmaking. At Panama Treasures, Panama City: Aluminum, Diagono and other authenticated pre-owned pieces.',
  },
};

function genericIntro(brand: string): { es: string; en: string } {
  return {
    es: `Selección curada de ${brand} pre-owned en Ciudad de Panamá. Cada pieza es autenticada por los expertos de Panama Treasures antes de venderse. Tienda física, envío internacional disponible.`,
    en: `Curated selection of pre-owned ${brand} in Panama City. Every piece is authenticated by Panama Treasures experts before sale. Physical store, international shipping available.`,
  };
}

function BrandContent({ brand, brandSlug, items }: BrandClientProps) {
  const { t } = useLanguage();
  const intro = BRAND_INTROS[brand] || genericIntro(brand);

  return (
    <div className="page-enter min-h-screen bg-navy">
      <Header />

      {/* Hero */}
      <section className="bg-navy pt-36 pb-12 px-6">
        <div className="max-w-7xl mx-auto">
          <nav className="text-2xs text-offwhite/60 tracking-wide uppercase mb-6 flex items-center gap-2">
            <Link href="/" className="hover:text-gold transition-colors">{t('Inicio', 'Home')}</Link>
            <span>·</span>
            <Link href="/collection" className="hover:text-gold transition-colors">{t('Colección', 'Collection')}</Link>
            <span>·</span>
            <span className="text-gold">{brand}</span>
          </nav>

          <p className="text-2xs text-gold-dark tracking-ultra uppercase mb-3">
            {t('Por marca', 'By brand')}
          </p>

          <h1 className="font-display text-5xl md:text-7xl text-offwhite font-light leading-[0.95]">
            {t('Relojes ', '')}{brand}{' '}
            <span className="block text-2xl md:text-4xl text-offwhite/70 mt-2 font-light">
              {t('de segunda mano en Ciudad de Panamá', 'in Panama City')}
            </span>
          </h1>

          <p className="text-offwhite/60 leading-relaxed mt-6 max-w-2xl text-sm md:text-base">
            {t(intro.es, intro.en)}
          </p>

          <p className="text-offwhite/60 text-2xs tracking-wide-lg uppercase mt-4">
            {items.length} {t('piezas disponibles', 'pieces available')}
          </p>
        </div>
      </section>

      {/* Grid */}
      <section className="max-w-7xl mx-auto px-6 pb-24">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
          {items.map((w, i) => (
            <WatchCard key={w.id} watch={w} priority={i < 3} />
          ))}
        </div>

        {/* Cross-link to other brands + collection */}
        <div className="mt-20 pt-10 border-t border-gold/10">
          <p className="text-2xs text-gold-dark tracking-ultra uppercase mb-4">
            {t('Explorar otras marcas', 'Explore other brands')}
          </p>
          <Link
            href="/collection"
            className="inline-block text-offwhite hover:text-gold transition-colors text-lg font-display"
          >
            → {t('Ver colección completa', 'View full collection')}
          </Link>
        </div>
      </section>

      <PageFaq items={brandFaq(brand)} />
      <Footer />
      <WhatsAppFloat />
      <CookieBanner />
    </div>
  );
}

export default function BrandClient(props: BrandClientProps) {
  return (
    <LanguageProvider>
      <CompareProvider>
        <BrandContent {...props} />
        <CompareTray />
      </CompareProvider>
    </LanguageProvider>
  );
}
