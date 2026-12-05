'use client';
import React from 'react';
import Link from 'next/link';
import { LanguageProvider, useLanguage } from '@/context/LanguageContext';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import PageFaq from '@/components/PageFaq';
import { SERVICES_FAQ } from '@/data/page-faqs';
import WhatsAppFloat from '@/components/WhatsAppFloat';
import CookieBanner from '@/components/CookieBanner';


interface Service {
  icon: React.ReactNode;
  titleEs: string;
  titleEn: string;
  descEs: string;
  descEn: string;
  // Schema.org Service data, in English like the rest of the JSON-LD on this page.
  serviceType: string;
  href: string;
  hrefEs?: string;
  linkEs: string;
  linkEn: string;
}

const ServiceIcon = ({ children }: { children: React.ReactNode }) => (
  <div className="w-10 h-10 mb-5 text-gold">
    <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  </div>
);

// The three services the shop stands behind. Verification, consignment and sourcing are how it works, not what it
// sells, so they live in the FAQ (src/data/page-faqs.ts) instead of as cards.
const services: Service[] = [
  {
    icon: <ServiceIcon><circle cx="12" cy="12" r="9" /><path d="M12 7v10M9.5 9.5h4a1.5 1.5 0 010 3h-3a1.5 1.5 0 000 3h4" /></ServiceIcon>,
    titleEs: 'Compra de oro, gemas, joyería y relojes',
    titleEn: 'We buy gold, gems, jewelry and watches',
    descEs: 'Compramos oro en cualquier quilataje (10k a 24k), plata, diamantes y piedras preciosas, joyería fina y relojes de lujo. Tasación gratuita, oferta basada en el precio real del mercado y pago al acordar.',
    descEn: 'We buy gold in any karat (10k to 24k), silver, diamonds and gemstones, fine jewelry and luxury watches. Free appraisal, an offer based on the real market price, and payment once agreed.',
    serviceType: 'Purchase of gold, gemstones, jewelry and watches',
    href: '/sell-to-us',
    hrefEs: '/compro-oro-panama',
    linkEs: 'Vender mi pieza',
    linkEn: 'Sell my piece',
  },
  {
    icon: <ServiceIcon><path d="M20.59 13.41l-7.17 7.17a2 2 0 01-2.83 0L2 12V2h10l8.59 8.59a2 2 0 010 2.82z" /><line x1="7" y1="7" x2="7.01" y2="7" /></ServiceIcon>,
    titleEs: 'Venta de relojes, joyería y gemas',
    titleEn: 'We sell watches, jewelry and gems',
    descEs: 'Piezas verificadas en nuestra tienda de Ciudad de Panamá: origen, materiales y documentación. Garantía de autenticidad y envío sin costo a Panamá, Estados Unidos, Canadá y México.',
    descEn: 'Pieces verified at our Panama City store: origin, materials and documentation. Authenticity guarantee and free shipping to Panama, the United States, Canada and Mexico.',
    serviceType: 'Sale of luxury watches, jewelry and gemstones',
    href: '/collection',
    linkEs: 'Ver colección',
    linkEn: 'View collection',
  },
  {
    icon: <ServiceIcon><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /></ServiceIcon>,
    titleEs: 'Compra y venta de artículos coleccionables',
    titleEn: 'We buy and sell collectibles',
    descEs: 'Compramos y vendemos monedas antiguas y piezas de colección.',
    descEn: 'We buy and sell antique coins and collector\'s pieces.',
    serviceType: 'Purchase and sale of collectibles and antique coins',
    href: '/sell-to-us',
    linkEs: 'Consultar',
    linkEn: 'Inquire',
  },
];


