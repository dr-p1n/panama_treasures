'use client';
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { LanguageProvider, useLanguage } from '@/context/LanguageContext';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import CookieBanner from '@/components/CookieBanner';
import AppImage from '@/components/ui/AppImage';
import { formatPrice } from '@/data/watches';
import { formatCode, normalizeCode, type MenuEntry } from '@/lib/vip-logic';
import { trackedWhatsAppHref } from '@/lib/tracking';

type Phase = 'gate' | 'opening' | 'menu' | 'unavailable';

function VipContent() {
  const { t, lang } = useLanguage();
  const [phase, setPhase] = useState<Phase>('gate');
  const [typed, setTyped] = useState('');
  const [error, setError] = useState('');
  const [code, setCode] = useState('');
  const [entries, setEntries] = useState<MenuEntry[]>([]);

  async function open(raw: string) {
    const c = normalizeCode(raw);
    if (!c) { setError(t('Ese código no es válido. Revise que tenga 12 caracteres.', 'That code is not valid. Check that it has 12 characters.')); return; }
    setPhase('opening');
    setError('');
    try {
      const res = await fetch('/api/vip/menu', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: c }) });
      const out = await res.json().catch(() => ({}));
      if (res.ok && out.ok) { setCode(c); setEntries(out.entries ?? []); setPhase('menu'); return; }
      if (res.status === 404) { setPhase('gate'); setError(t('Esa invitación no es válida o ya no está activa.', 'That invitation is not valid or is no longer active.')); return; }
      setPhase('unavailable');
    } catch {
      setPhase('unavailable');
    }
  }

  useEffect(() => {
    // The invite link is /vip#t=CODE. What follows # never reaches a server or a log; it is read here and removed from the address bar.
    const m = /(?:^|[#&])t=([^&]+)/.exec(window.location.hash);
    if (m) {
      history.replaceState(null, '', window.location.pathname);
      setTyped(decodeURIComponent(m[1]));
      void open(decodeURIComponent(m[1]));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pick = (es: string, en: string) => (lang === 'es' ? es || en : en || es);
  const untilLabel = (ms: number) => new Intl.DateTimeFormat(lang === 'es' ? 'es' : 'en', { timeZone: 'America/Panama', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(ms));
  const specLine = (e: MenuEntry) =>
    [
      e.reference ? `${t('Ref.', 'Ref.')} ${e.reference}` : '',
      e.caseSizeMm > 0 ? `${e.caseSizeMm} mm` : '',
      e.movement ? ({ Automatic: t('Automático', 'Automatic'), Quartz: t('Cuarzo', 'Quartz'), Mechanic: t('Mecánico', 'Mechanical') } as Record<string, string>)[e.movement] ?? '' : '',
      e.hasBox ? t('Con caja', 'With box') : '',
      e.hasPapers ? t('Con papeles', 'With papers') : '',
    ].filter(Boolean).join(' · ');
  const wa = trackedWhatsAppHref({ channel: 'sell-to-us', message: t('Hola, recibí una invitación VIP y quisiera consultar.', 'Hello, I received a VIP invitation and would like to enquire.') });

  return (
    <div className="page-enter min-h-screen bg-navy">
      <Header />
      <section className="pt-32 pb-20 px-6">
        <div className="max-w-3xl mx-auto">
          <p className="text-2xs text-gold-dark tracking-ultra uppercase mb-5">{t('Solo por invitación', 'By invitation only')}</p>
          <h1 className="font-display text-4xl md:text-5xl text-offwhite font-light leading-tight mb-4">{t('Círculo VIP', 'VIP circle')}</h1>

          {phase !== 'menu' ? (
            <div className="max-w-md">
              <p className="text-offwhite/60 leading-relaxed mb-8">
                {t('Este espacio es para clientes invitados por Panama Treasures. Ingrese el código de su invitación.', 'This space is for clients invited by Panama Treasures. Enter the code from your invitation.')}
              </p>
              {phase === 'unavailable' ? (
                <div role="status" className="border border-gold/30 p-6">
                  <p className="text-offwhite/80">{t('No pudimos abrir el menú en este momento. Intente de nuevo en un minuto o escríbanos por WhatsApp.', 'We could not open the menu right now. Try again in a minute or message us on WhatsApp.')}</p>
                  <a href={wa} rel="nofollow" className="btn-primary inline-block mt-5 px-6 py-3 text-sm tracking-wide">{t('Escribir por WhatsApp', 'Message us on WhatsApp')}</a>
                </div>
              ) : (
                <form onSubmit={(e) => { e.preventDefault(); void open(typed); }} noValidate className="space-y-5">
                  <label className="block">
                    <span className="text-xs uppercase tracking-widest text-offwhite/60">{t('Código de invitación', 'Invitation code')}</span>
                    <input value={typed} onChange={(e) => setTyped(e.target.value)} type="text" inputMode="text" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={20} placeholder="XXXX-XXXX-XXXX" className="form-input tracking-widest" />
                  </label>
                  {error ? <p role="alert" className="text-sm text-gold">{error}</p> : null}
                  <button type="submit" disabled={phase === 'opening'} className="btn-primary w-full">{phase === 'opening' ? t('Abriendo…', 'Opening…') : t('Entrar', 'Enter')}</button>
                </form>
              )}
            </div>
          ) : (
            <div>
              <p className="text-offwhite/60 leading-relaxed mb-8">
                {t('Piezas y ofertas reservadas para usted. Esta página es privada: por favor no comparta el enlace.', 'Pieces and offers reserved for you. This page is private: please do not share the link.')}
              </p>
              <div className="flex flex-wrap gap-3 mb-10">
                <Link href={`/appointments#vip=${code}`} className="btn-primary px-6 py-3 text-sm tracking-wide">{t('Agendar una cita privada', 'Book a private appointment')}</Link>
                <a href={wa} rel="nofollow" className="btn-outline px-6 py-3 text-sm tracking-wide">{t('Escribir por WhatsApp', 'Message us on WhatsApp')}</a>
              </div>
              {entries.length === 0 ? (
                <p className="text-offwhite/60">{t('Por ahora no hay nada nuevo en el menú. Vuelva pronto.', 'There is nothing new on the menu right now. Please check back soon.')}</p>
              ) : (
                <ul className="divide-y divide-gold/10 border-y border-gold/10">
                  {entries.map((e) => (
                    <li key={e.id} className="py-6 grid gap-4 md:grid-cols-[160px_1fr_auto] items-start">
                      {e.image ? (
                        <div className="relative w-full md:w-[160px] aspect-square bg-navy-light overflow-hidden">
                          <AppImage src={e.image} alt={pick(e.titleEs, e.titleEn)} fill sizes="160px" className="object-cover" unoptimized />
                        </div>
                      ) : <div className="hidden md:block" />}
                      <div>
                        <p className="text-2xs text-gold tracking-wide-lg uppercase mb-1">{e.kind === 'offer' ? t('Oferta', 'Offer') : t('Pieza', 'Piece')}</p>
                        <h2 className="font-display text-2xl text-offwhite mb-2">{pick(e.titleEs, e.titleEn)}</h2>
                        {specLine(e) ? <p className="text-offwhite/60 text-sm mb-2">{specLine(e)}</p> : null}
                        {e.reservedUntil != null ? <p className="text-2xs text-gold tracking-wide-lg uppercase mb-2">{t(`Reservado para usted hasta el ${untilLabel(e.reservedUntil)}`, `Reserved for you until ${untilLabel(e.reservedUntil)}`)}</p> : null}
                        {pick(e.bodyEs, e.bodyEn) ? <p className="text-offwhite/70 leading-relaxed whitespace-pre-line">{pick(e.bodyEs, e.bodyEn)}</p> : null}
                      </div>
                      <div className="md:text-right">
                        <p className="text-gold text-xl font-display">{e.priceUsd != null ? formatPrice(e.priceUsd) : t('Consultar', 'Ask')}</p>
                        <a
                          href={trackedWhatsAppHref({ channel: 'sell-to-us', message: `${t('Hola, me interesa de la invitación VIP:', 'Hello, I am interested in this from the VIP invitation:')} ${pick(e.titleEs, e.titleEn)}` })}
                          rel="nofollow" target="_blank" className="text-2xs text-gold tracking-wide-lg uppercase hover:text-offwhite transition-colors inline-block mt-3"
                        >{t('Consultar →', 'Enquire →')}</a>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              <p className="text-offwhite/60 text-xs mt-8">{t('Código', 'Code')} {formatCode(code)}</p>
            </div>
          )}
        </div>
      </section>
      <Footer />
      <CookieBanner />
    </div>
  );
}

export default function VipClient() {
  return (
    <LanguageProvider>
      <VipContent />
    </LanguageProvider>
  );
}
