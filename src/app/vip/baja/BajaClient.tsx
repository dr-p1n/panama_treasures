'use client';
import React, { useEffect, useState } from 'react';
import { LanguageProvider, useLanguage } from '@/context/LanguageContext';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import CookieBanner from '@/components/CookieBanner';
import { trackedWhatsAppHref } from '@/lib/tracking';

type State = 'ready' | 'sending' | 'done' | 'error' | 'missing';

function BajaContent() {
  const { t } = useLanguage();
  const [state, setState] = useState<State>('missing');
  const [token, setToken] = useState('');

  useEffect(() => {
    // The e-mail link is /vip/baja#t=TOKEN. What follows # never reaches a server or a log; it is read here and removed from the address bar.
    const m = /(?:^|[#&])t=([^&]+)/.exec(window.location.hash);
    if (m) {
      history.replaceState(null, '', window.location.pathname);
      setToken(decodeURIComponent(m[1]));
      setState('ready');
    }
  }, []);

  async function unsubscribe() {
    setState('sending');
    try {
      const res = await fetch('/api/vip/unsubscribe', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ t: token }) });
      setState(res.ok ? 'done' : 'error');
    } catch {
      setState('error');
    }
  }

  const wa = trackedWhatsAppHref({ channel: 'sell-to-us', message: t('Hola, quisiera dejar de recibir e-mails de Panama Treasures.', 'Hello, I would like to stop receiving e-mails from Panama Treasures.') });

  return (
    <div className="page-enter min-h-screen bg-navy">
      <Header />
      <section className="pt-32 pb-20 px-6">
        <div className="max-w-md mx-auto">
          <h1 className="font-display text-3xl text-offwhite font-light leading-tight mb-6">{t('Darse de baja del e-mail', 'Unsubscribe from e-mail')}</h1>
          {state === 'done' ? (
            <p role="status" className="text-offwhite/80 leading-relaxed">
              {t('Listo. No volveremos a escribirle por e-mail. Si fue un error, avise a Panama Treasures y lo reactivamos.', 'Done. We will not e-mail you again. If this was a mistake, tell Panama Treasures and we will switch it back on.')}
            </p>
          ) : state === 'missing' ? (
            <p className="text-offwhite/70 leading-relaxed">
              {t('Este enlace no es válido. Abra el enlace del e-mail que recibió, o escríbanos y lo hacemos por usted.', 'This link is not valid. Open the link in the e-mail you received, or message us and we will do it for you.')}{' '}
              <a href={wa} rel="nofollow" className="text-gold underline underline-offset-4">{t('Escribir por WhatsApp', 'Message us on WhatsApp')}</a>
            </p>
          ) : (
            <>
              <p className="text-offwhite/70 leading-relaxed mb-8">
                {t('Si lo confirma, dejaremos de enviarle invitaciones y avisos por e-mail. Sus datos se conservan solo para atenderle, y puede ejercer sus derechos de acceso, rectificación, cancelación y oposición (ARCO) cuando quiera.', 'If you confirm, we will stop sending you invitations and announcements by e-mail. Your details are kept only to serve you, and you can exercise your access, rectification, cancellation and opposition (ARCO) rights at any time.')}
              </p>
              {state === 'error' ? (
                <p role="alert" className="text-sm text-gold mb-4">
                  {t('No pudimos completar la baja. Intente de nuevo en un minuto o escríbanos por WhatsApp.', 'We could not complete the unsubscribe. Try again in a minute or message us on WhatsApp.')}{' '}
                  <a href={wa} rel="nofollow" className="underline underline-offset-4">{t('Escribir por WhatsApp', 'Message us on WhatsApp')}</a>
                </p>
              ) : null}
              <button type="button" onClick={() => void unsubscribe()} disabled={state === 'sending'} className="btn-primary w-full">
                {state === 'sending' ? t('Enviando…', 'Sending…') : t('Darme de baja', 'Unsubscribe me')}
              </button>
            </>
          )}
        </div>
      </section>
      <Footer />
      <CookieBanner />
    </div>
  );
}

export default function BajaClient() {
  return (
    <LanguageProvider>
      <BajaContent />
    </LanguageProvider>
  );
}
