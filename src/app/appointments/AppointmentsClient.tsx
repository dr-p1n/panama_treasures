'use client';
import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { LanguageProvider, useLanguage } from '@/context/LanguageContext';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import CookieBanner from '@/components/CookieBanner';
import { CONSENT_TEXT, type Kind } from '@/lib/appointment-logic';
import { trackedWhatsAppHref } from '@/lib/tracking';

type Slot = { start: number; free: number };
type Load = 'loading' | 'ready' | 'unavailable';
type FormState = 'idle' | 'sending' | 'done' | 'error';

const dayKey = (ms: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Panama' }).format(new Date(ms)); // 2026-11-18
const fmt = (ms: number, lang: 'es' | 'en', o: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(lang === 'es' ? 'es' : 'en-US', { timeZone: 'America/Panama', hourCycle: 'h23', ...o }).format(new Date(ms));

function AppointmentsContent() {
  const { t, lang } = useLanguage();
  const [load, setLoad] = useState<Load>('loading');
  const [slots, setSlots] = useState<Slot[]>([]);
  const [kind, setKind] = useState<Kind>('view');
  const [piece, setPiece] = useState('');
  const [pieceSlug, setPieceSlug] = useState('');
  const [vip, setVip] = useState('');
  const [day, setDay] = useState('');
  const [slot, setSlot] = useState<number | null>(null);
  const [state, setState] = useState<FormState>('idle');
  const [problem, setProblem] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});

  useEffect(() => {
    // A watch page can link here with ?piece=<slug>; it is sent as the piece to see.
    const q = new URLSearchParams(window.location.search);
    const p = q.get('piece');
    if (p && /^[a-z0-9][a-z0-9-]{2,79}$/.test(p)) setPieceSlug(p);
    if (q.get('type') === 'sell') setKind('sell');
    // From the VIP page: /appointments#vip=CODE (a fragment, so the code never reaches a log). It rides along with the request.
    const v = /(?:^|[#&])vip=([^&]+)/.exec(window.location.hash);
    if (v) setVip(decodeURIComponent(v[1]));
    let off = false;
    fetch('/api/appointments', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => { if (!off) { setSlots(d.slots ?? []); setLoad('ready'); } })
      .catch(() => { if (!off) setLoad('unavailable'); });
    return () => { off = true; };
  }, []);

  const days = useMemo(() => {
    const m = new Map<string, Slot[]>();
    for (const s of slots) { const k = dayKey(s.start); m.set(k, [...(m.get(k) ?? []), s]); }
    return Array.from(m.entries());
  }, [slots]);
  const hours = days.find(([k]) => k === day)?.[1] ?? [];

  const waHref = trackedWhatsAppHref({
    itemSlug: pieceSlug || undefined,
    channel: 'sell-to-us',
    message: t('Hola, quisiera agendar una cita en el cuarto VIP.', 'Hello, I would like to book an appointment in the VIP room.'),
  });

  async function submit(ev: React.FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    if (state === 'sending') return;
    if (slot == null) { setState('error'); setProblem(t('Elija un día y una hora.', 'Choose a day and a time.')); return; }
    const data = new FormData(ev.currentTarget);
    setState('sending'); setProblem(''); setFields({});
    try {
      const res = await fetch('/api/appointments', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          kind, slot,
          piece: kind === 'sell' ? piece : pieceSlug,
          name: data.get('name'), whatsapp: data.get('whatsapp'), email: data.get('email') ?? '', message: data.get('message') ?? '',
          website: data.get('website') ?? '', consent: data.get('consent') === 'on', lang, ...(vip ? { vip } : {}),
        }),
      });
      const out = await res.json().catch(() => ({}));
      if (res.ok && out.ok) { setState('done'); return; }
      setState('error');
      if (res.status === 400 && out.fields) { setFields(out.fields); setProblem(t('Revise los campos marcados.', 'Please check the highlighted fields.')); }
      else if (res.status === 409) { setProblem(t('Ese horario ya se llenó. Elija otro.', 'That time has just filled up. Please choose another.')); setSlot(null); }
      else if (res.status === 429) setProblem(t('Hay muchas solicitudes en este momento. Intente de nuevo en un minuto.', 'There are many requests right now. Please try again in a minute.'));
      else setProblem(t('No pudimos guardar su solicitud. Intente de nuevo o escríbanos por WhatsApp.', 'We could not save your request. Please try again or message us on WhatsApp.'));
    } catch {
      setState('error');
      setProblem(t('Sin conexión. Revise su internet e intente de nuevo.', 'No connection. Check your internet and try again.'));
    }
  }

  const err = (k: string) => (fields[k] ? <p className="mt-1 text-xs text-gold" role="alert">{k === 'consent' ? t('Debe aceptar para continuar.', 'You must accept to continue.') : t('Revise este campo.', 'Please check this field.')}</p> : null);
  const choice = (active: boolean) => `px-4 py-3 text-sm border transition-colors ${active ? 'bg-gold/15 text-gold border-gold/50' : 'text-offwhite/70 border-gold/20 hover:text-offwhite'}`;

  return (
    <div className="page-enter min-h-screen bg-navy">
      <Header />
      <section className="pt-32 pb-16 px-6">
        <div className="max-w-xl mx-auto">
          <p className="text-2xs text-gold-dark tracking-ultra uppercase mb-5">{t('Cuarto VIP', 'VIP room')}</p>
          <h1 className="font-display text-4xl md:text-5xl text-offwhite font-light leading-tight mb-4">{t('Agende una cita', 'Book an appointment')}</h1>
          <p className="text-offwhite/60 leading-relaxed mb-8">
            {t(
              'Elija el tipo de cita y un horario. Esto es una solicitud: la cita queda confirmada cuando la tienda le escriba por WhatsApp.',
              'Choose the kind of appointment and a time. This is a request: the appointment is confirmed when the shop messages you on WhatsApp.'
            )}
          </p>

          {state === 'done' ? (
            <div role="status" className="border border-gold/40 p-6">
              <p className="text-offwhite">{t('Solicitud recibida. La tienda le confirmará por WhatsApp; hasta entonces la cita no está confirmada.', 'Request received. The shop will confirm on WhatsApp; until then the appointment is not confirmed.')}</p>
              <a href={waHref} rel="nofollow" className="btn-primary inline-block mt-5 px-6 py-3 text-sm tracking-wide">{t('Escribir por WhatsApp', 'Message us on WhatsApp')}</a>
            </div>
          ) : load === 'unavailable' ? (
            <div role="status" className="border border-gold/30 p-6">
              <p className="text-offwhite/80">{t('El calendario no está disponible en este momento. Escríbanos por WhatsApp y coordinamos su cita.', 'The calendar is not available right now. Message us on WhatsApp and we will arrange your appointment.')}</p>
              <a href={waHref} rel="nofollow" className="btn-primary inline-block mt-5 px-6 py-3 text-sm tracking-wide">{t('Escribir por WhatsApp', 'Message us on WhatsApp')}</a>
            </div>
          ) : (
            <form onSubmit={submit} noValidate className="space-y-6">
              {vip ? <p className="text-xs text-gold tracking-wide-lg uppercase">{t('Invitación de Hunter: su solicitud llegará marcada a la tienda.', 'Hunter invitation: your request will reach the shop marked as an invitation.')}</p> : null}
              <fieldset>
                <legend className="text-xs uppercase tracking-widest text-offwhite/60 mb-2">{t('Tipo de cita', 'Kind of appointment')}</legend>
                <div className="grid grid-cols-2 gap-3">
                  <button type="button" aria-pressed={kind === 'view'} onClick={() => setKind('view')} className={choice(kind === 'view')}>{t('Ver una pieza', 'See a piece')}</button>
                  <button type="button" aria-pressed={kind === 'sell'} onClick={() => setKind('sell')} className={choice(kind === 'sell')}>{t('Vender mi pieza', 'Sell my piece')}</button>
                </div>
                {kind === 'view' && pieceSlug ? <p className="mt-2 text-xs text-offwhite/50">{t('Pieza: ', 'Piece: ')}<Link href={`/product/${pieceSlug}`} className="underline hover:text-gold">{pieceSlug}</Link></p> : null}
              </fieldset>

              {kind === 'sell' ? (
                <label className="block">
                  <span className="text-xs uppercase tracking-widest text-offwhite/60">{t('¿Qué pieza trae? (marca, modelo)', 'Which piece are you bringing? (brand, model)')}</span>
                  <input type="text" value={piece} onChange={(e) => setPiece(e.target.value)} maxLength={200} className="form-input" />
                </label>
              ) : null}

              <fieldset>
                <legend className="text-xs uppercase tracking-widest text-offwhite/60 mb-2">{t('Día', 'Day')}</legend>
                {load === 'loading' ? <p className="text-offwhite/50 text-sm">{t('Cargando horarios…', 'Loading times…')}</p> : days.length === 0 ? (
                  <p className="text-offwhite/60 text-sm">{t('No hay horarios libres por ahora. Escríbanos por WhatsApp.', 'No free times right now. Message us on WhatsApp.')}{' '}<a href={waHref} rel="nofollow" className="underline hover:text-gold">WhatsApp</a></p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {days.map(([k, list]) => (
                      <button key={k} type="button" aria-pressed={day === k} onClick={() => { setDay(k); setSlot(null); }} className={choice(day === k)}>
                        {fmt(list[0].start, lang, { weekday: 'short', day: 'numeric', month: 'short' })}
                      </button>
                    ))}
                  </div>
                )}
              </fieldset>

              {hours.length ? (
                <fieldset>
                  <legend className="text-xs uppercase tracking-widest text-offwhite/60 mb-2">{t('Hora (hora de Panamá)', 'Time (Panama time)')}</legend>
                  <div className="flex flex-wrap gap-2">
                    {hours.map((s) => (
                      <button key={s.start} type="button" aria-pressed={slot === s.start} onClick={() => setSlot(s.start)} className={choice(slot === s.start)}>
                        {fmt(s.start, lang, { hour: 'numeric', minute: '2-digit', hour12: lang === 'en' })}
                      </button>
                    ))}
                  </div>
                </fieldset>
              ) : null}

              <label className="block">
                <span className="text-xs uppercase tracking-widest text-offwhite/60">{t('Nombre', 'Name')}</span>
                <input name="name" type="text" required autoComplete="name" maxLength={100} className="form-input" />
                {err('name')}
              </label>
              <label className="block">
                <span className="text-xs uppercase tracking-widest text-offwhite/60">WhatsApp</span>
                <input name="whatsapp" type="tel" required autoComplete="tel" inputMode="tel" placeholder="+507 6000 0000" className="form-input" />
                {err('whatsapp')}
              </label>
              <label className="block">
                <span className="text-xs uppercase tracking-widest text-offwhite/60">{t('Correo (opcional)', 'E-mail (optional)')}</span>
                <input name="email" type="email" autoComplete="email" maxLength={254} className="form-input" />
                {err('email')}
              </label>
              <label className="block">
                <span className="text-xs uppercase tracking-widest text-offwhite/60">{t('Mensaje (opcional)', 'Message (optional)')}</span>
                <textarea name="message" rows={3} maxLength={1000} className="form-input" />
              </label>

              <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
                <label>Website<input name="website" type="text" tabIndex={-1} autoComplete="off" /></label>
              </div>

              <div>
                <label className="flex items-start gap-3 text-sm text-offwhite/80 leading-relaxed cursor-pointer">
                  <input name="consent" type="checkbox" required className="mt-1 h-5 w-5 flex-none accent-gold" />
                  <span>{CONSENT_TEXT[lang]}</span>
                </label>
                {err('consent')}
                <p className="mt-2 ml-8 text-xs text-offwhite/50">
                  <Link href="/privacy-policy" className="underline hover:text-gold">{t('Política de privacidad', 'Privacy policy')}</Link>{' · '}
                  <Link href="/arco-rights" className="underline hover:text-gold">{t('Derechos ARCO', 'ARCO rights')}</Link>
                </p>
              </div>

              {problem ? <p role="alert" className="text-sm text-gold">{problem}</p> : null}
              <button type="submit" disabled={state === 'sending' || load !== 'ready'} className="btn-primary w-full">
                {state === 'sending' ? t('Enviando…', 'Sending…') : t('Solicitar cita', 'Request appointment')}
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

export default function AppointmentsClient() {
  return (
    <LanguageProvider>
      <AppointmentsContent />
    </LanguageProvider>
  );
}