const servicesSchema = {
  '@context': 'https://schema.org',
  '@type': 'OfferCatalog',
  '@id': 'https://panamatreasures.com/services#catalog',
  name: 'Panama Treasures — Services',
  description: 'We buy gold, gems, jewelry and watches; we sell watches, jewelry and gems; and we buy and sell collectibles.',
  url: 'https://panamatreasures.com/services',
  provider: { '@id': 'https://panamatreasures.com/#organization' },
  itemListElement: services.map((service, index) => ({
    '@type': 'Offer',
    position: index + 1,
    itemOffered: {
      '@type': 'Service',
      name: service.titleEn,
      description: service.descEn,
      serviceType: service.serviceType,
      provider: { '@id': 'https://panamatreasures.com/#organization' },
      areaServed: { '@type': 'City', name: 'Panama City' },
    },
  })),
};

function ServicesContent() {
  const { t } = useLanguage();

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(servicesSchema) }}
      />
    <div className="page-enter min-h-screen bg-navy">
      <Header />

      {/* Hero */}
      <section className="relative bg-navy pt-32 pb-20 px-6 overflow-hidden">
        <div className="max-w-7xl mx-auto">
          <div className="flex items-center gap-4 mb-6">

            <p className="text-2xs text-gold-dark tracking-ultra uppercase">
              {t('Lo que ofrecemos', 'What we offer')}
            </p>
          </div>
          <h1 className="font-display text-5xl md:text-7xl text-offwhite font-light leading-tight mb-6">
            {t('Nuestros', 'Our')}{' '}
            {t('Servicios', 'Services')}
          </h1>
          <p className="text-offwhite/60 text-base md:text-lg max-w-2xl leading-relaxed">
            {t(
              'Servicio integral para coleccionistas, inversores y entusiastas de metales preciosos, joyería fina, relojes de lujo y monedas antiguas.',
              'Comprehensive service for collectors, investors, and enthusiasts of precious metals, fine jewelry, luxury watches, and antique coins.'
            )}
          </p>
        </div>
      </section>

      {/* Services Grid */}
      <section className="py-20 px-6">
        <div className="max-w-7xl mx-auto">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {services.map((service, i) =>
            <div
              key={i}
              className="panel-glass p-8 hover:border-gold/30 transition-all duration-300 group">
              
                {service.icon}
                <h2 className="font-display text-2xl text-offwhite mb-4 group-hover:text-gold transition-colors duration-300">
                  {t(service.titleEs, service.titleEn)}
                </h2>
                <p className="text-offwhite/60 text-sm leading-relaxed mb-6">
                  {t(service.descEs, service.descEn)}
                </p>
                <Link
                  href={t(service.hrefEs ?? service.href, service.href)}
                  className="text-2xs text-gold tracking-ultra uppercase hover:text-offwhite transition-colors">
                  {t(service.linkEs, service.linkEn)} →
                </Link>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="py-20 px-6 bg-navy">
        <div className="max-w-3xl mx-auto text-center">
          <div className="flex items-center justify-center gap-4 mb-6">

            <p className="text-2xs text-gold-dark tracking-ultra uppercase">
              {t('Contáctenos', 'Contact Us')}
            </p>

          </div>
          <h2 className="font-display text-4xl md:text-5xl text-offwhite font-light mb-6">
            {t('Agenda una sesión gratuita', 'Schedule a free session')}
          </h2>
          <p className="text-offwhite/60 text-sm leading-relaxed mb-10">
            {t(
              'Visítenos en nuestra tienda física en Ciudad de Panamá o contáctenos por WhatsApp para una consulta personalizada.',
              'Visit us at our physical store in Panama City or contact us via WhatsApp for a personalized consultation.'
            )}
          </p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <Link href="/collection" className="btn-primary">
              {t('Ver Colección', 'View Collection')}
            </Link>
            <Link href="/about#contact" className="btn-outline">
              {t('Contactar', 'Contact Us')}
            </Link>
          </div>
        </div>
      </section>

      <PageFaq items={SERVICES_FAQ} />
      <Footer />
      <WhatsAppFloat message={t('Hola, me gustaría consultar sobre sus servicios.', 'Hello, I would like to inquire about your services.')} />
      <CookieBanner />
    </div>
    </>
  );

}

export default function ServicesPage() {
  return (
    <LanguageProvider>
      <ServicesContent />
    </LanguageProvider>);

}