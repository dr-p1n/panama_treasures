'use client';
import React from 'react';
import Link from 'next/link';
import { LanguageProvider, useLanguage } from '@/context/LanguageContext';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import WhatsAppFloat from '@/components/WhatsAppFloat';
import CookieBanner from '@/components/CookieBanner';
import AppImage from '@/components/ui/AppImage';

interface Service {
  icon: string;
  titleEs: string;
  titleEn: string;
  descEs: string;
  descEn: string;
}

const services: Service[] = [
{
  icon: '🛡️',
  titleEs: 'Autenticación de Relojes',
  titleEn: 'Watch Authentication',
  descEs: 'Cada pieza pasa por un riguroso proceso de autenticación realizado por nuestros expertos certificados en Ciudad de Panamá. Verificamos movimiento, esfera, caja y documentación para garantizar la autenticidad absoluta.',
  descEn: 'Every piece undergoes a rigorous authentication process carried out by our certified experts in Panama City. We verify movement, dial, case, and documentation to guarantee absolute authenticity.'
},
{
  icon: '🤝',
  titleEs: 'Consignación',
  titleEn: 'Consignment',
  descEs: '¿Desea vender su reloj de lujo? Le ofrecemos el servicio de consignación más transparente del mercado. Tasamos su pieza gratuitamente y la exhibimos en nuestra tienda física y digital hasta encontrar el comprador ideal.',
  descEn: 'Looking to sell your luxury watch? We offer the most transparent consignment service in the market. We appraise your piece for free and showcase it in our physical and digital store until we find the ideal buyer.'
},
{
  icon: '🔍',
  titleEs: 'Búsqueda de Piezas',
  titleEn: 'Watch Sourcing',
  descEs: '¿Busca una referencia específica que no encuentra en el mercado? Nuestro equipo activa su red internacional de contactos para localizar la pieza exacta que desea, con total garantía de autenticidad.',
  descEn: 'Looking for a specific reference you cannot find on the market? Our team activates its international network of contacts to locate the exact piece you want, with full authenticity guarantee.'
},
{
  icon: '📦',
  titleEs: 'Envío Internacional',
  titleEn: 'International Shipping',
  descEs: 'Enviamos a todo el mundo con seguro completo y embalaje de lujo. Trabajamos con los mejores servicios de mensajería especializada para garantizar que su reloj llegue en perfectas condiciones.',
  descEn: 'We ship worldwide with full insurance and luxury packaging. We work with the best specialized courier services to ensure your watch arrives in perfect condition.'
},
{
  icon: '💳',
  titleEs: 'Pago Seguro con Stripe',
  titleEn: 'Secure Payment via Stripe',
  descEs: 'Todas las transacciones se procesan a través de Stripe, la plataforma de pagos más segura del mundo. Aceptamos tarjetas de crédito y débito internacionales. Panama Treasures nunca almacena datos de tarjeta.',
  descEn: 'All transactions are processed through Stripe, the world\'s most secure payment platform. We accept international credit and debit cards. Panama Treasures never stores card data.'
},
{
  icon: '📋',
  titleEs: 'Asesoría de Inversión',
  titleEn: 'Investment Advisory',
  descEs: 'Los relojes de lujo son activos que aprecian con el tiempo. Nuestros expertos le asesoran sobre qué referencias tienen mayor potencial de revalorización y cómo construir una colección con valor patrimonial.',
  descEn: 'Luxury watches are assets that appreciate over time. Our experts advise you on which references have the greatest appreciation potential and how to build a collection with heritage value.'
}];


function ServicesContent() {
  const { t } = useLanguage();

  return (
    <div className="page-enter min-h-screen bg-offwhite">
      <Header />

      {/* Hero */}
      <section className="relative bg-navy pt-32 pb-20 px-6 overflow-hidden">
        <div className="absolute inset-0">
          <AppImage
            src="https://img.rocket.new/generatedImages/rocket_gen_img_11cd6fa99-1774338818526.png"
            alt="Panama Treasures luxury watch services — expert authentication and consignment"
            fill
            priority
            className="object-cover opacity-15"
            sizes="100vw" />
          
          <div className="absolute inset-0 bg-gradient-to-b from-navy/80 via-navy/60 to-navy" />
        </div>
        <div className="relative max-w-7xl mx-auto">
          <div className="flex items-center gap-4 mb-6">
            <div className="gold-line" />
            <p className="text-2xs text-gold tracking-ultra uppercase">
              {t('Panama Treasures', 'Panama Treasures')}
            </p>
          </div>
          <h1 className="font-display text-5xl md:text-7xl text-offwhite font-light leading-tight mb-6">
            {t('Nuestros', 'Our')}{' '}
            <span className="italic text-gold-gradient">{t('Servicios', 'Services')}</span>
          </h1>
          <p className="text-offwhite/60 text-base md:text-lg max-w-2xl leading-relaxed">
            {t(
              'Más de 15 años de experiencia en el mercado de relojes de lujo en Panamá. Ofrecemos un servicio integral para coleccionistas, inversores y entusiastas.',
              'Over 15 years of experience in the luxury watch market in Panama. We offer a comprehensive service for collectors, investors, and enthusiasts.'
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
              className="bg-white border border-offwhite-dark p-8 hover:border-gold/30 transition-all duration-300 group">
              
                <div className="text-3xl mb-5">{service.icon}</div>
                <h2 className="font-display text-2xl text-navy mb-4 group-hover:text-gold transition-colors duration-300">
                  {t(service.titleEs, service.titleEn)}
                </h2>
                <p className="text-charcoal-light text-sm leading-relaxed">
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
    </div>);

}

export default function ServicesPage() {
  return (
    <LanguageProvider>
      <ServicesContent />
    </LanguageProvider>);

}