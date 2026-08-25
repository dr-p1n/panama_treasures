'use client';
import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { LanguageProvider, useLanguage } from '@/context/LanguageContext';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import WhatsAppFloat from '@/components/WhatsAppFloat';
import CookieBanner from '@/components/CookieBanner';

// Public Web3Forms access key (safe to expose client-side; scoped to darioberbeyc@panamatreasures.com inbox).
const WEB3FORMS_ACCESS_KEY = 'REPLACE_WITH_WEB3FORMS_ACCESS_KEY';
const MAX_PHOTOS = 3;
const MAX_PHOTO_SIZE_BYTES = 10 * 1024 * 1024;

const sellToUsSchema = {
  '@context': 'https://schema.org',
  '@type': 'HowTo',
  name: 'How to Sell Your Luxury Watch or Precious Metal to Panama Treasures',
  description: 'Get the best price for your luxury watches, fine jewelry, and precious metals. Free and confidential appraisal in Panama City.',
  url: 'https://panamatreasures.com/sell-to-us',
  inLanguage: ['es', 'en'],
  totalTime: 'PT48H',
  step: [
    {
      '@type': 'HowToStep',
      position: 1,
      name: 'Submit your request',
      text: 'Fill out the appraisal form with your piece details and photos.',
      url: 'https://panamatreasures.com/sell-to-us#form',
    },
    {
      '@type': 'HowToStep',
      position: 2,
      name: 'Free appraisal',
      text: 'Our experts evaluate your piece and send you an offer within 24–48 hours.',
    },
    {
      '@type': 'HowToStep',
      position: 3,
      name: 'In-person verification',
      text: 'We verify the condition of your piece in person at our Panama City store on the same day.',
    },
    {
      '@type': 'HowToStep',
      position: 4,
      name: 'Immediate payment',
      text: 'Once the price is agreed, you receive your payment securely and promptly.',
    },
  ],
  tool: [
    { '@type': 'HowToTool', name: 'Photos of the item' },
    { '@type': 'HowToTool', name: 'Original box and papers (if available)' },
  ],
};

const sellServiceSchema = {
  '@context': 'https://schema.org',
  '@type': 'Service',
  name: 'Sell Your Luxury Watch or Jewelry — Panama Treasures',
  description: 'Panama Treasures buys luxury watches, fine jewelry, precious metals, and antique coins. Free confidential appraisal, same-day in-person verification, immediate payment.',
  url: 'https://panamatreasures.com/sell-to-us',
  provider: { '@id': 'https://panamatreasures.com/#organization' },
  serviceType: 'Watch & Jewelry Buying',
  areaServed: { '@type': 'Country', name: 'Panama' },
  availableChannel: {
    '@type': 'ServiceChannel',
    serviceUrl: 'https://panamatreasures.com/sell-to-us',
    servicePhone: '+507-6731-3004',
    serviceLocation: {
      '@type': 'Place',
      name: 'Panama Treasures',
      address: {
        '@type': 'PostalAddress',
        streetAddress: 'Al lado de Repostería Aida, Casa.97, Vía Belisario Porras, Frente a, C. Belén',
        addressLocality: 'Panamá',
        addressCountry: 'PA',
      },
    },
  },
};

