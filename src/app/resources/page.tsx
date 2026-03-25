'use client';
import React, { useState } from 'react';

import { LanguageProvider, useLanguage } from '@/context/LanguageContext';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import WhatsAppFloat from '@/components/WhatsAppFloat';
import CookieBanner from '@/components/CookieBanner';

const EducationIcon = () => (
  <svg width="28" height="28" viewBox="0 0 24 24" fill="currentColor" className="text-gold/60">
    <path d="M12 3L1 9l11 6 9-4.91V17h2V9L12 3zM5 13.18v4L12 21l7-3.82v-4L12 17l-7-3.82z"/>
  </svg>
);

const EventIcon = () => (
  <svg width="28" height="28" viewBox="0 0 24 24" fill="currentColor" className="text-gold/60">
    <path d="M17 12h-5v5h5v-5zM16 1v2H8V1H6v2H5c-1.11 0-1.99.9-1.99 2L3 19c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2h-1V1h-2zm3 18H5V8h14v11z"/>
  </svg>
);

const MarketIcon = () => (
  <svg width="28" height="28" viewBox="0 0 24 24" fill="currentColor" className="text-gold/60">
    <path d="M3.5 18.49l6-6.01 4 4L22 6.92l-1.41-1.41-7.09 7.97-4-4L2 16.99l1.5 1.5z"/>
  </svg>
);

const NewsIcon = () => (
  <svg width="28" height="28" viewBox="0 0 24 24" fill="currentColor" className="text-gold/60">
    <path d="M20 3H4v10c0 2.21 1.79 4 4 4h6c2.21 0 4-1.79 4-4v-3h2c1.11 0 2-.89 2-2V5c0-1.11-.89-2-2-2zm0 5h-2V5h2v3zM4 19h16v2H4v-2z"/>
  </svg>
);

const educationalContent = [
  {
    titleEs: 'Guía del Comprador de Relojes de Lujo',
    titleEn: 'Luxury Watch Buyer\'s Guide',
    descEs: 'Todo lo que necesita saber antes de adquirir su primer reloj de lujo: autenticación, documentación, referencias clave y cómo evaluar el valor de mercado.',
    descEn: 'Everything you need to know before acquiring your first luxury watch: authentication, documentation, key references, and how to evaluate market value.',
    tagEs: 'Guía', tagEn: 'Guide',
  },
  {
    titleEs: 'Metales Preciosos: Oro, Plata y Platino',
    titleEn: 'Precious Metals: Gold, Silver & Platinum',
    descEs: 'Comprenda las diferencias entre los metales preciosos, cómo se valoran, los estándares de pureza y las mejores estrategias para comprar o vender.',
    descEn: 'Understand the differences between precious metals, how they are valued, purity standards, and the best strategies for buying or selling.',
    tagEs: 'Educación', tagEn: 'Education',
  },
  {
    titleEs: 'Artículos de Colección: Qué Hace Valioso a un Objeto',
    titleEn: 'Collectors\' Items: What Makes an Object Valuable',
    descEs: 'Desde monedas antiguas hasta joyería de época — aprenda a identificar piezas con potencial de revalorización y cómo proteger su inversión.',
    descEn: 'From antique coins to vintage jewelry — learn to identify pieces with appreciation potential and how to protect your investment.',
    tagEs: 'Coleccionismo', tagEn: 'Collecting',
  },
  {
    titleEs: 'Informe de Mercado: Relojes de Colección 2026',
    titleEn: 'Market Report: Collectors\' Watches 2026',
    descEs: 'Descargue nuestro informe exclusivo sobre las tendencias del mercado de relojes de colección, las referencias más buscadas y las proyecciones para 2026.',
    descEn: 'Download our exclusive report on collectors\' watch market trends, the most sought-after references, and projections for 2026.',
    tagEs: 'Descarga gratuita', tagEn: 'Free download',
    highlight: true,
  },
];

