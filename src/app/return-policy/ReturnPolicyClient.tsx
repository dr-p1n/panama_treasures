'use client';
import React, { useState } from 'react';
import { LanguageProvider, useLanguage } from '@/context/LanguageContext';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import CookieBanner from '@/components/CookieBanner';
import { contentParts } from '@/lib/schema';

const SECTIONS = {
  es: [
    {
      title: '1. Resumen',
      content: `Aceptamos devoluciones y cambios de productos defectuosos y no defectuosos dentro de los siete (7) días posteriores a la entrega. Aplica a piezas de segunda mano (relojes de lujo, oro, plata, joyería y monedas antiguas) entregadas en Panamá. Los detalles completos están a continuación.`,
    },
    {
      title: '2. Cancelación antes de la Entrega',
      content: `Puede cancelar su compra en cualquier momento antes de que la pieza salga de la tienda o le sea entregada. Le reembolsamos el precio pagado menos el costo de procesamiento del pago, al mismo método utilizado, dentro de los siete (7) días siguientes. No aplica cargo por reposición.`,
    },
    {
      title: '3. Plazo de Devolución',
      content: `Usted dispone de siete (7) días calendario desde la fecha de entrega para solicitar una devolución, ya sea por defecto o por cambio de opinión. Pasado ese plazo la venta se considera final.`,
    },
    {
      title: '4. Cambios',
      content: `Aceptamos cambios por otra pieza de valor equivalente dentro del mismo plazo de siete (7) días. Si la pieza elegida tiene un precio mayor, deberá pagar la diferencia; si tiene un precio menor, la diferencia se acreditará para una compra futura.`,
    },
    {
      title: '5. Condición del Producto',
      content: `Todas las piezas que vendemos son de segunda mano (used). Para que una devolución sea aceptada, la pieza debe regresarse en las mismas condiciones en que fue entregada, con todos los accesorios, cajas, papeles y etiquetas que la acompañaban.`,
    },
    {
      title: '6. Método de Devolución',
      content: `Puede devolver la pieza por cualquiera de los siguientes métodos:\n• En tienda: tráigala personalmente a Panama Treasures, Al lado de Repostería Aida, Casa 97, Vía Belisario Porras, Frente a C. Belén, Panamá.\n• Por correo: incluimos una etiqueta de devolución prepagada y gratuita dentro del paquete original. Adhiérala al exterior del paquete y entréguelo al transportista indicado.`,
    },
    {
      title: '7. Cargo por Reposición y Reembolso',
      content: `Las devoluciones por cambio de opinión están sujetas a un cargo por reposición (restocking fee) del treinta por ciento (30%) del precio del producto. Las devoluciones por defecto material no divulgado o por falta de autenticidad están exentas del cargo y se reembolsan al 100%.\n\nUna vez recibida e inspeccionada la pieza, procesamos el reembolso dentro de los siete (7) días siguientes al mismo método de pago utilizado en la compra.`,
    },
    {
      title: '8. Garantía de Autenticidad',
      content: `Independientemente del plazo anterior, garantizamos la autenticidad de cada pieza. Si dentro de los treinta (30) días posteriores a la compra un experto independiente reconocido demuestra por escrito que la pieza no es auténtica, le reembolsaremos el 100% del precio pagado, sin cargo por reposición.`,
    },
    {
      title: '9. Países Aplicables',
      content: `Esta política aplica a compras entregadas en Panamá.`,
    },
    {
      title: '10. Derechos del Consumidor',
      content: `Esta política no limita ni excluye los derechos que le otorga la Ley 45 de 2007 de Protección al Consumidor de la República de Panamá ni la jurisdicción de la Autoridad de Protección al Consumidor y Defensa de la Competencia (ACODECO).`,
    },
    {
      title: '11. Cómo Contactarnos',
      content: `Para iniciar una devolución o un cambio:\n• Correo: info@panamatreasures.com\n• WhatsApp: +507 6731-3004\n• Dirección: Al lado de Repostería Aida, Casa 97, Vía Belisario Porras, Frente a C. Belén, Panamá\n\nIncluya en su mensaje: nombre, fecha de compra, descripción de la pieza y el motivo de su solicitud. Respondemos en horario comercial dentro de los dos (2) días hábiles siguientes.`,
    },
  ],
  en: [
    {
      title: '1. Summary',
      content: `We accept returns and exchanges of both defective and non-defective products within seven (7) days of delivery. This policy applies to preowned items (luxury watches, gold, silver, fine jewelry and antique coins) delivered in Panama. Full details below.`,
    },
    {
      title: '2. Cancellation Before Delivery',
      content: `You may cancel your purchase at any time before the piece leaves the store or is handed to you. We refund the price paid minus the payment processing cost, to the same method used, within seven (7) days. No restocking fee applies.`,
    },
    {
      title: '3. Return Window',
      content: `You have seven (7) calendar days from the date of delivery to request a return, whether for a defect or simply for change of mind. After that period, the sale is considered final.`,
    },
    {
      title: '4. Exchanges',
      content: `We accept exchanges for another piece of equivalent value within the same seven (7) day window. If the new piece is more expensive, you pay the difference; if it is less expensive, the difference is credited toward a future purchase.`,
    },
    {
      title: '5. Product Condition',
      content: `Every piece we sell is preowned (used). For a return to be accepted, the piece must be sent back in the same condition in which it was delivered, with all accessories, box, papers and tags that accompanied it.`,
    },
    {
      title: '6. Return Method',
      content: `You can return the piece via either of the following methods:\n• In store: bring it in person to Panama Treasures, next to Repostería Aida, House 97, Vía Belisario Porras, in front of C. Belén, Panama City.\n• By mail: a prepaid, free return label is included inside the original package. Attach it to the outside of the package and hand it to the indicated carrier.`,
    },
    {
      title: '7. Restocking Fee and Refund',
      content: `Change-of-mind returns are subject to a restocking fee of thirty percent (30%) of the product price. Returns for undisclosed material defects or lack of authenticity are exempt from the fee and refunded at 100%.\n\nOnce the piece is received and inspected, we process the refund within seven (7) days to the same payment method used in the purchase.`,
    },
    {
      title: '8. Authenticity Guarantee',
      content: `Regardless of the window above, we guarantee the authenticity of every piece we sell. If within thirty (30) days of purchase a recognized independent expert demonstrates in writing that the piece is not authentic, we will refund 100% of the price paid, with no restocking fee.`,
    },
    {
      title: '9. Eligible Countries',
      content: `This policy applies to purchases delivered in Panama.`,
    },
    {
      title: '10. Consumer Rights',
      content: `This policy does not limit or exclude any rights granted to you under Law 45 of 2007 (Consumer Protection Law) of the Republic of Panama, nor the jurisdiction of the Authority for Consumer Protection and Defense of Competition (ACODECO).`,
    },
    {
      title: '11. How to Contact Us',
      content: `To open a return or an exchange:\n• Email: info@panamatreasures.com\n• WhatsApp: +507 6731-3004\n• Address: Next to Repostería Aida, House 97, Vía Belisario Porras, in front of C. Belén, Panama City\n\nPlease include in your message: name, date of purchase, description of the piece and the reason for your request. We reply during business hours within two (2) business days.`,
    },
  ],
};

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
  dateModified: '2026-12-30',
  breadcrumb: {
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://panamatreasures.com/' },
      { '@type': 'ListItem', position: 2, name: 'Return Policy', item: 'https://panamatreasures.com/return-policy' },
    ],
  },
  // The policy's own text, section by section, so the terms are answerable
  // from the graph instead of only from the rendered page.
  hasPart: contentParts(
    'https://panamatreasures.com/return-policy#webpage',
    SECTIONS.en.map((section) => ({ name: section.title, text: section.content }))
  ),
};

function ReturnPolicyContent() {
  const { t } = useLanguage();
  const [docLang, setDocLang] = useState<'es' | 'en'>('es');

  const sections = SECTIONS;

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
              <p className="text-2xs text-gold-dark tracking-ultra uppercase">
                {t('Legal', 'Legal')}
              </p>
            </div>
            <h1 className="font-display text-5xl text-offwhite font-light mb-4">
              {t('Política de Devoluciones', 'Return Policy')}
            </h1>
            <p className="text-offwhite/60 text-xs tracking-wide">
              {t('Última actualización: diciembre 2026', 'Last updated: December 2026')}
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
                ? 'Esta Política de Devoluciones describe cómo aceptamos devoluciones y cambios de las piezas de segunda mano vendidas por Panama Treasures. Si tiene cualquier duda antes o después de su compra, contáctenos directamente.'
                : 'This Return Policy describes how we accept returns and exchanges of the preowned pieces sold by Panama Treasures. If you have any questions before or after your purchase, please contact us directly.'}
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
