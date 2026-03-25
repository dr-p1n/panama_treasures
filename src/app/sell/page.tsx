'use client';
import React, { useState, useRef } from 'react';
import Link from 'next/link';
import { LanguageProvider, useLanguage } from '@/context/LanguageContext';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import WhatsAppFloat from '@/components/WhatsAppFloat';
import CookieBanner from '@/components/CookieBanner';

interface FormData {
  itemType: string;
  condition: string;
  description: string;
  images: File[];
  name: string;
  email: string;
  phone: string;
  preferredContact: string;
  consent: boolean;
}

interface FormErrors {
  itemType?: string;
  condition?: string;
  description?: string;
  name?: string;
  email?: string;
  phone?: string;
  consent?: string;
}

const ITEM_TYPES = [
  { value: 'precious-metals', labelEs: 'Metales preciosos (oro, plata, platino)', labelEn: 'Precious metals (gold, silver, platinum)' },
  { value: 'jewelry', labelEs: 'Joyería fina', labelEn: 'Fine jewelry' },
  { value: 'watches', labelEs: 'Relojes de lujo', labelEn: 'Luxury watches' },
  { value: 'collectors', labelEs: 'Artículos de colección', labelEn: "Collectors\' items & antiques" },
  { value: 'coins', labelEs: 'Monedas y numismática', labelEn: 'Coins & numismatics' },
  { value: 'other', labelEs: 'Otro', labelEn: 'Other' },
];

const CONDITIONS = [
  { value: 'mint', labelEs: 'Impecable / Sin uso', labelEn: 'Mint / Unworn' },
  { value: 'excellent', labelEs: 'Excelente — desgaste mínimo', labelEn: 'Excellent — minimal wear' },
  { value: 'good', labelEs: 'Bueno — uso normal', labelEn: 'Good — normal use' },
  { value: 'fair', labelEs: 'Regular — requiere servicio', labelEn: 'Fair — needs servicing' },
  { value: 'poor', labelEs: 'Deficiente — daños visibles', labelEn: 'Poor — visible damage' },
];

