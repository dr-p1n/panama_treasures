'use client';
import React, { useState, useEffect, useRef } from 'react';
import { useLanguage } from '@/context/LanguageContext';

export default function CookieBanner() {
  const { t } = useLanguage();
  const [visible, setVisible] = useState(false);
  const [showManage, setShowManage] = useState(false);
  const [analytics, setAnalytics] = useState(false);
  const [marketing, setMarketing] = useState(false);
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const consent = localStorage.getItem('pt-cookie-consent');
    if (!consent) setVisible(true);
  }, []);

  const acceptAll = () => {
    localStorage.setItem('pt-cookie-consent', JSON.stringify({ essential: true, analytics: true, marketing: true }));
    setVisible(false);
  };

  const rejectNonEssential = () => {
    localStorage.setItem('pt-cookie-consent', JSON.stringify({ essential: true, analytics: false, marketing: false }));
    setVisible(false);
  };

  const saveManaged = () => {
    localStorage.setItem('pt-cookie-consent', JSON.stringify({ essential: true, analytics, marketing }));
    setVisible(false);
  };

  // Publish the banner's height so the WhatsApp button can sit above it instead of on top of it.
  useEffect(() => {
    const root = document.documentElement;
    const el = barRef.current;
    if (!visible || !el) {
      root.style.removeProperty('--cookie-h');
      return;
    }
    const sync = () => root.style.setProperty('--cookie-h', `${el.offsetHeight}px`);
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => {
      ro.disconnect();
      root.style.removeProperty('--cookie-h');
    };
  }, [visible, showManage]);

  if (!visible) return null;

  return (
    <div className="cookie-banner" ref={barRef}>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2.5 sm:py-4">
        {!showManage ? (
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-4 justify-between">
            <p className="text-offwhite/70 text-[11px] sm:text-xs leading-snug sm:leading-relaxed max-w-2xl">
              {t(
                'Utilizamos cookies para mejorar su experiencia. Al continuar, acepta nuestra política de privacidad.',
                'We use cookies to enhance your experience. By continuing, you agree to our privacy policy.'
              )}{' '}
              <a href="/privacy-policy" className="text-gold underline underline-offset-2 hover:opacity-80">
                {t('Más información', 'Learn more')}
              </a>
            </p>
            <div className="flex items-center justify-between w-full sm:w-auto gap-3 flex-shrink-0 whitespace-nowrap">
              <button
                onClick={() => setShowManage(true)}
                className="text-offwhite/50 text-2xs tracking-wide uppercase hover:text-offwhite transition-colors"
              >
                {t('Administrar', 'Manage')}
              </button>
              <button
                onClick={rejectNonEssential}
                className="text-offwhite/50 text-2xs tracking-wide uppercase hover:text-offwhite transition-colors"
              >
                {t('Rechazar no esenciales', 'Reject Non-Essential')}
              </button>
              <button
                onClick={acceptAll}
                className="bg-gold text-navy text-2xs tracking-wide uppercase px-4 py-1.5 sm:px-5 sm:py-2 font-semibold hover:bg-gold-light transition-colors"
              >
                {t('Aceptar todo', 'Accept all')}
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <p className="text-offwhite/70 text-xs font-semibold tracking-wide uppercase">
              {t('Gestionar preferencias', 'Manage preferences')}
            </p>
            <div className="flex flex-col gap-3">
              {/* Essential - always on */}
              <div className="flex items-center justify-between">
                <span className="text-offwhite/60 text-xs">{t('Esenciales (siempre activas)', 'Essential (always on)')}</span>
                <div className="w-8 h-4 bg-offwhite/20 rounded-full opacity-50 cursor-not-allowed" />
              </div>
              {/* Analytics */}
              <div className="flex items-center justify-between">
                <span className="text-offwhite/60 text-xs">{t('Analíticas', 'Analytics')}</span>
                <button
                  onClick={() => setAnalytics(!analytics)}
                  className={`w-8 h-4 rounded-full transition-colors ${analytics ? 'bg-gold' : 'bg-offwhite/20'}`}
                />
              </div>
              {/* Marketing */}
              <div className="flex items-center justify-between">
                <span className="text-offwhite/60 text-xs">{t('Marketing', 'Marketing')}</span>
                <button
                  onClick={() => setMarketing(!marketing)}
                  className={`w-8 h-4 rounded-full transition-colors ${marketing ? 'bg-gold' : 'bg-offwhite/20'}`}
                />
              </div>
            </div>
            <div className="flex gap-3">
              <button
                onClick={saveManaged}
                className="bg-gold text-navy text-2xs tracking-wide uppercase px-5 py-2 font-semibold hover:bg-gold-light transition-colors"
              >
                {t('Guardar', 'Save')}
              </button>
              <button
                onClick={() => setShowManage(false)}
                className="text-offwhite/50 text-2xs tracking-wide uppercase hover:text-offwhite transition-colors"
              >
                {t('Volver', 'Back')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}