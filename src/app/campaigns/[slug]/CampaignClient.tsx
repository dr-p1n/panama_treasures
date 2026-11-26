'use client';
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { LanguageProvider, useLanguage } from '@/context/LanguageContext';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import CookieBanner from '@/components/CookieBanner';
import AppImage from '@/components/ui/AppImage';
import { formatPrice } from '@/data/watches';
import type { Campaign } from '@/data/campaigns';
import { CONSENT_TEXT, countdownParts, originalPrice, percentOff, phaseAt, type Phase } from '@/lib/campaign-logic';
import { trackedWhatsAppHref } from '@/lib/tracking';

export interface CampaignPieceView {
  id: string;
  slug: string;
  brand: string;
  model: string;
  reference: string;
  image: string;
  caseSizeMm: number;
  status: 'Available' | 'Sold' | 'Reserved';
  catalogPriceUsd: number;
  /** The campaign price; null = the catalog price. */
  priceUsd: number | null;
  /** A previous price the shop confirmed was real; null = none is shown. */
  wasPriceUsd: number | null;
  /** Set for a piece of the second catalog (jewelry and gems); a watch leaves it out and renders exactly as before. */
  jewelry?: { titleEs: string; titleEn: string; typeEs: string; typeEn: string; detail: string };
}

/** The moment spelled out in Panama time, in the visitor's language. */
function when(ms: number, lang: 'es' | 'en'): string {
  const s = new Intl.DateTimeFormat(lang === 'es' ? 'es' : 'en-US', {
    timeZone: 'America/Panama', weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', hourCycle: 'h23',
  }).format(new Date(ms));
  return `${s} (${lang === 'es' ? 'hora de Panamá' : 'Panama time'})`;
}

/** Days, hours, minutes and seconds until `target`. The digits are decoration for the eye; screen readers get one calm sentence that changes once a minute. */
function Countdown({ target, label }: { target: number; label: string }) {
  const { t } = useLanguage();
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [target]);
  if (now == null) return null;
  const c = countdownParts(target, now);
  if (c.done) return null;
  const cells: [number, string][] = [[c.days, t('Días', 'Days')], [c.hours, t('Horas', 'Hours')], [c.minutes, t('Min', 'Min')], [c.seconds, t('Seg', 'Sec')]];
  const spoken = `${label} ${c.days} ${t('días', 'days')}, ${c.hours} ${t('horas', 'hours')}, ${c.minutes} ${t('minutos', 'minutes')}`;
  return (
    <div className="mt-6">
      <p className="text-2xs tracking-widest uppercase text-gold mb-3">{label}</p>
      <div className="mx-auto grid max-w-md grid-cols-4 gap-2 sm:gap-3" aria-hidden="true">
        {cells.map(([n, name]) => (
          <div key={name} className="border border-gold/40 bg-navy/60 px-1 py-3">
            <div className="font-display text-3xl sm:text-5xl text-offwhite tabular-nums">{String(n).padStart(2, '0')}</div>
            <div className="mt-1 text-2xs tracking-widest uppercase text-gold">{name}</div>
          </div>
        ))}
      </div>
      <p className="sr-only" role="timer" aria-live="off">{spoken}</p>
    </div>
  );
}

