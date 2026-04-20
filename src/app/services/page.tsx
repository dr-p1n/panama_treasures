'use client';
import React from 'react';
import Link from 'next/link';
import { LanguageProvider, useLanguage } from '@/context/LanguageContext';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import WhatsAppFloat from '@/components/WhatsAppFloat';
import CookieBanner from '@/components/CookieBanner';


interface Service {
  icon: React.ReactNode;
  titleEs: string;
  titleEn: string;
  descEs: string;
  descEn: string;
}

const ServiceIcon = ({ children }: { children: React.ReactNode }) => (
  <div className="w-10 h-10 mb-5 text-gold/80">
    <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  </div>
);

const services: Service[] = [
{
  icon: <ServiceIcon><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /><polyline points="9 12 11 14 15 10" /></ServiceIcon>,
  titleEs: 'Verificación',
  titleEn: 'Verification',
  descEs: 'Cada pieza pasa por un riguroso proceso de verificación en Ciudad de Panamá. Revisamos origen, materiales y documentación para garantizar la calidad de cada artículo.',
  descEn: 'Every piece undergoes a rigorous verification process in Panama City. We review origin, materials, and documentation to guarantee the quality of each item.'
},
{
  icon: <ServiceIcon><path d="M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4-4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 00-3-3.87" /><path d="M16 3.13a4 4 0 010 7.75" /></ServiceIcon>,
  titleEs: 'Consignación',
  titleEn: 'Consignment',
  descEs: '¿Desea vender sus piezas de lujo? Le ofrecemos el servicio de consignación más transparente del mercado. Tasamos su pieza gratuitamente y la exhibimos en nuestra tienda física y digital hasta encontrar el comprador ideal.',
  descEn: 'Looking to sell your luxury pieces? We offer the most transparent consignment service in the market. We appraise your piece for free and showcase it in our physical and digital store until we find the ideal buyer.'
},
{
  icon: <ServiceIcon><circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" /><line x1="8" y1="11" x2="14" y2="11" /><line x1="11" y1="8" x2="11" y2="14" /></ServiceIcon>,
  titleEs: 'Búsqueda de Piezas',
  titleEn: 'Piece Sourcing',
  descEs: '¿Busca una pieza específica que no encuentra en el mercado? Nuestro equipo activa su red internacional de contactos para localizar exactamente lo que desea, con total garantía de autenticidad.',
  descEn: 'Looking for a specific piece you cannot find on the market? Our team activates its international network of contacts to locate exactly what you want, with full authenticity guarantee.'
},
{
  icon: <ServiceIcon><rect x="1" y="3" width="15" height="13" /><polygon points="16 8 20 8 23 11 23 16 16 16 16 8" /><circle cx="5.5" cy="18.5" r="2.5" /><circle cx="18.5" cy="18.5" r="2.5" /></ServiceIcon>,
  titleEs: 'Envío Internacional',
  titleEn: 'International Shipping',
  descEs: 'Enviamos a todo el mundo con seguro completo y embalaje de lujo. Trabajamos con los mejores servicios de mensajería especializada para garantizar que su pieza llegue en perfectas condiciones.',
  descEn: 'We ship worldwide with full insurance and luxury packaging. We work with the best specialized courier services to ensure your piece arrives in perfect condition.'
},
{
  icon: <ServiceIcon><rect x="1" y="4" width="22" height="16" rx="2" ry="2" /><line x1="1" y1="10" x2="23" y2="10" /></ServiceIcon>,
  titleEs: 'Pago Seguro con Stripe',
  titleEn: 'Secure Payment via Stripe',
  descEs: 'Todas las transacciones se procesan a través de Stripe, la plataforma de pagos más segura del mundo. Aceptamos tarjetas de crédito y débito internacionales. Panama Treasures nunca almacena datos de tarjeta.',
  descEn: 'All transactions are processed through Stripe, the world\'s most secure payment platform. We accept international credit and debit cards. Panama Treasures never stores card data.'
},
];