const events = [
  {
    dateEs: 'Próximamente', dateEn: 'Coming soon',
    titleEs: 'Noche de Coleccionistas — Ciudad de Panamá',
    titleEn: 'Collectors\' Evening — Panama City',
    descEs: 'Una velada exclusiva para coleccionistas y entusiastas. Exhibición de piezas raras, tasaciones en vivo y networking con expertos del sector.',
    descEn: 'An exclusive evening for collectors and enthusiasts. Exhibition of rare pieces, live appraisals, and networking with industry experts.',
    typeEs: 'Evento presencial', typeEn: 'In-person event',
  },
  {
    dateEs: 'Próximamente', dateEn: 'Coming soon',
    titleEs: 'Webinar: Invertir en Relojes de Lujo',
    titleEn: 'Webinar: Investing in Luxury Watches',
    descEs: 'Sesión virtual con nuestros expertos sobre cómo construir una cartera de relojes de lujo como activo de inversión alternativo.',
    descEn: 'Virtual session with our experts on how to build a luxury watch portfolio as an alternative investment asset.',
    typeEs: 'Webinar', typeEn: 'Webinar',
  },
  {
    dateEs: 'Próximamente', dateEn: 'Coming soon',
    titleEs: 'Feria Internacional de Joyería y Relojes',
    titleEn: 'International Jewelry & Watch Fair',
    descEs: 'Panama Treasures estará presente en la próxima feria internacional. Visítenos en nuestro stand para conocer las últimas adquisiciones.',
    descEn: 'Panama Treasures will be present at the upcoming international fair. Visit us at our booth to discover the latest acquisitions.',
    typeEs: 'Feria', typeEn: 'Fair',
  },
];

const marketUpdates = [
  {
    titleEs: 'El Oro Alcanza Máximos Históricos en 2026',
    titleEn: 'Gold Reaches Historic Highs in 2026',
    descEs: 'El precio del oro supera los $3,000 USD por onza troy, impulsado por la incertidumbre geopolítica y la demanda de activos refugio.',
    descEn: 'Gold price surpasses $3,000 USD per troy ounce, driven by geopolitical uncertainty and safe-haven asset demand.',
    dateEs: 'Marzo 2026', dateEn: 'March 2026',
  },
  {
    titleEs: 'Rolex Daytona: Demanda Récord en el Mercado Secundario',
    titleEn: 'Rolex Daytona: Record Demand in Secondary Market',
    descEs: 'Las referencias clásicas del Daytona continúan apreciándose. Los modelos de acero inoxidable alcanzan primas del 200% sobre el precio de lista.',
    descEn: 'Classic Daytona references continue to appreciate. Stainless steel models reach premiums of 200% over list price.',
    dateEs: 'Febrero 2026', dateEn: 'February 2026',
  },
  {
    titleEs: 'Plata: Oportunidad de Inversión Subestimada',
    titleEn: 'Silver: Undervalued Investment Opportunity',
    descEs: 'Analistas señalan a la plata como uno de los metales preciosos con mayor potencial de revalorización en el corto y mediano plazo.',
    descEn: 'Analysts point to silver as one of the precious metals with the greatest appreciation potential in the short and medium term.',
    dateEs: 'Enero 2026', dateEn: 'January 2026',
  },
];

const news = [
  {
    titleEs: 'Panama Treasures Abre sus Puertas en Ciudad de Panamá',
    titleEn: 'Panama Treasures Opens its Doors in Panama City',
    descEs: 'La nueva boutique de coleccionistas y guardianes del tesoro ya está disponible para recibir a coleccionistas, inversores y entusiastas en el corazón de la ciudad.',
    descEn: 'The new collectors\' boutique and treasure keepers is now open to receive collectors, investors, and enthusiasts in the heart of the city.',
    dateEs: 'Enero 2026', dateEn: 'January 2026',
    tagEs: 'Apertura', tagEn: 'Opening',
  },
  {
    titleEs: 'Lanzamiento del Informe de Mercado de Relojes 2026',
    titleEn: 'Launch of the 2026 Watch Market Report',
    descEs: 'Publicamos nuestro primer informe exclusivo sobre el mercado de relojes de colección, disponible para descarga gratuita.',
    descEn: 'We publish our first exclusive report on the collectors\' watch market, available for free download.',
    dateEs: 'Febrero 2026', dateEn: 'February 2026',
    tagEs: 'Publicación', tagEn: 'Publication',
  },
  {
    titleEs: 'Alianza con Expertos Internacionales de Autenticación',
    titleEn: 'Partnership with International Authentication Experts',
    descEs: 'Panama Treasures establece alianzas con laboratorios de autenticación certificados en Europa y Asia para garantizar los más altos estándares.',
    descEn: 'Panama Treasures establishes partnerships with certified authentication laboratories in Europe and Asia to guarantee the highest standards.',
    dateEs: 'Marzo 2026', dateEn: 'March 2026',
    tagEs: 'Alianza', tagEn: 'Partnership',
  },
];

type Tab = 'education' | 'events' | 'market' | 'news';

