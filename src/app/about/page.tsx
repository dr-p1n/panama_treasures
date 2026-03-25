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
    <div className="page-enter min-h-screen bg-black">
      <Header />

      {/* Page header */}
      <div className="pt-40 pb-28 px-6">
        <div className="max-w-7xl mx-auto">
          <p className="text-2xs text-gold tracking-ultra uppercase mb-6">
            {t('Nuestra historia', 'Our story')}
          </p>
          <h1 className="font-display text-6xl md:text-8xl text-white font-light leading-none">
            {t('Sobre', 'About')}{' '}
            <span className="italic" style={{ color: '#C9A84C' }}>Panama Treasures</span>
          </h1>
          <div className="w-16 h-px bg-gold mt-8" />
        </div>
      </div>

      {/* Brand story */}
      <section className="py-24 px-6 border-t border-white/5">
        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-20 items-center">
          <div>
            <p className="text-2xs text-gold tracking-ultra uppercase mb-8">
              {t('Desde 2026', 'Since 2026')}
            </p>
            <h2 className="font-display text-4xl md:text-5xl text-white leading-tight mb-10">
              {t('Una boutique de', 'A collectors\'')}{' '}
              <br />
              <span className="italic text-white/60">{t('coleccionistas y guardianes del tesoro', 'boutique & treasure keepers')}</span>
            </h2>
            <div className="space-y-6 text-white/40 text-sm leading-relaxed font-light">
              <p>
                {t(
                  'Panama Treasures nació en 2026 como una boutique de coleccionistas y guardianes del tesoro en el corazón de Ciudad de Panamá. Nos especializamos en metales preciosos, joyería fina, artículos de colección y relojes de lujo — no somos fabricantes, somos curadores.',
                  'Panama Treasures was founded in 2026 as a collectors\' boutique and treasure keepers in the heart of Panama City. We specialize in precious metals, fine jewelry, collectors\' items, and luxury watches — we are not manufacturers, we are curators.'
                )}
              </p>
              <p>
                {t(
                  'Nuestra tienda física es el punto de encuentro para coleccionistas, inversores y entusiastas que buscan piezas auténticas y de valor patrimonial. Cada artículo que adquirimos o vendemos pasa por un riguroso proceso de autenticación y valoración llevado a cabo por nuestro equipo de expertos.',
                  'Our physical store is the meeting point for collectors, investors, and enthusiasts seeking authentic pieces of heritage value. Every item we acquire or sell goes through a rigorous authentication and valuation process carried out by our team of experts.'
                )}
              </p>
              <p>
                {t(
                  'Hoy expandimos nuestra presencia al mercado internacional, llevando la confianza y la experiencia de nuestra boutique panameña a coleccionistas de todo el mundo.',
                  'Today we expand our presence to the international market, bringing the trust and expertise of our Panamanian boutique to collectors around the world.'
                )}
              </p>
            </div>
          </div>

          {/* Images */}
          <div className="grid grid-cols-2 gap-4">
            <div className="overflow-hidden aspect-[3/4]">
              <AppImage
                src="https://img.rocket.new/generatedImages/rocket_gen_img_16a8190cf-1774313515321.png"
                alt="Panama Treasure luxury watch showroom storefront"
                fill
                sizes="(max-width: 1024px) 50vw, 25vw"
                className="object-cover opacity-80" />
              
            </div>
            <div className="flex flex-col gap-4 pt-8">
              <div className="overflow-hidden aspect-square">
                <AppImage
                  src="https://img.rocket.new/generatedImages/rocket_gen_img_117bec204-1767542679993.png"
                  alt="Panama Treasure watch authentication process"
                  fill
                  sizes="(max-width: 1024px) 25vw, 15vw"
                  className="object-cover opacity-80" />
                
              </div>
              <div className="overflow-hidden aspect-square">
                <AppImage
                  src="https://img.rocket.new/generatedImages/rocket_gen_img_1217e6d9f-1774313514594.png"
                  alt="Panama Treasure expert team"
                  fill
                  sizes="(max-width: 1024px) 25vw, 15vw"
                  className="object-cover opacity-80" />
                
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Trust signals */}
      <section className="py-28 px-6 border-t border-white/5">
        <div className="max-w-7xl mx-auto">
          <div className="mb-20">
            <p className="text-2xs text-gold tracking-ultra uppercase mb-6">{t('Nuestro compromiso', 'Our commitment')}</p>
            <h2 className="font-display text-5xl md:text-6xl text-white font-light leading-none">
              {t('Por qué elegirnos', 'Why choose us')}
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-px bg-white/5">
            {[
            {
              num: '01',
              title: t('Autenticación profesional', 'Professional authentication'),
              desc: t(
                'Cada reloj es examinado por nuestros expertos certificados antes de ser listado. Garantizamos la autenticidad de cada pieza.',
                'Every watch is examined by our certified experts before being listed. We guarantee the authenticity of each piece.'
              )
            },
            {
              num: '02',
              title: t('Tienda física', 'Physical store'),
              desc: t(
                'Nuestra tienda en Ciudad de Panamá está abierta al público. Puede visitar y ver las piezas en persona antes de comprar.',
                'Our store in Panama City is open to the public. You can visit and see the pieces in person before buying.'
              )
            },
            {
              num: '03',
              title: t('Garantía de satisfacción', 'Satisfaction guarantee'),
              desc: t(
                'Si no está completamente satisfecho con su compra, trabajamos con usted para encontrar una solución. Su confianza es nuestra prioridad.',
                'If you are not completely satisfied with your purchase, we work with you to find a solution. Your trust is our priority.'
              )
            }].
            map((item, i) =>
            <div key={i} className="bg-black p-10 hover:bg-white/[0.03] transition-all duration-500 group">
                <p className="text-gold/30 font-display text-3xl mb-8 font-light">{item.num}</p>
                <h3 className="font-display text-xl text-white mb-4 font-light group-hover:text-gold transition-colors duration-300">{item.title}</h3>
                <p className="text-white/40 text-sm leading-relaxed font-light">{item.desc}</p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Map */}
      <section className="py-24 px-6 border-t border-white/5">
        <div className="max-w-7xl mx-auto">
          <p className="text-2xs text-gold tracking-ultra uppercase mb-8">
            {t('Encuéntranos', 'Find us')}
          </p>
          <h2 className="font-display text-4xl text-white font-light mb-14">
            {t('Visítenos', 'Visit us')}
          </h2>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-12 items-start">
            <div className="lg:col-span-2">
              <div className="map-container overflow-hidden border border-white/10" style={{ paddingBottom: '50%' }}>
                <iframe
                  src="https://maps.google.com/maps?q=Al+lado+de+Repostería+Aida,+Casa.97,+Vía+Belisario+Porras,+Frente+a,+C.+Belén,+Panamá&z=16&output=embed"
                  title="Panama Treasures location — Vía Belisario Porras, Panama City"
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                  className="absolute inset-0 w-full h-full border-0" />
                
              </div>
            </div>
            <div className="space-y-8">
              <div>
                <p className="text-2xs text-gold tracking-ultra uppercase mb-3">
                  {t('Dirección', 'Address')}
                </p>
                <p className="text-white/50 text-sm leading-relaxed font-light">
                  Al lado de Repostería Aida, Casa 97<br />
                  Vía Belisario Porras, C. Belén<br />
                  Ciudad de Panamá, Panamá
                </p>
              </div>
              <div>
                <p className="text-2xs text-gold tracking-ultra uppercase mb-3">
                  {t('Horario', 'Hours')}
                </p>
                <p className="text-white/50 text-sm leading-relaxed font-light">
                  {t('Lunes–Sábado', 'Monday–Saturday')}<br />
                  10:00 – 18:00
                </p>
              </div>
              <div>
                <p className="text-2xs text-gold tracking-ultra uppercase mb-3">
                  {t('Contacto', 'Contact')}
                </p>
                <a href="https://wa.me/50768000000" className="text-white/50 text-sm hover:text-gold transition-colors font-light block">
                  +507 6800-0000
                </a>
                <br />
                <a href="mailto:info@panamatreasure.com" className="text-white/50 text-sm hover:text-gold transition-colors font-light block mt-1">
                  info@panamatreasure.com
                </a>
              </div>
              <a
                href="https://instagram.com/panamatreasure"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 text-2xs text-white/30 tracking-wide uppercase hover:text-gold transition-colors">
                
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
      <section className="py-28 px-6 border-t border-white/5" id="contact">
        <div className="max-w-2xl mx-auto">
          <div className="text-center mb-16">
            <p className="text-2xs text-gold tracking-ultra uppercase mb-6">
              {t('Escríbenos', 'Write to us')}
            </p>
            <h2 className="font-display text-5xl text-white font-light leading-none">
              {t('Consultas e inquietudes', 'Inquiries')}
            </h2>
            <div className="w-12 h-px bg-gold mx-auto mt-8" />
          </div>

          {/* WhatsApp primary CTA */}
          <div className="border border-white/10 p-10 mb-10 text-center">
            <p className="text-white/30 text-sm mb-6 font-light">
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
          <div className="border border-white/10 p-12 text-center">
              <div className="mb-6 flex items-center justify-center">
                <div className="w-16 h-16 border border-gold/30 flex items-center justify-center">
                  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-gold">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                </div>
              </div>
              <p className="font-display text-3xl text-white mb-3 font-light">
                {t('Mensaje enviado', 'Message sent')}
              </p>
              <p className="text-white/40 text-sm leading-relaxed max-w-xs mx-auto font-light">
                {t(
                'Nos pondremos en contacto con usted a la brevedad a la dirección de correo proporcionada.',
                'We will be in touch with you shortly at the email address provided.'
              )}
              </p>
              <div className="mt-10 pt-8 border-t border-white/10">
                <button
                  onClick={() => { setSubmitted(false); setFormData({ name: '', email: '', message: '', consent: false }); setTouched({}); setErrors({}); }}
                  className="text-2xs text-gold tracking-wide uppercase hover:opacity-70 transition-opacity">
                  {t('Enviar otro mensaje', 'Send another message')}
                </button>
              </div>
            </div> :

          <form onSubmit={handleSubmit} noValidate className="border border-white/10 p-10 space-y-8">
              <div>
                <label className="text-2xs text-white/30 tracking-wide uppercase block mb-3">
                  {t('Nombre completo', 'Full name')} *
                </label>
                <input
                type="text"
                placeholder={t('Su nombre completo', 'Your full name')}
                value={formData.name}
                onChange={(e) => handleChange('name', e.target.value)}
                onBlur={() => handleBlur('name')}
                className={`w-full bg-transparent border px-4 py-3 text-sm text-white placeholder-white/20 outline-none transition-colors duration-200 ${touched.name && errors.name ? 'border-red-500/50' : touched.name && !errors.name ? 'border-gold/50' : 'border-white/10 focus:border-white/30'}`} />
                {touched.name && errors.name && (
                  <p className="text-red-400/70 text-xs mt-2">{errors.name}</p>
                )}
              </div>
              <div>
                <label className="text-2xs text-white/30 tracking-wide uppercase block mb-3">
                  {t('Correo electrónico', 'Email address')} *
                </label>
                <input
                type="email"
                placeholder={t('su@correo.com', 'your@email.com')}
                value={formData.email}
                onChange={(e) => handleChange('email', e.target.value)}
                onBlur={() => handleBlur('email')}
                className={`w-full bg-transparent border px-4 py-3 text-sm text-white placeholder-white/20 outline-none transition-colors duration-200 ${touched.email && errors.email ? 'border-red-500/50' : touched.email && !errors.email ? 'border-gold/50' : 'border-white/10 focus:border-white/30'}`} />
                {touched.email && errors.email && (
                  <p className="text-red-400/70 text-xs mt-2">{errors.email}</p>
                )}
              </div>
              <div>
                <label className="text-2xs text-white/30 tracking-wide uppercase block mb-3">
                  {t('Mensaje', 'Message')} *
                </label>
                <textarea
                placeholder={t('Escriba su mensaje aquí...', 'Write your message here...')}
                rows={5}
                value={formData.message}
                onChange={(e) => handleChange('message', e.target.value)}
                onBlur={() => handleBlur('message')}
                className={`w-full bg-transparent border px-4 py-3 text-sm text-white placeholder-white/20 outline-none transition-colors duration-200 resize-none ${touched.message && errors.message ? 'border-red-500/50' : touched.message && !errors.message ? 'border-gold/50' : 'border-white/10 focus:border-white/30'}`} />
                {touched.message && errors.message && (
                  <p className="text-red-400/70 text-xs mt-2">{errors.message}</p>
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
                
                  <label htmlFor="consent" className="text-xs text-white/30 leading-relaxed font-light">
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
                  <p className="text-red-400/70 text-xs mt-2">{errors.consent}</p>
                )}
              </div>
              <button type="submit" className="w-full bg-gold text-black py-4 text-2xs tracking-ultra uppercase font-semibold hover:bg-gold/90 transition-colors">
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