function SellContent() {
  const { t } = useLanguage();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [submitted, setSubmitted] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [formData, setFormData] = useState<FormData>({
    itemType: '',
    condition: '',
    description: '',
    images: [],
    name: '',
    email: '',
    phone: '',
    preferredContact: 'email',
    consent: false,
  });
  const [errors, setErrors] = useState<FormErrors>({});
  const [touched, setTouched] = useState<Partial<Record<keyof FormErrors, boolean>>>({});

  const validate = (data: FormData): FormErrors => {
    const errs: FormErrors = {};
    if (!data.itemType) errs.itemType = t('Seleccione el tipo de artículo.', 'Please select an item type.');
    if (!data.condition) errs.condition = t('Seleccione la condición del artículo.', 'Please select the item condition.');
    if (!data.description.trim() || data.description.trim().length < 10)
      errs.description = t('Describa el artículo (mínimo 10 caracteres).', 'Describe the item (minimum 10 characters).');
    if (!data.name.trim()) errs.name = t('El nombre es obligatorio.', 'Name is required.');
    if (!data.email.trim()) {
      errs.email = t('El correo es obligatorio.', 'Email is required.');
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) {
      errs.email = t('Ingrese un correo válido.', 'Enter a valid email address.');
    }
    if (!data.consent) errs.consent = t('Debe aceptar la política de privacidad.', 'You must accept the privacy policy.');
    return errs;
  };

  const handleBlur = (field: keyof FormErrors) => {
    setTouched(prev => ({ ...prev, [field]: true }));
    setErrors(validate(formData));
  };

  const handleChange = (field: keyof FormData, value: string | boolean | File[]) => {
    const updated = { ...formData, [field]: value };
    setFormData(updated);
    if (touched[field as keyof FormErrors]) {
      setErrors(validate(updated));
    }
  };

  const handleFiles = (files: FileList | null) => {
    if (!files) return;
    const valid = Array.from(files).filter(f => f.type.startsWith('image/')).slice(0, 5 - formData.images.length);
    handleChange('images', [...formData.images, ...valid]);
  };

  const removeImage = (index: number) => {
    handleChange('images', formData.images.filter((_, i) => i !== index));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const allTouched: Partial<Record<keyof FormErrors, boolean>> = {
      itemType: true, condition: true, description: true, name: true, email: true, consent: true,
    };
    setTouched(allTouched);
    const errs = validate(formData);
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;
    console.log('Sell appraisal submission:', { ...formData, images: formData.images.map(f => f.name) });
    setSubmitted(true);
  };

  const inputClass = (field: keyof FormErrors) =>
    `w-full bg-transparent border px-4 py-3 text-sm text-white placeholder-white/40 outline-none transition-colors duration-200 font-medium ${
      touched[field] && errors[field] ? 'border-red-500/50' : touched[field] && !errors[field] ? 'border-gold/50' : 'border-white/10 focus:border-white/30'
    }`;

  return (
    <div className="page-enter min-h-screen bg-black">
      <Header />

      {/* Page header */}
      <div className="pt-40 pb-28 px-6">
        <div className="max-w-7xl mx-auto">
          <p className="text-2xs text-gold tracking-ultra uppercase mb-6">
            {t('Venda con nosotros', 'Sell with us')}
          </p>
          <h1 className="font-display text-6xl md:text-8xl text-white font-light leading-none">
            {t('Venda sus', 'Sell your')}{' '}
            <span className="italic" style={{ color: '#C9A84C' }}>{t('artículos', 'items')}</span>
          </h1>
          <div className="w-16 h-px bg-gold mt-8 mb-8" />
          <p className="text-white/40 text-sm max-w-xl leading-relaxed font-light">
            {t(
              'Compramos metales preciosos, joyería, relojes de lujo y artículos de colección. Complete el formulario y le responderemos en 24–48 horas.',
              'We buy precious metals, fine jewelry, luxury watches, and collectors\' items. Fill out the form and we\'ll respond within 24–48 hours.'
            )}
          </p>
        </div>
      </div>

      {/* How it works — compact horizontal strip */}
      <section className="border-t border-gold/20 border-b border-gold/20 bg-[#0d0b07]">
        <div className="max-w-7xl mx-auto px-6 py-12 grid grid-cols-2 md:grid-cols-4 gap-8">
          {[
            { step: '01', titleEs: 'Envíe su artículo', titleEn: 'Submit your item', descEs: 'Complete el formulario con fotos y detalles.', descEn: 'Fill out the form with photos and details.' },
            { step: '02', titleEs: 'Tasación gratuita', titleEn: 'Free appraisal', descEs: 'Nuestros expertos evalúan su pieza.', descEn: 'Our experts evaluate your piece.' },
            { step: '03', titleEs: 'Reciba una oferta', titleEn: 'Receive an offer', descEs: 'Le enviamos una cotización en 24–48 h.', descEn: 'We send you a quote within 24–48 h.' },
            { step: '04', titleEs: 'Pago inmediato', titleEn: 'Immediate payment', descEs: 'Acepta y recibe su pago al instante.', descEn: 'Accept and receive your payment instantly.' },
          ].map((item) => (
            <div key={item.step} className="flex gap-4 items-start">
              <span className="font-display text-3xl text-gold/60 leading-none select-none font-light">{item.step}</span>
              <div>
                <p className="text-2xs text-white tracking-wide uppercase font-semibold mb-1">
                  {t(item.titleEs, item.titleEn)}
                </p>
                <p className="text-xs text-white font-medium leading-relaxed">
                  {t(item.descEs, item.descEn)}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Main form + sidebar */}
      <section className="py-24 px-6">
        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-3 gap-14 items-start">

          {/* Form */}
          <div className="lg:col-span-2">
            {submitted ? (
              <div className="border border-white/10 p-14 text-center">
                <div className="mb-8 flex items-center justify-center">
                  <div className="w-20 h-20 border border-gold/30 flex items-center justify-center">
                    <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-gold">
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  </div>
                </div>
                <p className="font-display text-4xl text-white mb-4 font-light">
                  {t('Solicitud enviada', 'Request submitted')}
                </p>
                <p className="text-white/40 text-sm leading-relaxed max-w-sm mx-auto font-light">
                  {t(
                    'Hemos recibido su solicitud de tasación. Nuestro equipo la revisará y le contactará en un plazo de 24 a 48 horas hábiles.',
                    'We have received your appraisal request. Our team will review it and contact you within 24 to 48 business hours.'
                  )}
                </p>
                <div className="mt-10 pt-8 border-t border-white/10 flex flex-col sm:flex-row gap-4 justify-center">
                  <button
                    onClick={() => {
                      setSubmitted(false);
                      setFormData({ itemType: '', condition: '', description: '', images: [], name: '', email: '', phone: '', preferredContact: 'email', consent: false });
                      setTouched({});
                      setErrors({});
                    }}
                    className="text-2xs text-gold tracking-wide uppercase hover:opacity-70 transition-opacity"
                  >
                    {t('Enviar otro artículo', 'Submit another item')}
                  </button>
                  <span className="hidden sm:block text-white/20">|</span>
                  <Link href="/homepage" className="text-2xs text-white/30 tracking-wide uppercase hover:text-gold transition-colors">
                    {t('Volver al inicio', 'Back to home')}
                  </Link>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} noValidate className="space-y-8">

                {/* Section 1: Item details */}
                <div className="border border-white/10 p-10">
                  <p className="text-2xs text-gold tracking-ultra uppercase mb-8">
                    {t('Detalles del artículo', 'Item details')}
                  </p>

                  <div className="space-y-8">
                    {/* Item type */}
                    <div>
                      <label className="text-2xs text-white font-semibold tracking-wide uppercase block mb-3">
                        {t('Tipo de artículo', 'Item type')} *
                      </label>
                      <select
                        value={formData.itemType}
                        onChange={(e) => handleChange('itemType', e.target.value)}
                        onBlur={() => handleBlur('itemType')}
                        className={`${inputClass('itemType')} bg-black`}
                      >
                        <option value="" className="bg-black">{t('Seleccione una categoría…', 'Select a category…')}</option>
                        {ITEM_TYPES.map((opt) => (
                          <option key={opt.value} value={opt.value} className="bg-black">
                            {t(opt.labelEs, opt.labelEn)}
                          </option>
                        ))}
                      </select>
                      {touched.itemType && errors.itemType && (
                        <p className="text-red-400/70 text-xs mt-2">{errors.itemType}</p>
                      )}
                    </div>

                    {/* Condition */}
                    <div>
                      <label className="text-2xs text-white font-semibold tracking-wide uppercase block mb-3">
                        {t('Condición', 'Condition')} *
                      </label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {CONDITIONS.map((opt) => (
                          <label
                            key={opt.value}
                            className={`flex items-center gap-3 p-4 border cursor-pointer transition-all duration-200 ${
                              formData.condition === opt.value
                                ? 'border-gold/60 bg-gold/5' : 'border-white/10 hover:border-white/25'
                            }`}
                          >
                            <input
                              type="radio"
                              name="condition"
                              value={opt.value}
                              checked={formData.condition === opt.value}
                              onChange={(e) => handleChange('condition', e.target.value)}
                              onBlur={() => handleBlur('condition')}
                              className="accent-gold"
                            />
                            <span className="text-xs text-white font-medium">{t(opt.labelEs, opt.labelEn)}</span>
                          </label>
                        ))}
                      </div>
                      {touched.condition && errors.condition && (
                        <p className="text-red-400/70 text-xs mt-2">{errors.condition}</p>
                      )}
                    </div>

                    {/* Description */}
                    <div>
                      <label className="text-2xs text-white font-semibold tracking-wide uppercase block mb-3">
                        {t('Descripción del artículo', 'Item description')} *
                      </label>
                      <textarea
                        placeholder={t(
                          'Marca, modelo, año, materiales, peso aproximado, número de serie (si aplica)…',
                          'Brand, model, year, materials, approximate weight, serial number (if applicable)…'
                        )}
                        rows={4}
                        value={formData.description}
                        onChange={(e) => handleChange('description', e.target.value)}
                        onBlur={() => handleBlur('description')}
                        className={`${inputClass('description')} resize-none`}
                      />
                      {touched.description && errors.description && (
                        <p className="text-red-400/70 text-xs mt-2">{errors.description}</p>
                      )}
                    </div>

                    {/* Image upload */}
                    <div>
                      <label className="text-2xs text-white font-semibold tracking-wide uppercase block mb-3">
                        {t('Fotos del artículo', 'Item photos')}{' '}
                        <span className="normal-case text-white/60 font-medium">
                          {t('(hasta 5 imágenes)', '(up to 5 images)')}
                        </span>
                      </label>

                      <div
                        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                        onDragLeave={() => setDragOver(false)}
                        onDrop={(e) => { e.preventDefault(); setDragOver(false); handleFiles(e.dataTransfer.files); }}
                        onClick={() => fileInputRef.current?.click()}
                        className={`border-2 border-dashed p-10 text-center cursor-pointer transition-all duration-200 ${
                          dragOver ? 'border-gold/60 bg-gold/5' : 'border-white/10 hover:border-white/25'
                        }`}
                      >
                        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1" className="text-gold/30 mx-auto mb-4">
                          <rect x="3" y="3" width="18" height="18" rx="2" />
                          <circle cx="8.5" cy="8.5" r="1.5" />
                          <polyline points="21 15 16 10 5 21" />
                        </svg>
                        <p className="text-xs text-white font-medium">
                          {t('Arrastre imágenes aquí o ', 'Drag images here or ')}
                          <span className="text-gold">
                            {t('seleccione archivos', 'select files')}
                          </span>
                        </p>
                        <p className="text-2xs text-white/50 mt-1">JPG, PNG, WEBP</p>
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="image/*"
                          multiple
                          className="hidden"
                          onChange={(e) => handleFiles(e.target.files)}
                        />
                      </div>

                      {formData.images.length > 0 && (
                        <div className="mt-4 flex flex-wrap gap-3">
                          {formData.images.map((file, i) => (
                            <div key={i} className="relative w-20 h-20 border border-white/10 overflow-hidden group">
                              <img
                                src={URL.createObjectURL(file)}
                                alt={`Preview of uploaded image ${i + 1}`}
                                className="w-full h-full object-cover opacity-70"
                              />
                              <button
                                type="button"
                                onClick={() => removeImage(i)}
                                className="absolute inset-0 bg-black/70 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center"
                                aria-label={t('Eliminar imagen', 'Remove image')}
                              >
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="1.5">
                                  <line x1="18" y1="6" x2="6" y2="18" />
                                  <line x1="6" y1="6" x2="18" y2="18" />
                                </svg>
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Section 2: Contact info */}
                <div className="border border-white/10 p-10">
                  <p className="text-2xs text-gold tracking-ultra uppercase mb-8">
                    {t('Sus datos de contacto', 'Your contact details')}
                  </p>

                  <div className="space-y-6">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                      <div>
                        <label className="text-2xs text-white font-semibold tracking-wide uppercase block mb-3">
                          {t('Nombre completo', 'Full name')} *
                        </label>
                        <input
                          type="text"
                          placeholder={t('Su nombre completo', 'Your full name')}
                          value={formData.name}
                          onChange={(e) => handleChange('name', e.target.value)}
                          onBlur={() => handleBlur('name')}
                          className={inputClass('name')}
                        />
                        {touched.name && errors.name && <p className="text-red-400/70 text-xs mt-2">{errors.name}</p>}
                      </div>
                      <div>
                        <label className="text-2xs text-white font-semibold tracking-wide uppercase block mb-3">
                          {t('Teléfono / WhatsApp', 'Phone / WhatsApp')}
                        </label>
                        <input
                          type="tel"
                          placeholder="+507 6000-0000"
                          value={formData.phone}
                          onChange={(e) => handleChange('phone', e.target.value)}
                          className="w-full bg-transparent border border-white/10 px-4 py-3 text-sm text-white placeholder-white/40 outline-none focus:border-white/30 transition-colors duration-200 font-medium"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="text-2xs text-white font-semibold tracking-wide uppercase block mb-3">
                        {t('Correo electrónico', 'Email address')} *
                      </label>
                      <input
                        type="email"
                        placeholder={t('su@correo.com', 'your@email.com')}
                        value={formData.email}
                        onChange={(e) => handleChange('email', e.target.value)}
                        onBlur={() => handleBlur('email')}
                        className={inputClass('email')}
                      />
                      {touched.email && errors.email && <p className="text-red-400/70 text-xs mt-2">{errors.email}</p>}
                    </div>

                    {/* Preferred contact method */}
                    <div>
                      <label className="text-2xs text-white font-semibold tracking-wide uppercase block mb-3">
                        {t('Método de contacto preferido', 'Preferred contact method')}
                      </label>
                      <div className="flex gap-6">
                        {[
                          { value: 'email', labelEs: 'Correo', labelEn: 'Email' },
                          { value: 'whatsapp', labelEs: 'WhatsApp', labelEn: 'WhatsApp' },
                          { value: 'phone', labelEs: 'Llamada', labelEn: 'Phone call' },
                        ].map((opt) => (
                          <label key={opt.value} className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="radio"
                              name="preferredContact"
                              value={opt.value}
                              checked={formData.preferredContact === opt.value}
                              onChange={(e) => handleChange('preferredContact', e.target.value)}
                              className="accent-gold"
                            />
                            <span className="text-xs text-white font-medium">{t(opt.labelEs, opt.labelEn)}</span>
                          </label>
                        ))}
                      </div>
                    </div>

                    {/* Consent */}
                    <div>
                      <div className="flex items-start gap-3">
                        <input
                          type="checkbox"
                          id="sell-consent"
                          checked={formData.consent}
                          onChange={(e) => handleChange('consent', e.target.checked)}
                          onBlur={() => handleBlur('consent')}
                          className="mt-1 accent-gold"
                        />
                        <label htmlFor="sell-consent" className="text-xs text-white font-medium leading-relaxed">
                          {t('Acepto la ', 'I accept the ')}
                          <a href="/privacy-policy" className="text-gold underline underline-offset-2 hover:opacity-80">
                            {t('Política de Privacidad', 'Privacy Policy')}
                          </a>
                          {t(' y autorizo el uso de mis datos para gestionar esta solicitud.', ' and authorize the use of my data to process this request.')}
                        </label>
                      </div>
                      {touched.consent && errors.consent && (
                        <p className="text-red-400/70 text-xs mt-2">{errors.consent}</p>
                      )}
                    </div>
                  </div>
                </div>

                <button type="submit" className="w-full bg-gold text-black py-4 text-2xs tracking-ultra uppercase font-semibold hover:bg-gold/90 transition-colors">
                  {t('Enviar solicitud de tasación', 'Submit appraisal request')}
                </button>
              </form>
            )}
          </div>

          {/* Sidebar */}
          <div className="space-y-6 lg:sticky lg:top-28">

            {/* Turnaround */}
            <div className="border border-white/10 p-8">
              <p className="text-2xs text-gold tracking-ultra uppercase mb-8">
                {t('Tiempo de respuesta', 'Turnaround time')}
              </p>
              <div className="space-y-6">
                {[
                  {
                    icon: (<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" /></svg>),
                    labelEs: 'Confirmación inicial', labelEn: 'Initial confirmation',
                    timeEs: 'Dentro de 2 horas', timeEn: 'Within 2 hours',
                  },
                  {
                    icon: (<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" /><polyline points="14 2 14 8 20 8" /></svg>),
                    labelEs: 'Tasación completa', labelEn: 'Full appraisal',
                    timeEs: '24 – 48 horas hábiles', timeEn: '24 – 48 business hours',
                  },
                  {
                    icon: (<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><line x1="12" y1="1" x2="12" y2="23" /><path d="M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6" /></svg>),
                    labelEs: 'Pago tras aceptación', labelEn: 'Payment on acceptance',
                    timeEs: 'Mismo día', timeEn: 'Same day',
                  },
                ].map((item, i) => (
                  <div key={i} className="flex items-start gap-4">
                    <span className="text-gold/50 mt-0.5 shrink-0">{item.icon}</span>
                    <div>
                      <p className="text-2xs text-white font-semibold tracking-wide uppercase font-light">{t(item.labelEs, item.labelEn)}</p>
                      <p className="text-sm text-white font-medium mt-0.5">{t(item.timeEs, item.timeEn)}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* What we buy */}
            <div className="border border-white/10 p-8">
              <p className="text-2xs text-gold tracking-ultra uppercase mb-6">
                {t('Compramos', 'We buy')}
              </p>
              <ul className="space-y-4">
                {[
                  { es: 'Oro, plata y platino en cualquier forma', en: 'Gold, silver & platinum in any form' },
                  { es: 'Joyería fina con o sin certificado', en: 'Fine jewelry with or without certificate' },
                  { es: 'Relojes de lujo (Rolex, Patek, AP…)', en: 'Luxury watches (Rolex, Patek, AP…)' },
                  { es: 'Monedas antiguas y numismática', en: 'Antique coins & numismatics' },
                  { es: 'Artículos de colección y antigüedades', en: "Collectors' items & antiques" },
                ].map((item, i) => (
                  <li key={i} className="flex items-start gap-3 text-xs text-white font-medium leading-relaxed">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-gold/50 mt-0.5 shrink-0">
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                    {t(item.es, item.en)}
                  </li>
                ))}
              </ul>
            </div>

            {/* WhatsApp CTA */}
            <div className="border border-white/10 p-8 text-center">
              <p className="text-xs text-white/30 mb-6 font-light">
                {t('¿Prefiere hablar directamente?', 'Prefer to talk directly?')}
              </p>
              <a
                href="https://wa.me/50768000000"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 bg-[#25D366] text-white px-6 py-3 text-2xs tracking-wide uppercase font-semibold hover:bg-[#1fb55a] transition-colors"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347z" />
                  <path d="M12 0C5.373 0 0 5.373 0 12c0 2.127.558 4.126 1.533 5.858L.057 23.985l6.304-1.65A11.94 11.94 0 0012 24c6.627 0 12-5.373 12-12S18.627 0 12 0zm0 21.818a9.818 9.818 0 01-5.032-1.385l-.36-.214-3.742.98 1-3.644-.235-.374A9.818 9.818 0 1112 21.818z" />
                </svg>
                WhatsApp
              </a>
            </div>
          </div>
        </div>
      </section>

      <Footer />
      <WhatsAppFloat />
      <CookieBanner />
    </div>
  );
}

export default function SellPage() {
  return (
    <LanguageProvider>
      <SellContent />
    </LanguageProvider>
  );
}