function ResourcesContent() {
  const { t } = useLanguage();
  const [activeTab, setActiveTab] = useState<Tab>('education');

  const tabs: { id: Tab; labelEs: string; labelEn: string; icon: React.ReactNode }[] = [
    { id: 'education', labelEs: 'Contenido Educativo', labelEn: 'Educational Content', icon: <EducationIcon /> },
    { id: 'events', labelEs: 'Eventos', labelEn: 'Networking Events', icon: <EventIcon /> },
    { id: 'market', labelEs: 'Mercado', labelEn: 'Market Updates', icon: <MarketIcon /> },
    { id: 'news', labelEs: 'Noticias', labelEn: 'News', icon: <NewsIcon /> },
  ];

  return (
    <div className="page-enter min-h-screen bg-black">
      <Header />

      {/* Page header */}
      <div className="pt-40 pb-28 px-6">
        <div className="max-w-7xl mx-auto">
          <p className="text-2xs text-gold tracking-ultra uppercase mb-6">
            {t('Panama Treasures', 'Panama Treasures')}
          </p>
          <h1 className="font-display text-6xl md:text-8xl text-white font-light leading-none">
            {t('Recursos', 'Resources')}{' '}
            <span className="italic" style={{ color: '#C9A84C' }}>{t('& Conocimiento', '& Knowledge')}</span>
          </h1>
          <div className="w-16 h-px bg-gold mt-8 mb-8" />
          <p className="text-white/40 text-sm max-w-xl leading-relaxed font-light">
            {t(
              'Educación, eventos, actualizaciones del mercado y noticias para coleccionistas e inversores en metales preciosos, joyería y relojes de lujo.',
              'Education, events, market updates, and news for collectors and investors in precious metals, jewelry, and luxury watches.'
            )}
          </p>
        </div>
      </div>

      {/* Tab Navigation */}
      <section className="border-t border-white/5 px-6">
        <div className="max-w-7xl mx-auto">
          <div className="flex flex-wrap gap-0 border-b border-white/10">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-3 px-8 py-5 text-2xs tracking-wide uppercase transition-all duration-300 border-b-2 -mb-px ${
                  activeTab === tab.id
                    ? 'border-gold text-gold' :'border-transparent text-white/30 hover:text-white/60'
                }`}
              >
                <span className={activeTab === tab.id ? 'opacity-100' : 'opacity-40'}>{tab.icon}</span>
                {t(tab.labelEs, tab.labelEn)}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Tab Content */}
      <section className="py-20 px-6">
        <div className="max-w-7xl mx-auto">

          {/* Educational Content */}
          {activeTab === 'education' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-px bg-white/5">
              {educationalContent.map((item, i) => (
                <div
                  key={i}
                  className={`p-10 hover:bg-white/[0.03] transition-all duration-500 group cursor-pointer ${
                    item.highlight ? 'bg-[#0d0b07]' : 'bg-black'
                  }`}
                >
                  <div className="flex items-start justify-between mb-6">
                    <span className={`text-2xs tracking-wide uppercase px-3 py-1 border ${
                      item.highlight
                        ? 'border-gold/40 text-gold' :'border-white/10 text-white/30'
                    }`}>
                      {t(item.tagEs, item.tagEn)}
                    </span>
                    {item.highlight && (
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" className="text-gold/60 mt-1">
                        <path d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z"/>
                      </svg>
                    )}
                  </div>
                  <h3 className="font-display text-xl text-white mb-4 font-light group-hover:text-gold transition-colors duration-300">
                    {t(item.titleEs, item.titleEn)}
                  </h3>
                  <p className="text-white/40 text-sm leading-relaxed font-light">
                    {t(item.descEs, item.descEn)}
                  </p>
                  <div className="mt-8 flex items-center gap-2 text-2xs text-gold/60 tracking-wide uppercase group-hover:text-gold transition-colors">
                    <span>{item.highlight ? t('Descargar', 'Download') : t('Leer más', 'Read more')}</span>
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <line x1="5" y1="12" x2="19" y2="12" />
                      <polyline points="12 5 19 12 12 19" />
                    </svg>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Events */}
          {activeTab === 'events' && (
            <div className="space-y-px bg-white/5">
              {events.map((event, i) => (
                <div key={i} className="bg-black p-10 hover:bg-white/[0.03] transition-all duration-500 group">
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-8 items-start">
                    <div>
                      <p className="text-2xs text-gold tracking-wide uppercase mb-2">{t(event.dateEs, event.dateEn)}</p>
                      <span className="text-2xs border border-white/10 text-white/30 px-3 py-1 tracking-wide uppercase">
                        {t(event.typeEs, event.typeEn)}
                      </span>
                    </div>
                    <div className="md:col-span-3">
                      <h3 className="font-display text-2xl text-white mb-4 font-light group-hover:text-gold transition-colors duration-300">
                        {t(event.titleEs, event.titleEn)}
                      </h3>
                      <p className="text-white/40 text-sm leading-relaxed font-light mb-6">
                        {t(event.descEs, event.descEn)}
                      </p>
                      <button className="text-2xs text-gold/60 tracking-wide uppercase hover:text-gold transition-colors flex items-center gap-2">
                        {t('Registrarse', 'Register')}
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <line x1="5" y1="12" x2="19" y2="12" />
                          <polyline points="12 5 19 12 12 19" />
                        </svg>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Market Updates */}
          {activeTab === 'market' && (
            <div className="space-y-px bg-white/5">
              {marketUpdates.map((update, i) => (
                <div key={i} className="bg-black p-10 hover:bg-white/[0.03] transition-all duration-500 group">
                  <div className="flex items-start justify-between mb-4">
                    <p className="text-2xs text-gold/60 tracking-wide uppercase">{t(update.dateEs, update.dateEn)}</p>
                    <MarketIcon />
                  </div>
                  <h3 className="font-display text-2xl text-white mb-4 font-light group-hover:text-gold transition-colors duration-300">
                    {t(update.titleEs, update.titleEn)}
                  </h3>
                  <p className="text-white/40 text-sm leading-relaxed font-light">
                    {t(update.descEs, update.descEn)}
                  </p>
                </div>
              ))}
            </div>
          )}

          {/* News */}
          {activeTab === 'news' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-px bg-white/5">
              {news.map((item, i) => (
                <div key={i} className="bg-black p-10 hover:bg-white/[0.03] transition-all duration-500 group cursor-pointer">
                  <div className="flex items-start justify-between mb-6">
                    <span className="text-2xs border border-white/10 text-white/30 px-3 py-1 tracking-wide uppercase">
                      {t(item.tagEs, item.tagEn)}
                    </span>
                    <p className="text-2xs text-gold/40 tracking-wide">{t(item.dateEs, item.dateEn)}</p>
                  </div>
                  <h3 className="font-display text-xl text-white mb-4 font-light group-hover:text-gold transition-colors duration-300">
                    {t(item.titleEs, item.titleEn)}
                  </h3>
                  <p className="text-white/40 text-sm leading-relaxed font-light">
                    {t(item.descEs, item.descEn)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Newsletter CTA */}
      <section className="py-28 px-6 border-t border-white/5">
        <div className="max-w-3xl mx-auto text-center">
          <p className="text-2xs text-gold tracking-ultra uppercase mb-8">
            {t('Manténgase informado', 'Stay informed')}
          </p>
          <h2 className="font-display text-5xl md:text-6xl text-white font-light mb-8 leading-none">
            {t('Reciba nuestras', 'Receive our')}{' '}
            <span className="italic" style={{ color: '#C9A84C' }}>{t('actualizaciones', 'updates')}</span>
          </h2>
          <div className="w-12 h-px bg-gold mx-auto mb-10" />
          <p className="text-white/40 text-sm leading-relaxed mb-14 max-w-md mx-auto font-light">
            {t(
              'Suscríbase para recibir informes de mercado, invitaciones a eventos exclusivos y las últimas noticias del mundo de los coleccionistas.',
              'Subscribe to receive market reports, invitations to exclusive events, and the latest news from the world of collectors.'
            )}
          </p>
          <div className="flex flex-col sm:flex-row gap-0 max-w-md mx-auto">
            <input
              type="email"
              placeholder={t('su@correo.com', 'your@email.com')}
              className="flex-1 bg-transparent border border-white/10 px-5 py-4 text-sm text-white placeholder-white/20 outline-none focus:border-gold/40 transition-colors"
            />
            <button className="bg-gold text-black px-8 py-4 text-2xs tracking-ultra uppercase font-semibold hover:bg-gold/90 transition-colors whitespace-nowrap">
              {t('Suscribirse', 'Subscribe')}
            </button>
          </div>
        </div>
      </section>

      <Footer />
      <WhatsAppFloat message={t('Hola, me gustaría recibir más información sobre sus recursos y eventos.', 'Hello, I would like to receive more information about your resources and events.')} />
      <CookieBanner />
    </div>
  );
}

export default function ResourcesPage() {
  return (
    <LanguageProvider>
      <ResourcesContent />
    </LanguageProvider>
  );
}
