'use client';
import React, { useState } from 'react';
import Link from 'next/link';
import { LanguageProvider, useLanguage } from '@/context/LanguageContext';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import CookieBanner from '@/components/CookieBanner';

type RequestType = 'access' | 'rectification' | 'deletion' | 'objection' | '';

function ArcoContent() {
  const { t } = useLanguage();
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    requestType: '' as RequestType,
    description: '',
  });
  const [submitted, setSubmitted] = useState(false);
  const [errors, setErrors] = useState<{ name?: string; email?: string; requestType?: string; description?: string }>({});
  const [touched, setTouched] = useState<{ name?: boolean; email?: boolean; requestType?: boolean; description?: boolean }>({});

  const validate = (data: typeof formData) => {
    const errs: typeof errors = {};
    if (!data.name.trim()) errs.name = t('El nombre es obligatorio.', 'Name is required.');
    if (!data.email.trim()) {
      errs.email = t('El correo es obligatorio.', 'Email is required.');
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) {
      errs.email = t('Ingrese un correo válido.', 'Enter a valid email address.');
    }
    if (!data.requestType) errs.requestType = t('Por favor seleccione un tipo de solicitud.', 'Please select a request type.');
    if (!data.description.trim()) errs.description = t('La descripción es obligatoria.', 'Description is required.');
    else if (data.description.trim().length < 20) errs.description = t('La descripción debe tener al menos 20 caracteres.', 'Description must be at least 20 characters.');
    return errs;
  };

  const handleBlur = (field: keyof typeof touched) => {
    setTouched(prev => ({ ...prev, [field]: true }));
    setErrors(validate(formData));
  };

  const handleChange = (field: keyof typeof formData, value: string) => {
    const updated = { ...formData, [field]: value };
    setFormData(updated);
    if (touched[field as keyof typeof touched]) {
      setErrors(validate(updated));
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const allTouched = { name: true, email: true, requestType: true, description: true };
    setTouched(allTouched);
    const errs = validate(formData);
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;
    console.log('ARCO rights request:', formData);
    setSubmitted(true);
  };

  const rights = [
    {
      letter: 'A',
      title: t('Acceso', 'Access'),
      desc: t(
        'Tiene derecho a obtener confirmación sobre si tratamos sus datos personales y, en tal caso, acceder a ellos, conocer la finalidad del tratamiento y obtener una copia.',
        'You have the right to obtain confirmation as to whether we process your personal data and, if so, to access them, know the purpose of processing and obtain a copy.'
      ),
    },
    {
      letter: 'R',
      title: t('Rectificación', 'Rectification'),
      desc: t(
        'Tiene derecho a solicitar la corrección de sus datos personales inexactos o incompletos que tengamos en nuestros registros.',
        'You have the right to request the correction of inaccurate or incomplete personal data we hold in our records.'
      ),
    },
    {
      letter: 'C',
      title: t('Cancelación', 'Cancellation'),
      desc: t(
        'Tiene derecho a solicitar la supresión de sus datos personales cuando ya no sean necesarios para los fines para los que fueron recopilados, entre otros supuestos.',
        'You have the right to request the deletion of your personal data when it is no longer necessary for the purposes for which it was collected, among other circumstances.'
      ),
    },
    {
      letter: 'O',
      title: t('Oposición', 'Objection'),
      desc: t(
        'Tiene derecho a oponerse al tratamiento de sus datos personales en determinadas circunstancias, como cuando el tratamiento se basa en nuestro interés legítimo o para fines de marketing directo.',
        'You have the right to object to the processing of your personal data in certain circumstances, such as when processing is based on our legitimate interest or for direct marketing purposes.'
      ),
    },
  ];

  const requestTypeOptions = [
    { value: 'access', label: t('Acceso — Solicitar copia de mis datos', 'Access — Request a copy of my data') },
    { value: 'rectification', label: t('Rectificación — Corregir mis datos', 'Rectification — Correct my data') },
    { value: 'deletion', label: t('Cancelación — Eliminar mis datos', 'Deletion — Delete my data') },
    { value: 'objection', label: t('Oposición — Oponerme al tratamiento', 'Objection — Object to processing') },
  ];

  return (
    <div className="page-enter min-h-screen bg-offwhite">
      <Header />

      {/* Page header */}
      <div className="bg-navy pt-36 pb-16 px-6 relative overflow-hidden">
        <div className="grid-overlay-subtle" />
        <div className="max-w-3xl mx-auto relative z-10">
          <div className="flex items-center gap-4 mb-4">
            <div className="gold-line" />
            <p className="text-2xs text-gold tracking-ultra uppercase">
              {t('Legal · Privacidad', 'Legal · Privacy')}
            </p>
          </div>
          <h1 className="font-display text-4xl md:text-5xl text-offwhite font-light mb-4 leading-tight">
            {t('Derechos ARCO', 'ARCO Rights')}
          </h1>
          <p className="text-offwhite/50 text-sm leading-relaxed max-w-xl">
            {t(
              'Ejerza sus derechos de Acceso, Rectificación, Cancelación y Oposición sobre sus datos personales conforme a la Ley 81 de 2019.',
              'Exercise your rights of Access, Rectification, Cancellation and Objection over your personal data in accordance with Law 81 of 2019.'
            )}
          </p>
        </div>
      </div>

      <div className="max-w-3xl mx-auto px-6 py-16">

        {/* ARCO rights explanation */}
        <div className="mb-16">
          <div className="flex items-center gap-4 mb-8">
            <div className="gold-line" />
            <h2 className="font-display text-3xl text-navy">
              {t('Sus derechos', 'Your rights')}
            </h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            {rights.map((right) => (
              <div key={right.letter} className="bg-white border border-offwhite-dark p-6 hover:shadow-luxury transition-shadow duration-500">
                <div className="flex items-start gap-4 mb-3">
                  <div className="w-10 h-10 bg-navy flex items-center justify-center flex-shrink-0">
                    <span className="font-display text-xl text-gold">{right.letter}</span>
                  </div>
                  <h3 className="font-display text-xl text-navy pt-1">{right.title}</h3>
                </div>
                <p className="text-charcoal-muted text-sm leading-relaxed">{right.desc}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Timeline note */}
        <div className="bg-navy/5 border border-navy/10 p-6 mb-12 flex items-start gap-4">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-gold flex-shrink-0 mt-0.5">
            <circle cx="12" cy="12" r="10" />
            <polyline points="12 6 12 12 16 14" />
          </svg>
          <div>
            <p className="text-charcoal text-sm font-medium mb-1">
              {t('Plazo de respuesta', 'Response time')}
            </p>
            <p className="text-charcoal-muted text-sm leading-relaxed">
              {t(
                'Atendemos todas las solicitudes en un máximo de 15 días hábiles a partir de la recepción, conforme al Artículo 34 de la Ley 81 de 2019.',
                'We handle all requests within a maximum of 15 business days from receipt, in accordance with Article 34 of Law 81 of 2019.'
              )}
            </p>
          </div>
        </div>

        {/* ARCO form */}
        <div>
          <div className="flex items-center gap-4 mb-8">
            <div className="gold-line" />
            <h2 className="font-display text-3xl text-navy">
              {t('Enviar solicitud', 'Submit request')}
            </h2>
          </div>

          {submitted ? (
            <div className="bg-white border border-offwhite-dark p-12 text-center">
              <div className="mb-5 flex items-center justify-center">
                <div className="w-16 h-16 rounded-full bg-gold/10 flex items-center justify-center">
                  <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-gold">
                    <circle cx="12" cy="12" r="10" />
                    <polyline points="9 12 11 14 15 10" />
                  </svg>
                </div>
              </div>
              <p className="font-display text-3xl text-navy mb-3">
                {t('Solicitud recibida', 'Request received')}
              </p>
              <p className="text-charcoal-muted text-sm leading-relaxed max-w-sm mx-auto">
                {t(
                  'Hemos recibido su solicitud. Responderemos en un máximo de 15 días hábiles a la dirección de correo proporcionada.',
                  'We have received your request. We will respond within a maximum of 15 business days to the email address provided.'
                )}
              </p>
              <div className="mt-6 p-4 bg-offwhite border border-offwhite-dark text-left max-w-xs mx-auto">
                <p className="text-2xs text-gold tracking-ultra uppercase mb-2">{t('Resumen', 'Summary')}</p>
                <p className="text-xs text-charcoal-muted">{t('Tipo:', 'Type:')} <span className="text-charcoal font-medium capitalize">{formData.requestType}</span></p>
                <p className="text-xs text-charcoal-muted">{t('Correo:', 'Email:')} <span className="text-charcoal font-medium">{formData.email}</span></p>
              </div>
              <div className="mt-8 pt-8 border-t border-offwhite-dark">
                <Link href="/homepage" className="text-2xs text-gold tracking-wide uppercase hover:opacity-80 transition-opacity">
                  {t('Volver al inicio', 'Return to home')}
                </Link>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} noValidate className="bg-white border border-offwhite-dark p-8 space-y-8">
              {/* Name */}
              <div>
                <label className="text-2xs text-charcoal-muted tracking-wide uppercase block mb-2">
                  {t('Nombre completo', 'Full name')} *
                </label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={e => handleChange('name', e.target.value)}
                  onBlur={() => handleBlur('name')}
                  placeholder={t('Su nombre completo', 'Your full name')}
                  className={`form-input ${touched.name && errors.name ? 'form-input-error' : touched.name && !errors.name ? 'form-input-valid' : ''}`}
                />
                {touched.name && errors.name && (
                  <p className="form-error-msg">{errors.name}</p>
                )}
              </div>

              {/* Email */}
              <div>
                <label className="text-2xs text-charcoal-muted tracking-wide uppercase block mb-2">
                  {t('Correo electrónico', 'Email address')} *
                </label>
                <input
                  type="email"
                  value={formData.email}
                  onChange={e => handleChange('email', e.target.value)}
                  onBlur={() => handleBlur('email')}
                  placeholder={t('su@correo.com', 'your@email.com')}
                  className={`form-input ${touched.email && errors.email ? 'form-input-error' : touched.email && !errors.email ? 'form-input-valid' : ''}`}
                />
                {touched.email && errors.email && (
                  <p className="form-error-msg">{errors.email}</p>
                )}
              </div>

              {/* Request type */}
              <div>
                <label className="text-2xs text-charcoal-muted tracking-wide uppercase block mb-2">
                  {t('Tipo de solicitud', 'Request type')} *
                </label>
                <select
                  value={formData.requestType}
                  onChange={e => handleChange('requestType', e.target.value)}
                  onBlur={() => handleBlur('requestType')}
                  className={`form-input appearance-none cursor-pointer ${touched.requestType && errors.requestType ? 'form-input-error' : touched.requestType && !errors.requestType ? 'form-input-valid' : ''}`}
                  style={{ backgroundImage: 'none' }}
                >
                  <option value="">
                    {t('Seleccione una opción...', 'Select an option...')}
                  </option>
                  {requestTypeOptions.map(opt => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                {touched.requestType && errors.requestType && (
                  <p className="form-error-msg">{errors.requestType}</p>
                )}
              </div>

              {/* Description */}
              <div>
                <label className="text-2xs text-charcoal-muted tracking-wide uppercase block mb-2">
                  {t('Descripción de su solicitud', 'Description of your request')} *
                </label>
                <textarea
                  value={formData.description}
                  onChange={e => handleChange('description', e.target.value)}
                  onBlur={() => handleBlur('description')}
                  rows={5}
                  placeholder={t(
                    'Describa con detalle su solicitud, incluyendo qué datos específicos desea acceder, corregir, eliminar u oponerse a su tratamiento.',
                    'Describe your request in detail, including which specific data you wish to access, correct, delete, or object to their processing.'
                  )}
                  className={`form-input resize-none ${touched.description && errors.description ? 'form-input-error' : touched.description && !errors.description ? 'form-input-valid' : ''}`}
                />
                {touched.description && errors.description && (
                  <p className="form-error-msg">{errors.description}</p>
                )}
              </div>

              {/* Privacy note */}
              <div className="bg-offwhite p-4 text-xs text-charcoal-muted leading-relaxed">
                {t(
                  'Los datos que nos proporcione en este formulario serán utilizados exclusivamente para atender su solicitud ARCO. Consulte nuestra ',
                  'The data you provide in this form will be used exclusively to handle your ARCO request. Please consult our '
                )}
                <Link href="/privacy-policy" className="text-gold underline underline-offset-2 hover:opacity-80">
                  {t('Política de Privacidad', 'Privacy Policy')}
                </Link>
                {t(' para más información.', ' for more information.')}
              </div>

              <button type="submit" className="btn-primary w-full">
                {t('Enviar solicitud ARCO', 'Submit ARCO request')}
              </button>
            </form>
          )}
        </div>

        {/* Alternative contact */}
        <div className="mt-12 pt-8 border-t border-offwhite-dark text-center">
          <p className="text-2xs text-charcoal-muted tracking-wide uppercase mb-3">
            {t('¿Prefiere contactarnos directamente?', 'Prefer to contact us directly?')}
          </p>
          <a
            href="mailto:privacidad@panamatreasure.com"
            className="text-sm text-gold hover:opacity-80 transition-opacity"
          >
            privacidad@panamatreasure.com
          </a>
        </div>
      </div>

      <Footer />
      <CookieBanner />
    </div>
  );
}

export default function ArcoRights() {
  return (
    <LanguageProvider>
      <ArcoContent />
    </LanguageProvider>
  );
}