function SellToUsContent() {
  const { t } = useLanguage();
  const [formData, setFormData] = useState({
    itemType: '',
    condition: '',
    description: '',
    name: '',
    email: '',
    phone: '',
    consent: false,
  });
  const [submitted, setSubmitted] = useState(false);
  const [photos, setPhotos] = useState<File[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const previewUrls = React.useMemo(
    () => photos.map((file) => URL.createObjectURL(file)),
    [photos]
  );

  useEffect(() => {
    return () => {
      previewUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [previewUrls]);

  const addPhotos = (files: FileList | null) => {
    if (!files) return;
    setError(null);
    const incoming = Array.from(files).filter((file) => file.type.startsWith('image/'));
    const oversized = incoming.some((file) => file.size > MAX_PHOTO_SIZE_BYTES);
    if (oversized) {
      setError(t('Cada foto debe pesar menos de 10MB.', 'Each photo must be under 10MB.'));
      return;
    }
    setPhotos((prev) => {
      const room = MAX_PHOTOS - prev.length;
      if (room <= 0) {
        setError(t('Máximo 3 fotos.', 'Maximum of 3 photos.'));
        return prev;
      }
      return [...prev, ...incoming.slice(0, room)];
    });
  };

  const removePhoto = (index: number) => {
    setPhotos((prev) => prev.filter((_, i) => i !== index));
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    addPhotos(e.dataTransfer.files);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    const payload = new FormData();
    payload.append('access_key', WEB3FORMS_ACCESS_KEY);
    payload.append('subject', 'New appraisal request — Panama Treasures');
    payload.append('from_name', formData.name);
    payload.append('item_type', formData.itemType);
    payload.append('condition', formData.condition);
    payload.append('description', formData.description);
    payload.append('name', formData.name);
    payload.append('email', formData.email);
    payload.append('phone', formData.phone);
    photos.forEach((photo, i) => payload.append(`photo_${i + 1}`, photo));

    try {
      const res = await fetch('https://api.web3forms.com/submit', {
        method: 'POST',
        body: payload,
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setSubmitted(true);
      } else {
        setError(
          t(
            'No se pudo enviar la solicitud. Intente de nuevo o contáctenos por WhatsApp.',
            'Could not submit your request. Please try again or contact us via WhatsApp.'
          )
        );
      }
    } catch {
      setError(
        t(
          'No se pudo enviar la solicitud. Intente de nuevo o contáctenos por WhatsApp.',
          'Could not submit your request. Please try again or contact us via WhatsApp.'
        )
      );
    } finally {
      setSubmitting(false);
    }
  };

  const steps = [
    {
      num: '01',
      titleEs: 'Envíe su solicitud',
      titleEn: 'Submit your request',
      descEs: 'Complete el formulario con los detalles de su pieza y fotos.',
      descEn: 'Fill out the form with your piece details and photos.',
    },
    {
      num: '02',
      titleEs: 'Tasación gratuita',
      titleEn: 'Free appraisal',
      descEs: 'Nuestros expertos evaluarán su pieza y le enviarán una oferta.',
      descEn: 'Our experts will evaluate your piece and send you an offer.',
    },
    {
      num: '03',
      titleEs: 'Verificación',
      titleEn: 'Verification',
      descEs: 'Verificamos la condición de su pieza en persona en nuestra tienda.',
      descEn: 'We verify the condition of your piece in person at our store.',
    },
    {
      num: '04',
      titleEs: 'Pago inmediato',
      titleEn: 'Immediate payment',
      descEs: 'Una vez acordado, recibe su pago de forma segura y rápida.',
      descEn: 'Once agreed, receive your payment securely and promptly.',
    },
  ];

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(sellToUsSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(sellServiceSchema) }}
      />
    <div className="page-enter min-h-screen bg-navy">
      <Header />

      {/* Hero */}
      <section className="relative bg-navy pt-32 pb-20 px-6 overflow-hidden">
        <div className="grid-overlay-subtle" />
        <div className="relative max-w-7xl mx-auto">
          <div className="flex items-center gap-4 mb-6">

            <p className="text-2xs text-gold tracking-ultra uppercase">
              {t('Compramos tus piezas', 'We buy your pieces')}
            </p>
          </div>
          <h1 className="font-display text-5xl md:text-7xl text-offwhite font-light leading-tight mb-6">
            {t('Vende tus', 'Sell your')}{' '}
            <span className="italic text-gold-gradient">{t('artículos', 'items')}</span>
          </h1>
          <p className="text-offwhite/60 text-base md:text-lg max-w-2xl leading-relaxed">
            {t(
              'Obtenga el mejor precio por sus relojes de lujo, joyas y metales preciosos. Tasación gratuita y confidencial.',
              'Get the best price for your luxury watches, jewelry, and precious metals. Free and confidential appraisal.'
            )}
          </p>
        </div>
      </section>

      {/* 4-Step Process */}
      <section className="py-20 px-6">
        <div className="max-w-7xl mx-auto">
          <div className="text-center mb-16">
            <h2 className="font-display text-4xl md:text-5xl text-offwhite">
              {t('Cómo funciona', 'How it works')}
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
            {steps.map((step, i) => (
              <div key={i} className="bg-navy-mid border border-gold/10 p-8 hover:border-gold/30 transition-all duration-300 group">
                <span className="font-display text-4xl text-gold/30 group-hover:text-gold/60 transition-colors duration-300">
                  {step.num}
                </span>
                <h3 className="font-display text-xl text-offwhite mt-4 mb-3 group-hover:text-gold transition-colors duration-300">
                  {t(step.titleEs, step.titleEn)}
                </h3>
                <p className="text-offwhite/60 text-sm leading-relaxed">
                  {t(step.descEs, step.descEn)}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Form + Sidebars */}
      <section className="py-20 px-6 bg-navy-mid">
        <div className="max-w-7xl mx-auto">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-12">
            {/* Main Form */}
            <div className="lg:col-span-2">
              <div className="flex items-center gap-4 mb-8">

                <h2 className="font-display text-3xl text-offwhite">
                  {t('Solicitud de tasación', 'Appraisal request')}
                </h2>
              </div>

              {submitted ? (
                <div className="bg-navy border border-gold/10 p-10 text-center">
                  <div className="text-gold mb-4">
                    <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.2" className="mx-auto">
                      <circle cx="12" cy="12" r="10" />
                      <polyline points="9 12 11 14 15 10" />
                    </svg>
                  </div>
                  <p className="font-display text-2xl text-offwhite mb-2">
                    {t('Solicitud recibida', 'Request received')}
                  </p>
                  <p className="text-offwhite/50 text-sm">
                    {t(
                      'Nuestro equipo revisará su solicitud y le contactará en un máximo de 48 horas.',
                      'Our team will review your request and contact you within 48 hours.'
                    )}
                  </p>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-8">
                  {/* Item Type */}
                  <div>
                    <label className="text-2xs text-offwhite/50 tracking-ultra uppercase mb-2 block">
                      {t('Tipo de artículo', 'Item type')}
                    </label>
                    <select
                      value={formData.itemType}
                      onChange={(e) => setFormData({ ...formData, itemType: e.target.value })}
                      required
                      className="form-input"
                    >
                      <option value="">{t('Seleccione...', 'Select...')}</option>
                      <option value="watch">{t('Reloj de lujo', 'Luxury watch')}</option>
                      <option value="jewelry">{t('Joyería', 'Jewelry')}</option>
                      <option value="gold">{t('Oro / Metales preciosos', 'Gold / Precious metals')}</option>
                      <option value="silver">{t('Plata', 'Silver')}</option>
                      <option value="collectible">{t('Moneda antigua', 'Antique coin')}</option>
                    </select>
                  </div>

                  {/* Condition */}
                  <div>
                    <label className="text-2xs text-offwhite/50 tracking-ultra uppercase mb-3 block">
                      {t('Condición', 'Condition')}
                    </label>
                    <div className="flex flex-wrap gap-4">
                      {[
                        { value: 'mint', labelEs: 'Mint / Como nuevo', labelEn: 'Mint / Like new' },
                        { value: 'excellent', labelEs: 'Excelente', labelEn: 'Excellent' },
                        { value: 'good', labelEs: 'Bueno', labelEn: 'Good' },
                        { value: 'fair', labelEs: 'Aceptable', labelEn: 'Fair' },
                      ].map((opt) => (
                        <label key={opt.value} className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="radio"
                            name="condition"
                            value={opt.value}
                            checked={formData.condition === opt.value}
                            onChange={(e) => setFormData({ ...formData, condition: e.target.value })}
                            required
                            className="accent-gold"
                          />
                          <span className="text-sm text-offwhite/90">{t(opt.labelEs, opt.labelEn)}</span>
                        </label>
                      ))}
                    </div>
                  </div>

                  {/* Description */}
                  <div>
                    <label className="text-2xs text-offwhite/50 tracking-ultra uppercase mb-2 block">
                      {t('Descripción', 'Description')}
                    </label>
                    <textarea
                      placeholder={t(
                        'Describa su artículo: marca, modelo, año, estado, incluye caja/papeles...',
                        'Describe your item: brand, model, year, condition, includes box/papers...'
                      )}
                      rows={4}
                      value={formData.description}
                      onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                      required
                      className="form-input resize-none"
                    />
                  </div>

                  {/* Photo Upload Area */}
                  <div>
                    <label className="text-2xs text-offwhite/50 tracking-ultra uppercase mb-2 block">
                      {t('Fotos', 'Photos')}
                    </label>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      multiple
                      className="hidden"
                      onChange={(e) => {
                        addPhotos(e.target.files);
                        e.target.value = '';
                      }}
                    />
                    {photos.length < MAX_PHOTOS && (
                      <div
                        onClick={() => fileInputRef.current?.click()}
                        onDragOver={(e) => {
                          e.preventDefault();
                          setDragActive(true);
                        }}
                        onDragLeave={() => setDragActive(false)}
                        onDrop={handleDrop}
                        className={`border-2 border-dashed p-8 text-center transition-colors cursor-pointer ${
                          dragActive ? 'border-gold/60 bg-gold/5' : 'border-gold/10 hover:border-gold/30'
                        }`}
                      >
                        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.2" className="mx-auto text-offwhite/50 mb-3">
                          <rect x="3" y="3" width="18" height="18" rx="2" />
                          <circle cx="8.5" cy="8.5" r="1.5" />
                          <polyline points="21 15 16 10 5 21" />
                        </svg>
                        <p className="text-sm text-offwhite/50">
                          {t('Arrastra fotos aquí o haz clic para seleccionar', 'Drag photos here or click to select')}
                        </p>
                        <p className="text-xs text-offwhite/40 mt-1">
                          {t('Hasta 3 fotos, máximo 10MB cada una', 'Up to 3 photos, max 10MB each')}
                        </p>
                      </div>
                    )}
                    {photos.length > 0 && (
                      <div className="flex flex-wrap gap-4 mt-4">
                        {photos.map((photo, i) => (
                          <div key={i} className="relative w-20 h-20 border border-gold/20">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={previewUrls[i]}
                              alt={photo.name}
                              className="w-full h-full object-cover"
                            />
                            <button
                              type="button"
                              onClick={() => removePhoto(i)}
                              aria-label={t('Quitar foto', 'Remove photo')}
                              className="absolute -top-2 -right-2 w-5 h-5 rounded-full bg-navy border border-gold/40 text-offwhite/80 text-xs flex items-center justify-center hover:bg-gold hover:text-navy transition-colors"
                            >
                              ×
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Contact Details */}
                  <div className="pt-4 border-t border-gold/10">
                    <h3 className="font-display text-xl text-offwhite mb-6">
                      {t('Datos de contacto', 'Contact details')}
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      <input
                        type="text"
                        placeholder={t('Nombre completo', 'Full name')}
                        value={formData.name}
                        onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                        required
                        className="form-input"
                      />
                      <input
                        type="email"
                        placeholder={t('Correo electrónico', 'Email address')}
                        value={formData.email}
                        onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                        required
                        className="form-input"
                      />
                    </div>
                    <input
                      type="tel"
                      placeholder={t('Teléfono / WhatsApp', 'Phone / WhatsApp')}
                      value={formData.phone}
                      onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                      className="form-input mt-6"
                    />
                  </div>

                  {/* Privacy Consent */}
                  <div className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      id="sell-consent"
                      checked={formData.consent}
                      onChange={(e) => setFormData({ ...formData, consent: e.target.checked })}
                      required
                      className="mt-1 accent-gold"
                    />
                    <label htmlFor="sell-consent" className="text-xs text-offwhite/50 leading-relaxed">
                      {t('Acepto la ', 'I accept the ')}
                      <Link href="/privacy-policy" className="text-gold underline underline-offset-2 hover:opacity-80">
                        {t('Política de Privacidad', 'Privacy Policy')}
                      </Link>
                      {t(
                        ' y autorizo el procesamiento de mis datos para esta solicitud de tasación.',
                        ' and authorize the processing of my data for this appraisal request.'
                      )}
                    </label>
                  </div>

                  {error && (
                    <p className="text-xs text-red-400 -mt-4">{error}</p>
                  )}

                  <button type="submit" disabled={submitting} className="btn-primary w-full disabled:opacity-50 disabled:cursor-not-allowed">
                    {submitting
                      ? t('Enviando...', 'Submitting...')
                      : t('Enviar solicitud', 'Submit request')}
                  </button>
                </form>
              )}
            </div>

            {/* Sidebars */}
            <div className="space-y-8">
              {/* Turnaround Time */}
              <div className="bg-navy border border-gold/10 p-8">
                <h3 className="font-display text-xl text-offwhite mb-4">
                  {t('Tiempo de respuesta', 'Turnaround time')}
                </h3>
                <div className="space-y-4">
                  <div className="flex items-center gap-3">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" className="text-gold/80 flex-shrink-0">
                      <circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" />
                    </svg>
                    <div>
                      <p className="text-sm text-offwhite/90 font-medium">
                        {t('Tasación inicial', 'Initial appraisal')}
                      </p>
                      <p className="text-xs text-offwhite/50">
                        {t('24–48 horas', '24–48 hours')}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" className="text-gold/80 flex-shrink-0">
                      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /><polyline points="9 12 11 14 15 10" />
                    </svg>
                    <div>
                      <p className="text-sm text-offwhite/90 font-medium">
                        {t('Verificación en persona', 'In-person verification')}
                      </p>
                      <p className="text-xs text-offwhite/50">
                        {t('Mismo día en tienda', 'Same day in store')}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" className="text-gold/80 flex-shrink-0">
                      <rect x="1" y="4" width="22" height="16" rx="2" ry="2" /><line x1="1" y1="10" x2="23" y2="10" />
                    </svg>
                    <div>
                      <p className="text-sm text-offwhite/90 font-medium">
                        {t('Pago', 'Payment')}
                      </p>
                      <p className="text-xs text-offwhite/50">
                        {t('Inmediato tras acuerdo', 'Immediate upon agreement')}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* We Buy */}
              <div className="bg-navy p-8">
                <h3 className="font-display text-xl text-offwhite mb-4">
                  {t('Compramos', 'We buy')}
                </h3>
                <ul className="space-y-3">
                  {[
                    { es: 'Relojes de colección clásicos y modernos', en: 'Legacy and modern collectors\' watches' },
                    { es: 'Joyería fina y diamantes', en: 'Fine jewelry and diamonds' },
                    { es: 'Oro y metales preciosos', en: 'Gold and precious metals' },
                    { es: 'Plata y monedas antiguas', en: 'Silver and antique coins' },
                  ].map((item, i) => (
                    <li key={i} className="flex items-center gap-3">
                      <span className="w-6 h-px bg-gold flex-shrink-0" />
                      <span className="text-offwhite/70 text-sm">{t(item.es, item.en)}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* WhatsApp CTA */}
              <a
                href="https://wa.me/50767313004"
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-3 bg-[#25D366] text-white px-8 py-4 text-2xs tracking-wide-lg uppercase font-semibold hover:bg-[#1fb55a] transition-colors w-full"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347z" />
                  <path d="M12 0C5.373 0 0 5.373 0 12c0 2.127.558 4.126 1.533 5.858L.057 23.985l6.304-1.65A11.94 11.94 0 0012 24c6.627 0 12-5.373 12-12S18.627 0 12 0zm0 21.818a9.818 9.818 0 01-5.032-1.385l-.36-.214-3.742.98 1-3.644-.235-.374A9.818 9.818 0 1112 21.818z" />
                </svg>
                {t('Consultar por WhatsApp', 'Inquire via WhatsApp')}
              </a>
            </div>
          </div>
        </div>
      </section>

      <Footer />
      <WhatsAppFloat message={t('Hola, me gustaría vender un artículo.', 'Hello, I would like to sell an item.')} />
      <CookieBanner />
    </div>
    </>
  );
}

export default function SellToUsPage() {
  return (
    <LanguageProvider>
      <SellToUsContent />
    </LanguageProvider>
  );
}
