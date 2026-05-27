'use client';
import React, { useState } from 'react';
import { LanguageProvider, useLanguage } from '@/context/LanguageContext';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import CookieBanner from '@/components/CookieBanner';

const returnPolicySchema = {
  '@context': 'https://schema.org',
  '@type': 'WebPage',
  '@id': 'https://panamatreasures.com/return-policy#webpage',
  name: 'Return Policy — Panama Treasures',
  description: 'Return policy for secondhand luxury watches, gold, silver and jewelry sold by Panama Treasures.',
  url: 'https://panamatreasures.com/return-policy',
  inLanguage: ['es', 'en'],
  isPartOf: { '@id': 'https://panamatreasures.com/#website' },
  publisher: { '@id': 'https://panamatreasures.com/#organization' },
  dateModified: '2026-05-27',
  breadcrumb: {
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://panamatreasures.com/' },
      { '@type': 'ListItem', position: 2, name: 'Return Policy', item: 'https://panamatreasures.com/return-policy' },
    ],
  },
};

function ReturnPolicyContent() {
  const { t } = useLanguage();
  const [docLang, setDocLang] = useState<'es' | 'en'>('es');

  const sections = {
    es: [
      {
        title: '1. Resumen',
        content: `Panama Treasures vende piezas únicas de segunda mano (relojes de lujo, oro, plata, joyería y monedas antiguas). Por la naturaleza de estos artículos, todas las ventas son finales una vez completada la transacción y entregado el artículo. Recomendamos enfáticamente inspeccionar la pieza en persona o solicitar fotos y videos detallados antes de comprar.`,
      },
      {
        title: '2. Inspección Antes de la Compra',
        content: `Antes de finalizar cualquier compra usted tiene derecho a:\n• Visitar nuestra tienda en Panamá y examinar la pieza físicamente\n• Solicitar fotos y videos adicionales por WhatsApp\n• Solicitar la documentación disponible (cajas, papeles, historial de servicio cuando aplique)\n• Hacer todas las preguntas que necesite sobre condición, autenticidad y procedencia`,
      },
      {
        title: '3. Garantía de Autenticidad',
        content: `Garantizamos la autenticidad de cada pieza que vendemos. Si dentro de los treinta (30) días posteriores a la compra un experto independiente reconocido demuestra por escrito que la pieza no es auténtica, le reembolsaremos el 100% del precio pagado contra la devolución del artículo en las mismas condiciones en que fue entregado.`,
      },
      {
        title: '4. Defectos no Divulgados',
        content: `Si descubre un defecto material que no fue divulgado al momento de la compra, contáctenos dentro de los siete (7) días siguientes a la entrega. Evaluaremos el caso de buena fe y, según corresponda, ofreceremos reparación, ajuste de precio o reembolso. Esta cláusula no aplica a desgaste normal, rayas superficiales menores ni a características de condición que fueron divulgadas o visibles en las fotos del producto.`,
      },
      {
        title: '5. Derechos del Consumidor',
        content: `Esta política no limita ni excluye los derechos que le otorga la Ley 45 de 2007 de Protección al Consumidor de la República de Panamá ni la jurisdicción de la Autoridad de Protección al Consumidor y Defensa de la Competencia (ACODECO).`,
      },
      {
        title: '6. Cómo Contactarnos',
        content: `Para iniciar una solicitud relacionada con esta política:\n• Correo: info@panamatreasures.com\n• WhatsApp: +507 6731-3004\n• Dirección: Al lado de Repostería Aida, Casa 97, Vía Belisario Porras, Frente a C. Belén, Panamá\n\nIncluya en su mensaje: nombre, fecha de compra, descripción de la pieza y el motivo de su solicitud. Respondemos en horario comercial dentro de los dos (2) días hábiles siguientes.`,
      },
    ],
    en: [
      {
        title: '1. Summary',
        content: `Panama Treasures sells one-of-a-kind preowned items (luxury watches, gold, silver, fine jewelry and antique coins). Due to the nature of these items, all sales are final once the transaction is completed and the item is delivered. We strongly recommend inspecting the piece in person or requesting detailed photos and video before purchase.`,
      },
      {
        title: '2. Pre-Purchase Inspection',
        content: `Before completing any purchase you have the right to:\n• Visit our Panama store and examine the piece in person\n• Request additional photos and video over WhatsApp\n• Request available documentation (box, papers, service history where applicable)\n• Ask any questions about condition, authenticity and provenance`,
      },
      {
        title: '3. Authenticity Guarantee',
        content: `We guarantee the authenticity of every piece we sell. If within thirty (30) days of purchase a recognized independent expert demonstrates in writing that the piece is not authentic, we will refund 100% of the price paid against return of the item in the same condition in which it was delivered.`,
      },
      {
        title: '4. Undisclosed Defects',
        content: `If you discover a material defect that was not disclosed at the time of purchase, contact us within seven (7) days of delivery. We will evaluate the case in good faith and, depending on the circumstances, offer repair, price adjustment or refund. This clause does not apply to normal wear, minor surface marks, or condition characteristics that were disclosed or visible in the product photos.`,
      },
      {
        title: '5. Consumer Rights',
        content: `This policy does not limit or exclude any rights granted to you under Law 45 of 2007 (Consumer Protection Law) of the Republic of Panama, nor the jurisdiction of the Authority for Consumer Protection and Defense of Competition (ACODECO).`,
      },
      {
        title: '6. How to Contact Us',
        content: `To open a request under this policy:\n• Email: info@panamatreasures.com\n• WhatsApp: +507 6731-3004\n• Address: Next to Repostería Aida, House 97, Vía Belisario Porras, in front of C. Belén, Panama City\n\nPlease include in your message: name, date of purchase, description of the piece and the reason for your request. We reply during business hours within two (2) business days.`,
      },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(returnPolicySchema) }}
      />
      <div className="page-enter min-h-screen bg-navy">
        <Header />
        {/* Page header */}
        <div className="bg-navy pt-36 pb-16 px-6 relative overflow-hidden">
          <div className="grid-overlay-subtle" />
          <div className="max-w-3xl mx-auto relative z-10">
            <div className="flex items-center gap-4 mb-4">
              <p className="text-2xs text-gold tracking-ultra uppercase">
                {t('Legal', 'Legal')}
              </p>
            </div>
            <h1 className="font-display text-5xl text-offwhite font-light mb-4">
              {t('Política de Devoluciones', 'Return Policy')}
            </h1>
            <p className="text-offwhite/40 text-xs tracking-wide">
              {t('Última actualización: mayo 2026', 'Last updated: May 2026')}
            </p>
          </div>
        </div>
        {/* Language toggle */}
        <div className="bg-navy-mid border-b border-gold/10 sticky top-[60px] z-40">
          <div className="max-w-3xl mx-auto px-6 py-4 flex items-center gap-4">
            <span className="text-2xs text-offwhite/50 tracking-wide uppercase">
              {t('Idioma del documento:', 'Document language:')}
            </span>
            <div className="flex gap-1">
              <button
                onClick={() => setDocLang('es')}
                className={`text-xs px-4 py-1.5 border transition-colors ${
                  docLang === 'es' ? 'border-navy bg-navy text-gold' : 'border-gold/10 text-offwhite/50 hover:border-navy'
                }`}
              >
                Español
              </button>
              <button
                onClick={() => setDocLang('en')}
                className={`text-xs px-4 py-1.5 border transition-colors ${
                  docLang === 'en' ? 'border-navy bg-navy text-gold' : 'border-gold/10 text-offwhite/50 hover:border-navy'
                }`}
              >
                English
              </button>
            </div>
          </div>
        </div>
        {/* Content */}
        <div className="max-w-3xl mx-auto px-6 py-16">
          {/* Intro */}
          <div className="mb-12 pb-12 border-b border-gold/10">
            <p className="text-offwhite/60 text-sm leading-relaxed">
              {docLang === 'es'
                ? 'Esta Política de Devoluciones explica las condiciones aplicables a las piezas vendidas por Panama Treasures. Es deliberadamente breve: si tiene cualquier duda antes o después de su compra, contáctenos directamente.'
                : 'This Return Policy explains the conditions that apply to pieces sold by Panama Treasures. It is intentionally short — if you have any questions before or after your purchase, please contact us directly.'}
            </p>
          </div>

          {/* Sections */}
          <div className="space-y-10">
            {sections[docLang].map((section, i) => (
              <div key={i} className="pb-10 border-b border-gold/10 last:border-b-0">
                <h2 className="font-display text-2xl text-offwhite mb-4">{section.title}</h2>
                <div className="text-offwhite/60 text-sm leading-relaxed whitespace-pre-line">
                  {section.content}
                </div>
              </div>
            ))}
          </div>

          {/* Footer note */}
          <div className="mt-12 pt-8 border-t border-gold/10">
            <p className="text-2xs text-offwhite/50 tracking-wide">
              {docLang === 'es'
                ? 'Para cualquier consulta sobre esta política, contáctenos en info@panamatreasures.com o por WhatsApp al +507 6731-3004.'
                : 'For any questions about this policy, contact us at info@panamatreasures.com or via WhatsApp at +507 6731-3004.'}
            </p>
          </div>
        </div>
        <Footer />
        <CookieBanner />
      </div>
    </>
  );
}

export default function ReturnPolicy() {
  return (
    <LanguageProvider>
      <ReturnPolicyContent />
    </LanguageProvider>
  );
}
