'use client';
import React, { useState } from 'react';
import Link from 'next/link';
import { LanguageProvider, useLanguage } from '@/context/LanguageContext';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import CookieBanner from '@/components/CookieBanner';
import { contentParts } from '@/lib/schema';

const SECTIONS = {
  es: [
    {
      title: '1. Responsable del Tratamiento',
      content: `Panama Treasures, RUC: [PENDING], Al lado de Repostería Aida, Casa.97, Vía Belisario Porras, Frente a, C. Belén, Panamá, Provincia de Panamá. Correo de contacto: privacidad@panamatreasures.com`,
    },
    {
      title: '2. Datos Recopilados',
      content: `Recopilamos los siguientes datos personales:\n• Nombre completo\n• Dirección de correo electrónico\n• Número de teléfono\n• Dirección de envío\n• Datos de navegación (cookies, IP, páginas visitadas)\n• Fotos y descripciones de artículos (formulario Véndenos)\n• Nombre, contacto (WhatsApp o correo) y lo que usted indica de su pieza, solo si decide compartirla en el formulario «Comparte tu pieza» de Consulta digital. Las lecturas de Quilate y Buril se hacen en su dispositivo y no se guardan`,
    },
    {
      title: '3. Finalidad del Tratamiento',
      content: `Sus datos son utilizados para:\n• Procesar y gestionar sus pedidos\n• Gestionar solicitudes de tasación\n• Comunicarnos con usted sobre su compra\n• Enviarle información sobre nuestros productos (con su consentimiento)\n• Mejorar nuestros servicios mediante análisis estadístico (con consentimiento)\n• Responder a quien comparte una pieza en Consulta digital, con su consentimiento expreso`,
    },
    {
      title: '4. Base Legal',
      content: `El tratamiento de sus datos se realiza bajo las siguientes bases legales establecidas en la Ley 81 de 2019 (Ley de Protección de Datos Personales de Panamá), Artículo 7:\n• Ejecución de un contrato de compraventa\n• Consentimiento expreso del titular\n• Interés legítimo de Panama Treasures`,
    },
    {
      title: '5. Terceros y Transferencias',
      content: `Compartimos datos con los siguientes terceros de confianza:\n• Google LLC (Google Analytics) — Para análisis de tráfico web\n• Cloudflare, Inc. (infraestructura y seguridad)\n• Resend (envío de correo de aviso y confirmación) y Google LLC (hoja de cálculo interna de consultas), solo para el formulario «Comparte tu pieza»\n\nNo vendemos ni cedemos sus datos a terceros con fines comerciales.`,
    },
    {
      title: '6. Retención de Datos',
      content: `• Datos de pedidos y transacciones: 5 años (obligación legal fiscal)\n• Datos de navegación y analytics: 26 meses\n• Datos de comunicaciones: 2 años desde el último contacto\n• Datos de consentimiento: mientras sea necesario para demostrar el consentimiento`,
    },
    {
      title: '7. Derechos ARCO',
      content: `Usted tiene derecho a Acceder, Rectificar, Cancelar y Oponerse al tratamiento de sus datos personales. Para ejercer estos derechos, visite nuestra página de Derechos ARCO o escríbanos a privacidad@panamatreasures.com. Respondemos en un máximo de 15 días hábiles.`,
    },
    {
      title: '8. Autoridad Supervisora',
      content: `La autoridad competente en materia de protección de datos en Panamá es la Autoridad Nacional de Transparencia y Acceso a la Información (ANTAI). Puede presentar reclamaciones ante ANTAI si considera que sus derechos han sido vulnerados.`,
    },
    {
      title: '9. Seguridad',
      content: `Implementamos medidas técnicas y organizativas apropiadas para proteger sus datos personales contra acceso no autorizado, pérdida o destrucción accidental, incluyendo cifrado SSL/TLS y acceso restringido a datos personales.`,
    },
    {
      title: '10. Cookies',
      content: `Utilizamos cookies esenciales para el funcionamiento del sitio, cookies analíticas (Google Analytics) y cookies de marketing. Puede gestionar sus preferencias de cookies en el banner de consentimiento que aparece al visitar nuestro sitio por primera vez.`,
    },
  ],
  en: [
    {
      title: '1. Data Controller',
      content: `Panama Treasures, RUC: [PENDING], Al lado de Repostería Aida, Casa.97, Vía Belisario Porras, Frente a, C. Belén, Panamá, Provincia de Panamá. Contact email: privacy@panamatreasures.com`,
    },
    {
      title: '2. Data Collected',
      content: `We collect the following personal data:\n• Full name\n• Email address\n• Phone number\n• Shipping address\n• Browsing data (cookies, IP, pages visited)\n• Item photos and descriptions (Sell To Us form)\n• Name, contact (WhatsApp or e-mail) and what you say about your piece, only if you choose to share it in the “Share your piece” form of Digital Consultation. The Quilate and Buril readings are made on your device and are not stored`,
    },
    {
      title: '3. Purpose of Processing',
      content: `Your data is used to:\n• Process and manage your orders\n• Handle appraisal requests\n• Communicate with you about your purchase\n• Send you information about our products (with your consent)\n• Improve our services through statistical analysis (with consent)\n• Reply to people who share a piece in Digital Consultation, with their express consent`,
    },
    {
      title: '4. Legal Basis',
      content: `The processing of your data is carried out under the following legal bases established in Law 81 of 2019 (Panama Personal Data Protection Law), Article 7:\n• Execution of a purchase contract\n• Explicit consent of the data subject\n• Legitimate interest of Panama Treasures`,
    },
    {
      title: '5. Third Parties and Transfers',
      content: `We share data with the following trusted third parties:\n• Google LLC (Google Analytics) — For web traffic analysis\n• Cloudflare, Inc. (infrastructure and security)\n• Resend (notice and confirmation e-mail) and Google LLC (internal consultations spreadsheet), only for the “Share your piece” form\n\nWe do not sell or transfer your data to third parties for commercial purposes.`,
    },
    {
      title: '6. Data Retention',
      content: `• Order and transaction data: 5 years (legal tax obligation)\n• Navigation and analytics data: 26 months\n• Communication data: 2 years from last contact\n• Consent data: as long as necessary to demonstrate consent`,
    },
    {
      title: '7. ARCO Rights',
      content: `You have the right to Access, Rectify, Cancel and Object to the processing of your personal data. To exercise these rights, visit our ARCO Rights page or write to us at privacy@panamatreasures.com. We respond within a maximum of 15 business days.`,
    },
    {
      title: '8. Supervisory Authority',
      content: `The competent authority for data protection in Panama is the National Authority for Transparency and Access to Information (ANTAI). You may file complaints with ANTAI if you believe your rights have been violated.`,
    },
    {
      title: '9. Security',
      content: `We implement appropriate technical and organizational measures to protect your personal data against unauthorized access, accidental loss or destruction, including SSL/TLS encryption and restricted access to personal data.`,
    },
    {
      title: '10. Cookies',
      content: `We use essential cookies for site functionality, analytical cookies (Google Analytics) and marketing cookies. You can manage your cookie preferences in the consent banner that appears when you first visit our site.`,
    },
  ],
};

