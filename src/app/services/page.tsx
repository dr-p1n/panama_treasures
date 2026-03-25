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

// Silhouette SVG icons for each service
const AuthIcon = () => (
  <svg width="32" height="32" viewBox="0 0 24 24" fill="currentColor" className="text-gold/50">
    <path d="M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4zm-2 16l-4-4 1.41-1.41L10 14.17l7.59-7.59L21 8l-9 9z"/>
  </svg>
);

const ConsignIcon = () => (
  <svg width="32" height="32" viewBox="0 0 24 24" fill="currentColor" className="text-gold/50">
    <path d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-7 14l-5-5 1.41-1.41L12 14.17l7.59-7.59L21 8l-9 9z"/>
  </svg>
);

const SourcingIcon = () => (
  <svg width="32" height="32" viewBox="0 0 24 24" fill="currentColor" className="text-gold/50">
    <path d="M15.5 14h-.79l-.28-.27C15.41 12.59 16 11.11 16 9.5 16 5.91 13.09 3 9.5 3S3 5.91 3 9.5 5.91 16 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z"/>
  </svg>
);

const ShippingIcon = () => (
  <svg width="32" height="32" viewBox="0 0 24 24" fill="currentColor" className="text-gold/50">
    <path d="M20 8h-3V4H3c-1.1 0-2 .9-2 2v11h2c0 1.66 1.34 3 3 3s3-1.34 3-3h6c0 1.66 1.34 3 3 3s3-1.34 3-3h2v-5l-3-4zM6 18.5c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zm13.5-9l1.96 2.5H17V9.5h2.5zm-1.5 9c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5z"/>
  </svg>
);

const PaymentIcon = () => (
  <svg width="32" height="32" viewBox="0 0 24 24" fill="currentColor" className="text-gold/50">
    <path d="M20 4H4c-1.11 0-1.99.89-1.99 2L2 18c0 1.11.89 2 2 2h16c1.11 0 2-.89 2-2V6c0-1.11-.89-2-2-2zm0 14H4v-6h16v6zm0-10H4V6h16v2z"/>
  </svg>
);

const AdvisoryIcon = () => (
  <svg width="32" height="32" viewBox="0 0 24 24" fill="currentColor" className="text-gold/50">
    <path d="M11.8 10.9c-2.27-.59-3-1.2-3-2.15 0-1.09 1.01-1.85 2.7-1.85 1.78 0 2.44.85 2.5 2.1h2.21c-.07-1.72-1.12-3.3-3.21-3.81V3h-3v2.16c-1.94.42-3.5 1.68-3.5 3.61 0 2.31 1.91 3.46 4.7 4.13 2.5.6 3 1.48 3 2.41 0 .69-.49 1.79-2.7 1.79-2.06 0-2.87-.92-2.98-2.1h-2.2c.12 2.19 1.76 3.42 3.68 3.83V21h3v-2.15c1.95-.37 3.5-1.5 3.5-3.55 0-2.84-2.43-3.81-4.7-4.4z"/>
  </svg>
);

const services: Service[] = [
{
  icon: <AuthIcon />,
  titleEs: 'Autenticación de Relojes',
  titleEn: 'Watch Authentication',
  descEs: 'Cada pieza pasa por un riguroso proceso de autenticación realizado por nuestros expertos certificados en Ciudad de Panamá. Verificamos movimiento, esfera, caja y documentación para garantizar la autenticidad absoluta.',
  descEn: 'Every piece undergoes a rigorous authentication process carried out by our certified experts in Panama City. We verify movement, dial, case, and documentation to guarantee absolute authenticity.'
},
{
  icon: <ConsignIcon />,
  titleEs: 'Consignación',
  titleEn: 'Consignment',
  descEs: '¿Desea vender su reloj de lujo? Le ofrecemos el servicio de consignación más transparente del mercado. Tasamos su pieza gratuitamente y la exhibimos en nuestra tienda física y digital hasta encontrar el comprador ideal.',
  descEn: 'Looking to sell your luxury watch? We offer the most transparent consignment service in the market. We appraise your piece for free and showcase it in our physical and digital store until we find the ideal buyer.'
},
{
  icon: <SourcingIcon />,
  titleEs: 'Búsqueda de Piezas',
  titleEn: 'Watch Sourcing',
  descEs: '¿Busca una referencia específica que no encuentra en el mercado? Nuestro equipo activa su red internacional de contactos para localizar la pieza exacta que desea, con total garantía de autenticidad.',
  descEn: 'Looking for a specific reference you cannot find on the market? Our team activates its international network of contacts to locate the exact piece you want, with full authenticity guarantee.'
},
{
  icon: <ShippingIcon />,
  titleEs: 'Envío Internacional',
  titleEn: 'International Shipping',
  descEs: 'Enviamos a todo el mundo con seguro completo y embalaje de lujo. Trabajamos con los mejores servicios de mensajería especializada para garantizar que su reloj llegue en perfectas condiciones.',
  descEn: 'We ship worldwide with full insurance and luxury packaging. We work with the best specialized courier services to ensure your watch arrives in perfect condition.'
},
{
  icon: <PaymentIcon />,
  titleEs: 'Pago Seguro con Stripe',
  titleEn: 'Secure Payment via Stripe',
  descEs: 'Todas las transacciones se procesan a través de Stripe, la plataforma de pagos más segura del mundo. Aceptamos tarjetas de crédito y débito internacionales. Panama Treasures nunca almacena datos de tarjeta.',
  descEn: 'All transactions are processed through Stripe, the world\'s most secure payment platform. We accept international credit and debit cards. Panama Treasures never stores card data.'
},
{
  icon: <AdvisoryIcon />,
  titleEs: 'Asesoría de Inversión',
  titleEn: 'Investment Advisory',
  descEs: 'Los relojes de lujo son activos que aprecian con el tiempo. Nuestros expertos le asesoran sobre qué referencias tienen mayor potencial de revalorización y cómo construir una colección con valor patrimonial.',
  descEn: 'Luxury watches are assets that appreciate over time. Our experts advise you on which references have the greatest appreciation potential and how to build a collection with heritage value.'
}];