function CampaignContent({ campaign, pieces }: { campaign: Campaign; pieces: CampaignPieceView[] }) {
  const { t, lang } = useLanguage();
  const pick = (es: string, en: string) => (lang === 'es' ? es || en : en || es);
  const paras = (es: string[], en: string[]) => (lang === 'es' ? (es.length ? es : en) : en.length ? en : es);

  // The phase is decided in the browser from the dates, so the page never needs a second publish to open or close.
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);
  const phase: Phase | null = now == null ? null : phaseAt(campaign, now);

  const title = pick(campaign.titleEs, campaign.titleEn);
  const subtitle = pick(campaign.subtitleEs, campaign.subtitleEn);
  const intro = paras(campaign.introEs, campaign.introEn);
  const terms = paras(campaign.termsEs, campaign.termsEn);
  const ctaLabel = pick(campaign.ctaLabelEs, campaign.ctaLabelEn) || t('Escríbanos por WhatsApp', 'Message us on WhatsApp');
  const ctaMessage = pick(campaign.ctaMessageEs, campaign.ctaMessageEn) || t(`Hola, quisiera información sobre ${title}.`, `Hello, I would like information about ${title}.`);
  const waHref = trackedWhatsAppHref({ channel: 'campaign', message: ctaMessage });
  const hero = campaign.heroImage;
  const formOpen = campaign.form != null && phase !== 'ended';

  const groups: { label: string; pieces: CampaignPieceView[] }[] = [];
  for (const p of pieces) {
    const label = p.jewelry ? (lang === 'es' ? p.jewelry.typeEs : p.jewelry.typeEn) : p.brand;
    const g = groups.find((x) => x.label === label);
    if (g) g.pieces.push(p); else groups.push({ label, pieces: [p] });
  }

  return (
    <div className="page-enter min-h-screen bg-navy">
      <Header />

      {/* Hero: the shop's own image when it uploaded one, otherwise plain black and gold. */}
      <section className="relative overflow-hidden border-b border-gold/10 pt-32 pb-14 px-6">
        {hero ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={hero} alt="" className="absolute inset-0 h-full w-full object-cover opacity-40" />
        ) : null}
        <div className="absolute inset-0 bg-gradient-to-b from-navy/60 via-navy/70 to-navy" aria-hidden="true" />
        <div className="relative max-w-4xl mx-auto text-center">
          <p className="text-2xs tracking-widest uppercase text-gold mb-4">Panama Treasures</p>
          <h1 className="font-display text-4xl md:text-6xl text-offwhite leading-tight">{title}</h1>
          {subtitle ? <p className="mt-4 text-lg text-offwhite/80">{subtitle}</p> : null}

          {phase === 'upcoming' && campaign.startsAt != null ? (
            <p className="mt-6 inline-block border border-gold/40 px-4 py-2 text-sm text-gold">
              {t('Comienza el ', 'Starts ')}{when(campaign.startsAt, lang)}
            </p>
          ) : null}
          {phase === 'live' && campaign.endsAt != null ? (
            <p className="mt-6 inline-block border border-gold/40 px-4 py-2 text-sm text-gold">
              {t('Disponible hasta el ', 'Available until ')}{when(campaign.endsAt, lang)}
            </p>
          ) : null}
          {phase === 'upcoming' && campaign.startsAt != null ? <Countdown target={campaign.startsAt} label={t('Comienza en', 'Starts in')} /> : null}
          {phase === 'live' && campaign.endsAt != null ? <Countdown target={campaign.endsAt} label={t('Termina en', 'Ends in')} /> : null}
          {phase === 'ended' ? (
            <p className="mt-6 inline-block border border-offwhite/30 px-4 py-2 text-sm text-offwhite/80">
              {t('Esta campaña ha finalizado. Los precios mostrados son los del catálogo.', 'This campaign has ended. Prices shown are the regular catalog prices.')}
            </p>
          ) : null}

          <div className="mt-8 flex flex-wrap justify-center gap-4">
            {formOpen ? (
              <a href="#registro" className="btn-primary px-8 py-3 text-sm tracking-wide">
                {t('Regístrese', 'Register')}
              </a>
            ) : null}
            <a href={waHref} className={formOpen ? 'border border-gold/50 text-gold px-8 py-3 text-sm tracking-wide hover:bg-gold/10 transition-colors' : 'btn-primary px-8 py-3 text-sm tracking-wide'} rel="nofollow">
              {ctaLabel}
            </a>
          </div>
        </div>
      </section>

      {intro.length ? (
        <section className="px-6 py-12">
          <div className="max-w-3xl mx-auto space-y-4 text-offwhite/80 leading-relaxed">
            {intro.map((p, i) => <p key={i}>{p}</p>)}
          </div>
        </section>
      ) : null}

      {pieces.length ? (
        <section className="px-6 pb-14">
          <div className="max-w-7xl mx-auto">
            <h2 className="font-display text-2xl text-offwhite mb-8">{t('Piezas de la campaña', 'Campaign pieces')}</h2>
            {/* A campaign over the whole inventory is grouped by brand (jewelry: by type), in the order the shop listed them. */}
            {groups.map((g) => (
              <div key={g.label} className="mb-10 last:mb-0">
                {groups.length > 1 ? <h3 className="font-display text-xl text-gold mb-4 border-b border-gold/10 pb-2">{g.label}</h3> : null}
                <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                  {g.pieces.map((p) => (
                    <PieceCard key={p.id} p={p} phase={phase} campaign={campaign} title={title} />
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {formOpen && campaign.form ? <RegistrationForm campaign={campaign} form={campaign.form} waHref={waHref} /> : null}

      {terms.length ? (
        <section className="px-6 py-12 border-t border-gold/10 bg-navy-mid">
          <div className="max-w-3xl mx-auto">
            <h2 className="font-display text-xl text-offwhite mb-4">{t('Términos y condiciones', 'Terms and conditions')}</h2>
            <div className="space-y-3 text-sm text-offwhite/70 leading-relaxed">
              {terms.map((p, i) => <p key={i}>{p}</p>)}
            </div>
            <p className="mt-6 text-xs text-offwhite/50">
              <Link href="/return-policy" className="underline hover:text-gold">{t('Política de devoluciones', 'Return policy')}</Link>
            </p>
          </div>
        </section>
      ) : null}

      <Footer />
      <CookieBanner />
    </div>
  );
}

function PieceCard({ p, phase, campaign, title }: { p: CampaignPieceView; phase: Phase | null; campaign: Campaign; title: string }) {
  const { t, lang } = useLanguage();
  const available = p.status === 'Available';
  const campaignPrice = phase === 'live' && p.priceUsd != null;
  const original = originalPrice(p);
  const off = original != null ? percentOff(original, p.priceUsd as number) : 0;
  const waHref = trackedWhatsAppHref({
    itemId: p.id,
    itemSlug: p.slug,
    channel: 'campaign',
    message: p.jewelry
      ? t(
          `Hola, me interesa ${p.jewelry.titleEs}${p.reference ? ` Ref. ${p.reference}` : ''} de la campaña ${title}.`,
          `Hello, I am interested in ${p.jewelry.titleEn}${p.reference ? ` ref. ${p.reference}` : ''} from the ${title} campaign.`,
        )
      : t(
          `Hola, me interesa el ${p.brand} ${p.model} Ref. ${p.reference} de la campaña ${title}.`,
          `Hello, I am interested in the ${p.brand} ${p.model} ref. ${p.reference} from the ${title} campaign.`,
        ),
  });
  const heading = p.jewelry ? (lang === 'es' ? p.jewelry.titleEs : p.jewelry.titleEn) : p.model;
  const eyebrow = p.jewelry ? (lang === 'es' ? p.jewelry.typeEs : p.jewelry.typeEn) : p.brand;

  return (
    <li className="panel-glass flex flex-col">
      <div className="relative aspect-square bg-navy-light">
        {p.image ? <AppImage src={p.image} alt={p.jewelry ? heading : `${p.brand} ${p.model} ${p.reference}`} fill sizes="(max-width: 640px) 100vw, 33vw" className="object-contain p-4" /> : null}
        {!available ? (
          <span className="absolute top-3 left-3 bg-navy/90 border border-offwhite/30 px-3 py-1 text-2xs uppercase tracking-widest text-offwhite/80">
            {p.status === 'Sold' ? t('Vendido', 'Sold') : t('Reservado', 'Reserved')}
          </span>
        ) : null}
      </div>
      <div className="p-5 flex-1 flex flex-col">
        <p className="text-2xs uppercase tracking-widest text-gold">{eyebrow}</p>
        <h3 className="font-display text-lg text-offwhite">{heading}</h3>
        <p className="text-xs text-offwhite/50">{p.jewelry ? [p.reference && `Ref. ${p.reference}`, p.jewelry.detail].filter(Boolean).join(' · ') : `Ref. ${p.reference} · ${p.caseSizeMm} mm`}</p>

        {/* The price: before the start the campaign price is not shown, so the page never advertises an offer that is not on yet. */}
        <div className="mt-4 min-h-[3.25rem]">
          {phase == null ? null : campaignPrice ? (
            <>
              <p className="text-2xl text-gold font-display">
                {formatPrice(p.priceUsd as number)}
                {off > 0 ? <span className="ml-3 align-middle border border-gold/50 px-2 py-0.5 text-2xs tracking-widest text-gold">−{off}%</span> : null}
              </p>
              {original != null ? (
                <p className="text-xs text-offwhite/50">
                  {p.wasPriceUsd != null ? t('Precio anterior: ', 'Previous price: ') : t('Precio original: ', 'Original price: ')}<s>{formatPrice(original)}</s>
                </p>
              ) : null}
            </>
          ) : phase === 'upcoming' && p.priceUsd != null && campaign.startsAt != null ? (
            <p className="text-sm text-offwhite/70">
              {t('Precio de campaña desde el ', 'Campaign price from ')}{when(campaign.startsAt, lang)}
            </p>
          ) : (
            <p className="text-xl text-offwhite font-display">{formatPrice(p.catalogPriceUsd)}</p>
          )}
        </div>

        {available ? (
          <div className="mt-4 flex gap-3 text-sm">
            <Link href={`${p.jewelry ? '/jewelry' : '/product'}/${p.slug}`} className="text-gold underline underline-offset-4 hover:text-gold-light">{t('Ver pieza', 'View piece')}</Link>
            <a href={waHref} rel="nofollow" className="text-offwhite/80 underline underline-offset-4 hover:text-gold">{t('Consultar por WhatsApp', 'Ask on WhatsApp')}</a>
          </div>
        ) : null}
      </div>
    </li>
  );
}

type FormState = 'idle' | 'sending' | 'done' | 'error';

/** Name and WhatsApp always; e-mail and a message only when the campaign asks. The consent text is fixed in code. */
function RegistrationForm({ campaign, form, waHref }: { campaign: Campaign; form: NonNullable<Campaign['form']>; waHref: string }) {
  const { t, lang } = useLanguage();
  const [state, setState] = useState<FormState>('idle');
  const [problem, setProblem] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});
  const pick = (es: string, en: string) => (lang === 'es' ? es || en : en || es);
  const heading = pick(form.headingEs, form.headingEn) || t('Regístrese', 'Register');
  const button = pick(form.buttonEs, form.buttonEn) || t('Enviar', 'Send');
  const thanks = pick(form.thanksEs, form.thanksEn) || t('Gracias. Le contactaremos por WhatsApp.', 'Thank you. We will contact you on WhatsApp.');

  async function submit(ev: React.FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    if (state === 'sending') return;
    const data = new FormData(ev.currentTarget);
    setState('sending');
    setProblem('');
    setFields({});
    try {
      const res = await fetch('/api/campaigns/register', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          slug: campaign.slug,
          name: data.get('name'),
          whatsapp: data.get('whatsapp'),
          email: data.get('email') ?? '',
          message: data.get('message') ?? '',
          website: data.get('website') ?? '',
          consent: data.get('consent') === 'on',
          lang,
        }),
      });
      const out = await res.json().catch(() => ({}));
      if (res.ok && out.ok) { setState('done'); return; }
      setState('error');
      if (res.status === 400 && out.fields) { setFields(out.fields); setProblem(t('Revise los campos marcados.', 'Please check the highlighted fields.')); }
      else if (res.status === 410) setProblem(t('Esta campaña ya finalizó.', 'This campaign has ended.'));
      else if (res.status === 429) setProblem(t('Hay muchas solicitudes en este momento. Intente de nuevo en un minuto.', 'There are many requests right now. Please try again in a minute.'));
      else setProblem(t('No pudimos guardar su registro. Intente de nuevo o escríbanos por WhatsApp.', 'We could not save your registration. Please try again or message us on WhatsApp.'));
    } catch {
      setState('error');
      setProblem(t('Sin conexión. Revise su internet e intente de nuevo.', 'No connection. Check your internet and try again.'));
    }
  }

  const err = (k: string) => (fields[k] ? <p className="mt-1 text-xs text-gold" role="alert">{k === 'consent' ? t('Debe aceptar para registrarse.', 'You must accept to register.') : t('Revise este dato.', 'Please check this.')}</p> : null);

  return (
    <section id="registro" className="px-6 py-14 border-t border-gold/10 scroll-mt-24">
      <div className="max-w-xl mx-auto">
        <h2 className="font-display text-2xl text-offwhite mb-6">{heading}</h2>
        {state === 'done' ? (
          <div role="status" className="border border-gold/40 p-6">
            <p className="text-offwhite">{thanks}</p>
            <a href={waHref} rel="nofollow" className="btn-primary inline-block mt-5 px-6 py-3 text-sm tracking-wide">{t('Escribir por WhatsApp', 'Message us on WhatsApp')}</a>
          </div>
        ) : (
          <form onSubmit={submit} noValidate className="space-y-5">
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
            {form.askEmail ? (
              <label className="block">
                <span className="text-xs uppercase tracking-widest text-offwhite/60">{t('Correo (opcional)', 'E-mail (optional)')}</span>
                <input name="email" type="email" autoComplete="email" maxLength={254} className="form-input" />
                {err('email')}
              </label>
            ) : null}
            {form.askMessage ? (
              <label className="block">
                <span className="text-xs uppercase tracking-widest text-offwhite/60">{t('Mensaje (opcional)', 'Message (optional)')}</span>
                <textarea name="message" rows={3} maxLength={1000} className="form-input" />
              </label>
            ) : null}

            {/* Honeypot: invisible to people, tempting to bots. A filled value is dropped without a word. */}
            <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
              <label>Website<input name="website" type="text" tabIndex={-1} autoComplete="off" /></label>
            </div>

            <div>
              <label className="flex items-start gap-3 text-sm text-offwhite/80 leading-relaxed cursor-pointer">
                <input name="consent" type="checkbox" required className="mt-1 h-5 w-5 flex-none accent-gold" />
                <span>{CONSENT_TEXT[lang]}</span>
              </label>
              <p className="mt-2 ml-8 text-xs text-offwhite/50">
                <Link href="/privacy-policy" className="underline hover:text-gold">{t('Política de privacidad', 'Privacy policy')}</Link>
                {' · '}
                <Link href="/arco-rights" className="underline hover:text-gold">{t('Derechos ARCO', 'ARCO rights')}</Link>
              </p>
              {err('consent')}
            </div>

            {problem ? <p className="text-sm text-gold" role="alert">{problem}</p> : null}
            <button type="submit" disabled={state === 'sending'} className="btn-primary px-8 py-3 text-sm tracking-wide disabled:opacity-60">
              {state === 'sending' ? t('Enviando…', 'Sending…') : button}
            </button>
          </form>
        )}
      </div>
    </section>
  );
}

export default function CampaignClient({ campaign, pieces }: { campaign: Campaign; pieces: CampaignPieceView[] }) {
  return (
    <LanguageProvider>
      <CampaignContent campaign={campaign} pieces={pieces} />
    </LanguageProvider>
  );
}
