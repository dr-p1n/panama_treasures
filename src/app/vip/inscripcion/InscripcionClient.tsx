'use client';
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { LanguageProvider, useLanguage } from '@/context/LanguageContext';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import CookieBanner from '@/components/CookieBanner';
import { CONSENT_TEXT, EMAIL_CONSENT_TEXT, INTERESTS } from '@/lib/vip-signup-logic';
import { trackedWhatsAppHref } from '@/lib/tracking';

type FormState = 'idle' | 'sending' | 'done' | 'error';

function InscripcionContent() {
  const { t, lang } = useLanguage();
  const [state, setState] = useState<FormState>('idle');
  const [problem, setProblem] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});

  // The personal link is /vip/inscripcion#t=CODE. What follows # never reaches a server log. null until it has been read.
  const [token, setToken] = useState<string | null>(null);
  useEffect(() => {
    const read = () => setToken(/(?:^|[#&])t=([0-9A-Za-z-]+)/.exec(window.location.hash)?.[1] ?? '');
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);

  const label: Record<(typeof INTERESTS)[number], string> = {
    watch: t('Relojes', 'Watches'),
    jewelry: t('Joyas', 'Jewellery'),
    gem: t('Gemas', 'Gems'),
    collectible: t('Coleccionables', 'Collectibles'),
  };
  const wa = trackedWhatsAppHref({ channel: 'sell-to-us', message: t('Hola, quiero ser un Hunter.', 'Hello, I would like to become a Hunter.') });
  const err = (k: string) =>
    fields[k] ? <p className="mt-1 text-xs text-gold" role="alert">{k === 'consent' ? t('Debes aceptar para continuar.', 'You must accept to continue.') : t('Revisa este campo.', 'Please check this field.')}</p> : null;

  async function submit(ev: React.FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    if (state === 'sending') return;
    const data = new FormData(ev.currentTarget);
    setState('sending'); setProblem(''); setFields({});
    try {
      const res = await fetch('/api/vip/signup', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          token, name: data.get('name'), whatsapp: data.get('whatsapp'), email: data.get('email') ?? '', interests: data.getAll('interests'),
          consent: data.get('consent') === 'on', emailConsent: data.get('emailConsent') === 'on', website: data.get('website') ?? '', lang,
        }),
      });
      const out = await res.json().catch(() => ({}));
      if (res.ok && out.ok) { setState('done'); return; }
      setState('error');
      setFields(out.fields ?? {});
      setProblem(
        res.status === 403
          ? t('Este enlace no corresponde a ese número de WhatsApp o ya se usó. Revisa el número o escríbenos.', 'This link does not match that WhatsApp number or was already used. Check the number or message us.')
          : res.status === 400
          ? t('Revisa los campos marcados.', 'Please check the marked fields.')
          : res.status === 429
            ? t('Hay muchas solicitudes en este momento. Intenta en un minuto o escríbenos por WhatsApp.', 'There are many requests right now. Try again in a minute or message us on WhatsApp.')
            : t('No pudimos enviar tu solicitud. Intenta de nuevo o escríbenos por WhatsApp.', 'We could not send your request. Try again or message us on WhatsApp.')
      );
    } catch {
      setState('error');
      setProblem(t('Sin conexión. Intenta de nuevo.', 'No connection. Please try again.'));
    }
  }

  const check = 'flex items-start gap-3 text-sm text-offwhite/80 leading-relaxed cursor-pointer';
  const box = 'mt-1 h-5 w-5 flex-none accent-gold';
  const caption = 'text-xs uppercase tracking-widest text-offwhite/60';

  return (
    <div className="page-enter min-h-screen bg-navy">
      <Header />
      <section className="pt-32 pb-16 px-6">
        <div className="max-w-xl mx-auto">
          <p className="text-2xs text-gold-dark tracking-ultra uppercase mb-5">Hunters · {t('Solo por invitación', 'By invitation only')}</p>
          <h1 className="font-display text-4xl md:text-5xl text-offwhite font-light leading-tight mb-4">{t('Conviértete en un Hunter', 'Become a Hunter')}</h1>
          <ul className="text-offwhite/80 leading-relaxed mb-5 list-disc pl-5 marker:text-gold space-y-1">
            <li>{t('Desafío semanal de los Hunters.', 'The Hunters’ weekly challenge.')}</li>
            <li>{t('Recompensas exclusivas para Hunters.', 'Exclusive rewards for Hunters.')}</li>
          </ul>
          <p className="text-offwhite/60 leading-relaxed mb-8">
            {t('Panama Treasures te invita a formar parte de su corte gracias a tu confianza. Comparte tus datos y te podrás unir al grupo de Hunters, donde tendrás acceso exclusivo al catálogo privado y exclusivo del grupo.', 'Panama Treasures invites you to join its court, thanks to your trust. Share your details and you will be able to join the Hunters group, where you will have exclusive access to the group’s private and exclusive catalogue.')}
          </p>

          {token === null ? null : token === '' ? (
            <div className="border border-gold/30 p-6">
              <p className="text-offwhite/80">{t('La inscripción es solo con el enlace personal que envía Panama Treasures. Si recibiste uno, ábrelo desde ese mensaje.', 'Sign-up works only with the personal link Panama Treasures sends. If you received one, open it from that message.')}</p>
              <a href={wa} rel="nofollow" className="btn-primary inline-block mt-5 px-6 py-3 text-sm tracking-wide">{t('Escribir por WhatsApp', 'Message us on WhatsApp')}</a>
            </div>
          ) : state === 'done' ? (
            <div role="status" className="border border-gold/40 p-6">
              <p className="text-offwhite">{t('Solicitud recibida. La tienda la revisará y te escribirá por WhatsApp.', 'Request received. The shop will review it and message you on WhatsApp.')}</p>
              <a href={wa} rel="nofollow" className="btn-primary inline-block mt-5 px-6 py-3 text-sm tracking-wide">{t('Escribir por WhatsApp', 'Message us on WhatsApp')}</a>
            </div>
          ) : (
            <form onSubmit={submit} noValidate className="space-y-6">
              <label className="block">
                <span className={caption}>{t('Nombre', 'Name')}</span>
                <input name="name" type="text" required autoComplete="name" maxLength={100} className="form-input" />
                {err('name')}
              </label>
              <label className="block">
                <span className={caption}>WhatsApp</span>
                <input name="whatsapp" type="tel" required autoComplete="tel" inputMode="tel" maxLength={30} placeholder="+507 6000 0000" className="form-input" />
                {err('whatsapp')}
              </label>
              <label className="block">
                <span className={caption}>{t('Correo (opcional)', 'E-mail (optional)')}</span>
                <input name="email" type="email" autoComplete="email" maxLength={254} className="form-input" />
                {err('email')}
              </label>
              <fieldset>
                <legend className={`${caption} mb-2`}>{t('¿Qué te interesa?', 'What are you interested in?')}</legend>
                <div className="grid grid-cols-2 gap-3">
                  {INTERESTS.map((k) => (
                    <label key={k} className={check}><input name="interests" type="checkbox" value={k} className={box} /><span>{label[k]}</span></label>
                  ))}
                </div>
                {err('interests')}
              </fieldset>

              <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
                <label>Website<input name="website" type="text" tabIndex={-1} autoComplete="off" /></label>
              </div>

              <div className="space-y-4">
                <div>
                  <label className={check}><input name="consent" type="checkbox" required className={box} /><span>{CONSENT_TEXT[lang]}</span></label>
                  {err('consent')}
                </div>
                <label className={check}>
                  <input name="emailConsent" type="checkbox" className={box} />
                  <span>{EMAIL_CONSENT_TEXT[lang]} <span className="text-offwhite/50">{t('(Opcional)', '(Optional)')}</span></span>
                </label>
                <p className="ml-8 text-xs text-offwhite/50">
                  <Link href="/privacy-policy" className="underline hover:text-gold">{t('Política de privacidad', 'Privacy policy')}</Link>{' · '}
                  <Link href="/arco-rights" className="underline hover:text-gold">{t('Derechos ARCO', 'ARCO rights')}</Link>
                </p>
              </div>

              {state === 'error' ? <p role="alert" className="text-sm text-gold">{problem}{' '}<a href={wa} rel="nofollow" className="underline underline-offset-4">WhatsApp</a></p> : null}
              <button type="submit" disabled={state === 'sending'} className="btn-primary w-full">
                {state === 'sending' ? t('Enviando…', 'Sending…') : t('Enviar solicitud', 'Send request')}
              </button>
            </form>
          )}
        </div>
      </section>
      <Footer />
      <CookieBanner />
    </div>
  );
}

export default function InscripcionClient() {
  return (
    <LanguageProvider>
      <InscripcionContent />
    </LanguageProvider>
  );
}