function ServicesContent() {
  const { t } = useLanguage();

  return (
    <div className="page-enter min-h-screen bg-black">
      <Header />

      {/* Hero */}
      <section className="pt-40 pb-28 px-6">
        <div className="max-w-7xl mx-auto">
          <p className="text-2xs text-gold tracking-ultra uppercase mb-6">
            {t('Panama Treasures', 'Panama Treasures')}
          </p>
          <h1 className="font-display text-6xl md:text-8xl text-white font-light leading-none mb-8">
            {t('Nuestros', 'Our')}{' '}
            <span className="italic" style={{ color: '#C9A84C' }}>{t('Servicios', 'Services')}</span>
          </h1>
          <div className="w-16 h-px bg-gold mb-8" />
          <p className="text-white/40 text-base md:text-lg max-w-xl leading-relaxed font-light">
            {t(
              'Experiencia de primer nivel en el mercado de relojes de lujo. Un servicio integral para coleccionistas, inversores y entusiastas.',
              'First-class expertise in the luxury watch market. A comprehensive service for collectors, investors, and enthusiasts.'
            )}
          </p>
        </div>
      </section>

      {/* Services Grid */}
      <section className="pb-32 px-6">
        <div className="max-w-7xl mx-auto">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-px bg-white/5">
            {services.map((service, i) =>
            <div
              key={i}
              className="bg-black p-10 hover:bg-white/[0.03] transition-all duration-500 group">
                <div className="mb-8">{service.icon}</div>
                <h2 className="font-display text-xl text-white mb-5 font-light group-hover:text-gold transition-colors duration-300">
                  {t(service.titleEs, service.titleEn)}
                </h2>
                <p className="text-white/40 text-sm leading-relaxed font-light">
                  {t(service.descEs, service.descEn)}
                </p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="py-32 px-6 border-t border-white/5">
        <div className="max-w-3xl mx-auto text-center">
          <p className="text-2xs text-gold tracking-ultra uppercase mb-8">
            {t('Contáctenos', 'Contact Us')}
          </p>
          <h2 className="font-display text-5xl md:text-6xl text-white font-light mb-8 leading-none">
            {t('¿Listo para comenzar?', 'Ready to get started?')}
          </h2>
          <div className="w-12 h-px bg-gold mx-auto mb-10" />
          <p className="text-white/40 text-sm leading-relaxed mb-14 max-w-md mx-auto font-light">
            {t(
              'Visítenos en nuestra tienda física en Ciudad de Panamá o contáctenos por WhatsApp para una consulta personalizada.',
              'Visit us at our physical store in Panama City or contact us via WhatsApp for a personalized consultation.'
            )}
          </p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <Link href="/collection" className="inline-block px-10 py-4 bg-gold text-black text-2xs tracking-ultra uppercase font-semibold hover:bg-gold/90 transition-colors">
              {t('Ver Colección', 'View Collection')}
            </Link>
            <Link href="/about#contact" className="inline-block px-10 py-4 border border-white/20 text-white text-2xs tracking-ultra uppercase hover:border-gold/60 hover:text-gold transition-all duration-300">
              {t('Contactar', 'Contact Us')}
            </Link>
          </div>
        </div>
      </section>

      <Footer />
      <WhatsAppFloat message={t('Hola, me gustaría consultar sobre sus servicios.', 'Hello, I would like to inquire about your services.')} />
      <CookieBanner />
    </div>);

}

export default function ServicesPage() {
  return (
    <LanguageProvider>
      <ServicesContent />
    </LanguageProvider>);

}