const servicesSchema = {
  '@context': 'https://schema.org',
  '@type': 'OfferCatalog',
  name: 'Panama Treasures — Services',
  description: 'Comprehensive services for collectors and investors of luxury watches, precious metals, fine jewelry, and antique coins.',
  url: 'https://panamatreasures.com/services',
  provider: { '@id': 'https://panamatreasures.com/#organization' },
  itemListElement: [
    {
      '@type': 'Offer',
      itemOffered: {
        '@type': 'Service',
        name: 'Verification',
        description: 'Every piece undergoes a rigorous verification process in Panama City. We review origin, materials, and documentation to guarantee the quality of each item.',
        serviceType: 'Authentication & Verification',
        provider: { '@id': 'https://panamatreasures.com/#organization' },
        areaServed: { '@type': 'Country', name: 'Panama' },
      },
    },
    {
      '@type': 'Offer',
      itemOffered: {
        '@type': 'Service',
        name: 'Consignment',
        description: 'Free appraisal and consignment service — we showcase your piece in our physical and digital store until we find the ideal buyer.',
        serviceType: 'Consignment',
        provider: { '@id': 'https://panamatreasures.com/#organization' },
        areaServed: { '@type': 'Country', name: 'Panama' },
      },
    },
    {
      '@type': 'Offer',
      itemOffered: {
        '@type': 'Service',
        name: 'Piece Sourcing',
        description: 'Our team activates its international network to locate the exact luxury watch or collectible you are looking for, with full authenticity guarantee.',
        serviceType: 'Sourcing & Procurement',
        provider: { '@id': 'https://panamatreasures.com/#organization' },
        areaServed: 'Worldwide',
      },
    },
    {
      '@type': 'Offer',
      itemOffered: {
        '@type': 'Service',
        name: 'International Shipping',
        description: 'Insured worldwide shipping with luxury packaging and specialized courier services to over 30 countries.',
        serviceType: 'Shipping & Logistics',
        provider: { '@id': 'https://panamatreasures.com/#organization' },
        areaServed: 'Worldwide',
      },
    },
    {
      '@type': 'Offer',
      itemOffered: {
        '@type': 'Service',
        name: 'Secure Payment via Stripe',
        description: 'All transactions processed through Stripe. We accept international credit and debit cards. Panama Treasures never stores card data.',
        serviceType: 'Payment Processing',
        provider: { '@id': 'https://panamatreasures.com/#organization' },
        areaServed: 'Worldwide',
      },
    },
  ],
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
            <div className="gold-line" />
            <p className="text-2xs text-gold tracking-ultra uppercase">
              {t('Lo que ofrecemos', 'What we offer')}
            </p>
          </div>
          <h1 className="font-display text-5xl md:text-7xl text-offwhite font-light leading-tight mb-6">
            {t('Nuestros', 'Our')}{' '}
            <span className="italic text-gold-gradient">{t('Servicios', 'Services')}</span>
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
              className="bg-navy-mid border border-gold/10 p-8 hover:border-gold/30 transition-all duration-300 group">
              
                {service.icon}
                <h2 className="font-display text-2xl text-offwhite mb-4 group-hover:text-gold transition-colors duration-300">
                  {t(service.titleEs, service.titleEn)}
                </h2>
                <p className="text-offwhite/60 text-sm leading-relaxed">
                  {t(service.descEs, service.descEn)}
                </p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="py-20 px-6 bg-navy">
        <div className="max-w-3xl mx-auto text-center">
          <div className="flex items-center justify-center gap-4 mb-6">
            <div className="gold-line" />
            <p className="text-2xs text-gold tracking-ultra uppercase">
              {t('Contáctenos', 'Contact Us')}
            </p>
            <div className="gold-line" />
          </div>
          <h2 className="font-display text-4xl md:text-5xl text-offwhite font-light mb-6">
            {t('¿Listo para comenzar?', 'Ready to get started?')}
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