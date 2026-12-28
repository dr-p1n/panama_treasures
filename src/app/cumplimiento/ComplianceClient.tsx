'use client';
import React, { useState } from 'react';
import { LanguageProvider, useLanguage } from '@/context/LanguageContext';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import CookieBanner from '@/components/CookieBanner';

// DRAFT TEXT: every sentence awaits the shop's compliance review before it is published.
const SECTIONS = {
  es: [
    {
      title: '1. Alcance',
      content: `Panama Treasures comercializa metales preciosos, joyería, piedras preciosas, relojes y monedas. La comercialización de metales y piedras preciosas es una actividad de sujeto obligado no financiero, supervisada en Panamá por la Superintendencia de Sujetos no Financieros. Esta política aplica a clientes, proveedores, personal y colaboradores.`,
    },
    {
      title: '2. Marco Legal',
      content: `• Ley 23 de 2015, de prevención del blanqueo de capitales, el financiamiento del terrorismo y el financiamiento de la proliferación de armas de destrucción masiva, con sus modificaciones y reglamentos.\n• Ley 124 de 2020, que crea la Superintendencia de Sujetos no Financieros.\n• Ley 81 de 2019, de protección de datos personales.`,
    },
    {
      title: '3. Conozca a su Cliente',
      content: `Antes o durante una operación podemos pedir identificación, datos de contacto, actividad u ocupación y el origen de los fondos o de la pieza. En el caso de empresas, también sus documentos de constitución y sus beneficiarios finales. La revisión es mayor cuando el riesgo de la operación lo amerita.`,
    },
    {
      title: '4. Compra de Piezas a Particulares',
      content: `Quien nos vende una pieza debe identificarse y declarar que es suya y de procedencia lícita. Podemos pedir facturas, certificados u otro respaldo.`,
    },
    {
      title: '5. Operaciones que No Realizamos',
      content: `Podemos rechazar o suspender una operación cuando no se entregue la información solicitada, cuando los datos no puedan verificarse o cuando existan señales de actividad ilícita.`,
    },
    {
      title: '6. Reportes a las Autoridades',
      content: `Entregamos a la Unidad de Análisis Financiero (UAF) los reportes que exige la ley, incluidos los de operaciones sospechosas, y atendemos los requerimientos de las autoridades competentes. La ley nos impide informar a una persona que se ha presentado un reporte sobre ella.`,
    },
    {
      title: '7. Conservación de Registros',
      content: `Conservamos los documentos de identificación y de las operaciones por el plazo que exige la ley, como mínimo cinco (5) años.`,
    },
    {
      title: '8. Datos Personales',
      content: `Los datos recabados para cumplir estas obligaciones se tratan conforme a la Ley 81 de 2019 y a nuestra Política de Privacidad. Algunos derechos pueden estar limitados mientras exista la obligación legal de conservarlos.`,
    },
    {
      title: '9. Contacto',
      content: `Consultas sobre esta política:\n• Correo: info@panamatreasures.com\n• WhatsApp: +507 6731-3004`,
    },
  ],
  en: [
    {
      title: '1. Scope',
      content: `Panama Treasures trades in precious metals, jewelry, gemstones, watches and coins. Trading precious metals and stones is a non-financial regulated activity, supervised in Panama by the Superintendency of Non-Financial Subjects (Superintendencia de Sujetos no Financieros). This policy applies to customers, suppliers, staff and collaborators.`,
    },
    {
      title: '2. Legal Framework',
      content: `• Law 23 of 2015, on the prevention of money laundering, terrorist financing and the financing of the proliferation of weapons of mass destruction, as amended and regulated.\n• Law 124 of 2020, which creates the Superintendency of Non-Financial Subjects.\n• Law 81 of 2019, on personal data protection.`,
    },
    {
      title: '3. Know Your Customer',
      content: `Before or during a transaction we may ask for identification, contact details, occupation and the source of funds or of the piece. For companies, also incorporation documents and beneficial owners. Review is deeper when the risk of the transaction calls for it.`,
    },
    {
      title: '4. Buying Pieces from Individuals',
      content: `Anyone selling us a piece must identify themselves and declare that it is theirs and lawfully obtained. We may ask for invoices, certificates or other proof.`,
    },
    {
      title: '5. Transactions We Do Not Carry Out',
      content: `We may refuse or suspend a transaction when the requested information is not provided, when details cannot be verified or when there are signs of unlawful activity.`,
    },
    {
      title: '6. Reports to the Authorities',
      content: `We file the reports the law requires with the Financial Analysis Unit (UAF), including suspicious transaction reports, and answer requests from competent authorities. The law does not allow us to tell a person that a report has been filed about them.`,
    },
    {
      title: '7. Record Keeping',
      content: `We keep identification and transaction records for the period the law requires, at least five (5) years.`,
    },
    {
      title: '8. Personal Data',
      content: `Data collected to meet these duties is handled under Law 81 of 2019 and our Privacy Policy. Some rights may be limited while the legal duty to keep the data applies.`,
    },
    {
      title: '9. Contact',
      content: `Questions about this policy:\n• Email: info@panamatreasures.com\n• WhatsApp: +507 6731-3004`,
    },
  ],
};

function ComplianceContent() {
  const { t } = useLanguage();
  const [docLang, setDocLang] = useState<'es' | 'en'>('es');

  const sections = SECTIONS;

  return (
    <>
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
              {t('Política de Cumplimiento y Prevención', 'Compliance and Prevention Policy')}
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
                ? 'Esta política describe cómo Panama Treasures previene el blanqueo de capitales, el financiamiento del terrorismo y el financiamiento de la proliferación de armas de destrucción masiva.'
                : 'This policy describes how Panama Treasures prevents money laundering, terrorist financing and the financing of the proliferation of weapons of mass destruction.'}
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

export default function ComplianceClient() {
  return (
    <LanguageProvider>
      <ComplianceContent />
    </LanguageProvider>
  );
}
