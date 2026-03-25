'use client';
import React, { useState } from 'react';
import { LanguageProvider, useLanguage } from '@/context/LanguageContext';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import WhatsAppFloat from '@/components/WhatsAppFloat';
import CookieBanner from '@/components/CookieBanner';
import AppImage from '@/components/ui/AppImage';

function AboutContent() {
  const { t } = useLanguage();
  const [formData, setFormData] = useState({ name: '', email: '', message: '', consent: false });
  const [submitted, setSubmitted] = useState(false);
  const [errors, setErrors] = useState<{ name?: string; email?: string; message?: string; consent?: string }>({});
  const [touched, setTouched] = useState<{ name?: boolean; email?: boolean; message?: boolean; consent?: boolean }>({});

  const validate = (data: typeof formData) => {
    const errs: typeof errors = {};
    if (!data.name.trim()) errs.name = t('El nombre es obligatorio.', 'Name is required.');
    if (!data.email.trim()) {
      errs.email = t('El correo es obligatorio.', 'Email is required.');
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) {
      errs.email = t('Ingrese un correo válido.', 'Enter a valid email address.');
    }
    if (!data.message.trim()) errs.message = t('El mensaje es obligatorio.', 'Message is required.');
    else if (data.message.trim().length < 10) errs.message = t('El mensaje debe tener al menos 10 caracteres.', 'Message must be at least 10 characters.');
    if (!data.consent) errs.consent = t('Debe aceptar la política de privacidad.', 'You must accept the privacy policy.');
    return errs;
  };

  const handleBlur = (field: keyof typeof touched) => {
    setTouched(prev => ({ ...prev, [field]: true }));
    setErrors(validate(formData));
  };

  const handleChange = (field: keyof typeof formData, value: string | boolean) => {
    const updated = { ...formData, [field]: value };
    setFormData(updated);
    if (touched[field as keyof typeof touched]) {
      setErrors(validate(updated));
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const allTouched = { name: true, email: true, message: true, consent: true };
    setTouched(allTouched);
    const errs = validate(formData);
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;
    console.log('Contact form submission:', formData);
    setSubmitted(true);
  };

  return (
    <div className="page-enter min-h-screen bg-offwhite">
      <Header />

      {/* Page header */}
      <div className="bg-navy pt-36 pb-20 px-6 relative overflow-hidden">
        <div className="grid-overlay-subtle" />
        <div className="max-w-7xl mx-auto relative z-10">
          <div className="flex items-center gap-4 mb-4">
            <div className="gold-line" />
            <p className="text-2xs text-gold tracking-ultra uppercase">
              {t('Nuestra historia', 'Our story')}
            </p>
          </div>
          <h1 className="font-display text-5xl md:text-7xl text-offwhite font-light leading-tight">
            {t('Sobre', 'About')}{' '}
            <span className="italic text-gold-gradient">Panama Treasure</span>
          </h1>
        </div>
      </div>

      {/* Brand story */}
      <section className="py-24 px-6 bg-white">
        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-16 items-center">
          <div>
            <div className="flex items-center gap-4 mb-6">
              <div className="gold-line" />
              <p className="text-2xs text-gold tracking-ultra uppercase">
                {t('Desde 2008', 'Since 2008')}
              </p>
            </div>
            <h2 className="font-display text-4xl md:text-5xl text-navy leading-tight mb-6">
              {t('La relojería como', 'Watchmaking as')}
              <br />
              <span className="italic">{t('arte y patrimonio', 'art and heritage')}</span>
            </h2>
            <div className="space-y-4 text-charcoal-light text-sm leading-relaxed">
              <p>
                {t(
                  'Panama Treasure nació en 2008 de la pasión de su fundador por los relojes de precisión suizos. Lo que comenzó como una colección personal se convirtió en la tienda de referencia para coleccionistas y entusiastas en Ciudad de Panamá.',
                  'Panama Treasure was founded in 2008 from its founder\'s passion for Swiss precision timepieces. What began as a personal collection became the reference store for collectors and enthusiasts in Panama City.'
                )}
              </p>
              <p>
                {t(
                  'Nuestra tienda física en el corazón de la ciudad es el punto de partida de cada transacción. Cada reloj que vendemos pasa por un riguroso proceso de autenticación llevado a cabo por nuestro equipo de expertos certificados.',
                  'Our physical store in the heart of the city is the starting point of every transaction. Every watch we sell goes through a rigorous authentication process carried out by our team of certified experts.'
                )}
              </p>
              <p>
                {t(
                  'Hoy, expandimos nuestra presencia al mercado internacional, llevando la confianza y la experiencia de nuestra tienda panameña a coleccionistas de todo el mundo.',
                  'Today, we expand our presence to the international market, bringing the trust and expertise of our Panamanian store to collectors around the world.'
                )}
              </p>
            </div>
          </div>

          {/* Images */}
          <div className="grid grid-cols-2 gap-4">
            <div className="rounded-organic overflow-hidden aspect-[3/4]">
              <AppImage
                src="https://img.rocket.new/generatedImages/rocket_gen_img_16a8190cf-1774313515321.png"
                alt="Panama Treasure luxury watch showroom storefront"
                fill
                sizes="(max-width: 1024px) 50vw, 25vw"
                className="object-cover" />
              
            </div>
            <div className="flex flex-col gap-4 pt-8">
              <div className="overflow-hidden rounded-[30px] aspect-square">
                <AppImage
                  src="https://img.rocket.new/generatedImages/rocket_gen_img_117bec204-1767542679993.png"
                  alt="Panama Treasure watch authentication process"
                  fill
                  sizes="(max-width: 1024px) 25vw, 15vw"
                  className="object-cover" />
                
              </div>
              <div className="overflow-hidden rounded-[30px] aspect-square">
                <AppImage
                  src="https://img.rocket.new/generatedImages/rocket_gen_img_1217e6d9f-1774313514594.png"
                  alt="Panama Treasure expert team"
                  fill
                  sizes="(max-width: 1024px) 25vw, 15vw"
                  className="object-cover" />
                
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Trust signals */}
      <section className="py-20 px-6 bg-offwhite">
        <div className="max-w-7xl mx-auto">
          <div className="text-center mb-16">
            <h2 className="font-display text-4xl md:text-5xl text-navy">
              {t('Nuestro compromiso', 'Our commitment')}
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {[
            {
              icon:
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.2">
                    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                    <polyline points="9 12 11 14 15 10" />
                  </svg>,

              title: t('Autenticación profesional', 'Professional authentication'),
              desc: t(
                'Cada reloj es examinado por nuestros expertos certificados antes de ser listado. Garantizamos la autenticidad de cada pieza.',
                'Every watch is examined by our certified experts before being listed. We guarantee the authenticity of each piece.'
              )
            },
            {
              icon:
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.2">
                    <path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z" />
                    <polyline points="9 22 9 12 15 12 15 22" />
                  </svg>,

              title: t('Tienda física', 'Physical store'),
              desc: t(
                'Nuestra tienda en Ciudad de Panamá está abierta al público. Puede visitar y ver las piezas en persona antes de comprar.',
                'Our store in Panama City is open to the public. You can visit and see the pieces in person before buying.'
              )
            },
            {
              icon:
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.2">
                    <circle cx="12" cy="12" r="10" />
                    <polyline points="12 6 12 12 16 14" />
                  </svg>,

              title: t('Garantía de satisfacción', 'Satisfaction guarantee'),
              desc: t(
                'Si no está completamente satisfecho con su compra, trabajamos con usted para encontrar una solución. Su confianza es nuestra prioridad.',
                'If you are not completely satisfied with your purchase, we work with you to find a solution. Your trust is our priority.'
              )
            }].
            map((item, i) =>
            <div key={i} className="bg-white p-8 border border-offwhite-dark hover:shadow-luxury transition-shadow duration-500">
                <span className="text-gold mb-5 block">{item.icon}</span>
                <h3 className="font-display text-2xl text-navy mb-3">{item.title}</h3>
                <p className="text-charcoal-muted text-sm leading-relaxed">{item.desc}</p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Map */}
      <section className="py-20 px-6 bg-white">
        <div className="max-w-7xl mx-auto">
          <div className="flex items-center gap-4 mb-10">
            <div className="gold-line" />
            <h2 className="font-display text-3xl text-navy">
              {t('Encuéntranos', 'Find us')}
            </h2>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-10 items-start">
            <div className="lg:col-span-2">
              <div className="map-container rounded-none overflow-hidden border border-offwhite-dark" style={{ paddingBottom: '50%' }}>
                <iframe
                  src="https://maps.google.com/maps?q=Al+lado+de+Repostería+Aida,+Casa.97,+Vía+Belisario+Porras,+Frente+a,+C.+Belén,+Panamá&z=16&output=embed"
                  title="Panama Treasures location — Vía Belisario Porras, Panama City"
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                  className="absolute inset-0 w-full h-full border-0" />
                
              </div>
            </div>
            <div className="space-y-6">
              <div>
                <p className="text-2xs text-gold tracking-ultra uppercase mb-2">
                  {t('Dirección', 'Address')}
                </p>
                <p className="text-charcoal text-sm leading-relaxed">
                  Al lado de Repostería Aida, Casa 97<br />
                  Vía Belisario Porras, C. Belén<br />
                  Ciudad de Panamá, Panamá
                </p>
              </div>
              <div>
                <p className="text-2xs text-gold tracking-ultra uppercase mb-2">
                  {t('Horario', 'Hours')}
                </p>
                <p className="text-charcoal text-sm leading-relaxed">
                  {t('Lunes–Sábado', 'Monday–Saturday')}<br />
                  10:00 – 18:00
                </p>
              </div>
              <div>
                <p className="text-2xs text-gold tracking-ultra uppercase mb-2">
                  {t('Contacto', 'Contact')}
                </p>
                <a
                  href="https://wa.me/50768000000"
                  className="text-charcoal text-sm hover:text-gold transition-colors">
                  
                  +507 6800-0000
                </a>
                <br />
                <a
                  href="mailto:info@panamatreasure.com"
                  className="text-charcoal text-sm hover:text-gold transition-colors">
                  
                  info@panamatreasure.com
                </a>
              </div>
              <a
                href="https://instagram.com/panamatreasure"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 text-2xs text-charcoal-muted tracking-wide uppercase hover:text-gold transition-colors">
                
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <rect x="2" y="2" width="20" height="20" rx="5" />
                  <circle cx="12" cy="12" r="4" />
                  <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
                </svg>
                @panamatreasure
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Contact form */}
      <section className="py-20 px-6 bg-offwhite" id="contact">
        <div className="max-w-2xl mx-auto">
          <div className="text-center mb-12">
            <div className="flex items-center justify-center gap-4 mb-4">
              <div className="gold-line" />
              <p className="text-2xs text-gold tracking-ultra uppercase">
                {t('Escríbenos', 'Write to us')}
              </p>
              <div className="gold-line" style={{ background: 'linear-gradient(to left, var(--gold), transparent)' }} />
            </div>
            <h2 className="font-display text-4xl text-navy">
              {t('Consultas e inquietudes', 'Inquiries')}
            </h2>
          </div>

          {/* WhatsApp primary CTA */}
          <div className="bg-navy p-8 mb-8 text-center">
            <p className="text-offwhite/60 text-sm mb-4">
              {t('Para respuesta inmediata:', 'For immediate response:')}
            </p>
            <a
              href="https://wa.me/50768000000"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-3 bg-[#25D366] text-white px-10 py-4 text-2xs tracking-wide-lg uppercase font-semibold hover:bg-[#1fb55a] transition-colors">
              
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347z" />
                <path d="M12 0C5.373 0 0 5.373 0 12c0 2.127.558 4.126 1.533 5.858L.057 23.985l6.304-1.65A11.94 11.94 0 0012 24c6.627 0 12-5.373 12-12S18.627 0 12 0zm0 21.818a9.818 9.818 0 01-5.032-1.385l-.36-.214-3.742.98 1-3.644-.235-.374A9.818 9.818 0 1112 21.818z" />
              </svg>
              WhatsApp
            </a>
          </div>

          {/* Contact form */}
          {submitted ?
          <div className="bg-white border border-offwhite-dark p-10 text-center">
              <div className="mb-5 flex items-center justify-center">
                <div className="w-16 h-16 rounded-full bg-gold/10 flex items-center justify-center">
                  <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-gold">
                    <circle cx="12" cy="12" r="10" />
                    <polyline points="9 12 11 14 15 10" />
                  </svg>
                </div>
              </div>
              <p className="font-display text-3xl text-navy mb-3">
                {t('Mensaje enviado', 'Message sent')}
              </p>
              <p className="text-charcoal-muted text-sm leading-relaxed max-w-xs mx-auto">
                {t(
                'Nos pondremos en contacto con usted a la brevedad a la dirección de correo proporcionada.',
                'We will be in touch with you shortly at the email address provided.'
              )}
              </p>
              <div className="mt-8 pt-8 border-t border-offwhite-dark">
                <button
                  onClick={() => { setSubmitted(false); setFormData({ name: '', email: '', message: '', consent: false }); setTouched({}); setErrors({}); }}
                  className="text-2xs text-gold tracking-wide uppercase hover:opacity-80 transition-opacity">
                  {t('Enviar otro mensaje', 'Send another message')}
                </button>
              </div>
            </div> :

          <form onSubmit={handleSubmit} noValidate className="bg-white border border-offwhite-dark p-8 space-y-8">
              <div>
                <label className="text-2xs text-charcoal-muted tracking-wide uppercase block mb-2">
                  {t('Nombre completo', 'Full name')} *
                </label>
                <input
                type="text"
                placeholder={t('Su nombre completo', 'Your full name')}
                value={formData.name}
                onChange={(e) => handleChange('name', e.target.value)}
                onBlur={() => handleBlur('name')}
                className={`form-input ${touched.name && errors.name ? 'form-input-error' : touched.name && !errors.name ? 'form-input-valid' : ''}`} />
                {touched.name && errors.name && (
                  <p className="form-error-msg">{errors.name}</p>
                )}
              </div>
              <div>
                <label className="text-2xs text-charcoal-muted tracking-wide uppercase block mb-2">
                  {t('Correo electrónico', 'Email address')} *
                </label>
                <input
                type="email"
                placeholder={t('su@correo.com', 'your@email.com')}
                value={formData.email}
                onChange={(e) => handleChange('email', e.target.value)}
                onBlur={() => handleBlur('email')}
                className={`form-input ${touched.email && errors.email ? 'form-input-error' : touched.email && !errors.email ? 'form-input-valid' : ''}`} />
                {touched.email && errors.email && (
                  <p className="form-error-msg">{errors.email}</p>
                )}
              </div>
              <div>
                <label className="text-2xs text-charcoal-muted tracking-wide uppercase block mb-2">
                  {t('Mensaje', 'Message')} *
                </label>
                <textarea
                placeholder={t('Escriba su mensaje aquí...', 'Write your message here...')}
                rows={4}
                value={formData.message}
                onChange={(e) => handleChange('message', e.target.value)}
                onBlur={() => handleBlur('message')}
                className={`form-input resize-none ${touched.message && errors.message ? 'form-input-error' : touched.message && !errors.message ? 'form-input-valid' : ''}`} />
                {touched.message && errors.message && (
                  <p className="form-error-msg">{errors.message}</p>
                )}
              </div>
              <div>
                <div className="flex items-start gap-3">
                  <input
                  type="checkbox"
                  id="consent"
                  checked={formData.consent}
                  onChange={(e) => handleChange('consent', e.target.checked)}
                  onBlur={() => handleBlur('consent')}
                  className="mt-1 accent-gold" />
                
                  <label htmlFor="consent" className="text-xs text-charcoal-muted leading-relaxed">
                    {t(
                    'Acepto la ',
                    'I accept the '
                  )}
                    <a href="/privacy-policy" className="text-gold underline underline-offset-2 hover:opacity-80">
                      {t('Política de Privacidad', 'Privacy Policy')}
                    </a>
                  </label>
                </div>
                {touched.consent && errors.consent && (
                  <p className="form-error-msg mt-1">{errors.consent}</p>
                )}
              </div>
              <button type="submit" className="btn-primary w-full">
                {t('Enviar mensaje', 'Send message')}
              </button>
            </form>
          }
        </div>
      </section>

      <Footer />
      <WhatsAppFloat />
      <CookieBanner />
    </div>);

}

export default function About() {
  return (
    <LanguageProvider>
      <AboutContent />
    </LanguageProvider>);

}