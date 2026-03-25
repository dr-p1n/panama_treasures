'use client';
import React from 'react';
import Link from 'next/link';
import { LanguageProvider, useLanguage } from '@/context/LanguageContext';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import WhatsAppFloat from '@/components/WhatsAppFloat';
import CookieBanner from '@/components/CookieBanner';

interface Service {
  icon: string;
  titleEs: string;
  titleEn: string;
  descEs: string;
  descEn: string;
}

const services: Service[] = [
{
  icon: '◈',
  titleEs: 'Autenticación de Relojes',
  titleEn: 'Watch Authentication',
  descEs: 'Cada pieza pasa por un riguroso proceso de autenticación realizado por nuestros expertos certificados en Ciudad de Panamá. Verificamos movimiento, esfera, caja y documentación para garantizar la autenticidad absoluta.',
  descEn: 'Every piece undergoes a rigorous authentication process carried out by our certified experts in Panama City. We verify movement, dial, case, and documentation to guarantee absolute authenticity.'
},
{
  icon: '◇',
  titleEs: 'Consignación',
  titleEn: 'Consignment',
  descEs: '¿Desea vender su reloj de lujo? Le ofrecemos el servicio de consignación más transparente del mercado. Tasamos su pieza gratuitamente y la exhibimos en nuestra tienda física y digital hasta encontrar el comprador ideal.',
  descEn: 'Looking to sell your luxury watch? We offer the most transparent consignment service in the market. We appraise your piece for free and showcase it in our physical and digital store until we find the ideal buyer.'
},
{
  icon: '◉',
  titleEs: 'Búsqueda de Piezas',
  titleEn: 'Watch Sourcing',
  descEs: '¿Busca una referencia específica que no encuentra en el mercado? Nuestro equipo activa su red internacional de contactos para localizar la pieza exacta que desea, con total garantía de autenticidad.',
  descEn: 'Looking for a specific reference you cannot find on the market? Our team activates its international network of contacts to locate the exact piece you want, with full authenticity guarantee.'
},
{
  icon: '◻',
  titleEs: 'Envío Internacional',
  titleEn: 'International Shipping',
  descEs: 'Enviamos a todo el mundo con seguro completo y embalaje de lujo. Trabajamos con los mejores servicios de mensajería especializada para garantizar que su reloj llegue en perfectas condiciones.',
  descEn: 'We ship worldwide with full insurance and luxury packaging. We work with the best specialized courier services to ensure your watch arrives in perfect condition.'
},
{
  icon: '◈',
  titleEs: 'Pago Seguro con Stripe',
  titleEn: 'Secure Payment via Stripe',
  descEs: 'Todas las transacciones se procesan a través de Stripe, la plataforma de pagos más segura del mundo. Aceptamos tarjetas de crédito y débito internacionales. Panama Treasures nunca almacena datos de tarjeta.',
  descEn: 'All transactions are processed through Stripe, the world\'s most secure payment platform. We accept international credit and debit cards. Panama Treasures never stores card data.'
},
{
  icon: '◇',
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
                <p className="text-gold/40 text-2xl mb-8 font-light">{String(i + 1).padStart(2, '0')}</p>
                <p className="text-gold text-lg mb-4 font-light tracking-widest">{service.icon}</p>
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