const privacySchema = {
  '@context': 'https://schema.org',
  '@type': 'WebPage',
  '@id': 'https://panamatreasures.com/privacy-policy#webpage',
  name: 'Privacy Policy — Panama Treasures',
  description: 'How Panama Treasures collects, uses, and protects your personal data in accordance with Panama Law 81 of 2019.',
  url: 'https://panamatreasures.com/privacy-policy',
  inLanguage: ['es', 'en'],
  isPartOf: { '@id': 'https://panamatreasures.com/#website' },
  publisher: { '@id': 'https://panamatreasures.com/#organization' },
  dateModified: '2026-03-01',
  about: {
    '@type': 'Thing',
    name: 'Panama Personal Data Protection Law 81 of 2019',
  },
  breadcrumb: {
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://panamatreasures.com/' },
      { '@type': 'ListItem', position: 2, name: 'Privacy Policy', item: 'https://panamatreasures.com/privacy-policy' },
    ],
  },
  // The policy's own text, section by section, so the terms are answerable
  // from the graph instead of only from the rendered page.
  hasPart: contentParts(
    'https://panamatreasures.com/privacy-policy#webpage',
    SECTIONS.en.map((section) => ({ name: section.title, text: section.content }))
  ),
};

function PrivacyContent() {
  const { t } = useLanguage();
  const [docLang, setDocLang] = useState<'es' | 'en'>('es');

  const sections = SECTIONS;

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(privacySchema) }}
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
            {t('Política de Privacidad', 'Privacy Policy')}
          </h1>
          <p className="text-offwhite/60 text-xs tracking-wide">
            {t('Última actualización: marzo 2026', 'Last updated: March 2026')}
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
                docLang === 'es' ?'border-navy bg-navy text-gold' :'border-gold/10 text-offwhite/50 hover:border-navy'
              }`}
            >
              Español
            </button>
            <button
              onClick={() => setDocLang('en')}
              className={`text-xs px-4 py-1.5 border transition-colors ${
                docLang === 'en' ?'border-navy bg-navy text-gold' :'border-gold/10 text-offwhite/50 hover:border-navy'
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
            {docLang === 'es' ?'En Panama Treasures nos comprometemos a proteger su privacidad. Esta Política de Privacidad explica cómo recopilamos, usamos y protegemos sus datos personales de conformidad con la Ley 81 de 2019 de la República de Panamá.' :'At Panama Treasures we are committed to protecting your privacy. This Privacy Policy explains how we collect, use and protect your personal data in accordance with Law 81 of 2019 of the Republic of Panama.'}
          </p>
        </div>

        {/* Sections */}
        <div className="space-y-10">
          {sections?.[docLang]?.map((section, i) => (
            <div key={i} className="pb-10 border-b border-gold/10 last:border-b-0">
              <h2 className="font-display text-2xl text-offwhite mb-4">{section?.title}</h2>
              <div className="text-offwhite/60 text-sm leading-relaxed whitespace-pre-line">
                {section?.content}
              </div>
              {/* Special link for ARCO section */}
              {(section?.title?.includes('ARCO') || section?.title?.includes('ARCO')) && (
                <div className="mt-4">
                  <Link
                    href="/arco-rights"
                    className="inline-flex items-center gap-2 text-2xs text-gold tracking-wide uppercase border-b border-gold/30 pb-0.5 hover:border-gold transition-colors"
                  >
                    {docLang === 'es' ? 'Ejercer mis derechos ARCO' : 'Exercise my ARCO rights'}
                    <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                      <path d="M2 6h8M6 2l4 4-4 4" stroke="currentColor" strokeWidth="1.2" />
                    </svg>
                  </Link>
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Footer note */}
        <div className="mt-12 pt-8 border-t border-gold/10">
          <p className="text-2xs text-offwhite/50 tracking-wide">
            {docLang === 'es' ?'Para cualquier consulta sobre esta política, contáctenos en privacidad@panamatreasures.com' :'For any questions about this policy, contact us at privacy@panamatreasures.com'}
          </p>
        </div>
      </div>
      <Footer />
      <CookieBanner />
    </div>
    </>
  );
}

export default function PrivacyPolicy() {
  return (
    <LanguageProvider>
      <PrivacyContent />
    </LanguageProvider>
  );
}