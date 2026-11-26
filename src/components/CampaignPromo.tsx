'use client';
// The site-wide promotion of a published campaign: a slim bar fixed above the navigation on every page, and an entry
// screen the first time someone lands on the home page in a session. Both come from the campaign's own dates
// (src/lib/campaign-promo.ts) and disappear when it ends; neither exists while no campaign is published.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useLanguage } from '@/context/LanguageContext';
import { campaigns } from '@/data/campaigns';
import { activePromo, campaignContext, countdownParts, fromSearch, type Promo } from '@/lib/campaign-logic';
import Countdown from '@/components/CampaignCountdown';

const SEEN_KEY = 'pt-promo-seen:';
const BAR_HEIGHT = '36px';

/** The promoted campaign, decided in the browser so the page never needs a second publish to start or stop showing it. */
function usePromo(): Promo | null {
  const [promo, setPromo] = useState<Promo | null>(null);
  useEffect(() => {
    const tick = () => setPromo((prev) => {
      const next = activePromo(campaigns, Date.now());
      return prev && next && prev.slug === next.slug && prev.phase === next.phase ? prev : next;
    });
    tick();
    const id = setInterval(tick, 30_000);
    return () => clearInterval(id);
  }, []);
  return promo;
}

function useCopy(promo: Promo | null) {
  const { t, lang } = useLanguage();
  const pick = (es: string, en: string) => (lang === 'es' ? es || en : en || es);
  const ctx = promo ? campaignContext(promo.slug) : null;
  return {
    t,
    title: promo ? pick(promo.titleEs, promo.titleEn) : '',
    // What the campaign is, so nobody has to guess: the shop's own subtitle if it typed one, else the site's default for this campaign.
    kicker: ctx ? pick(ctx.kickerEs, ctx.kickerEn) : '',
    subtitle: promo ? pick(promo.subtitleEs, promo.subtitleEn) || (ctx ? pick(ctx.subtitleEs, ctx.subtitleEn) : '') : '',
    label: promo?.phase === 'upcoming' ? t('Comienza en', 'Starts in') : t('Termina en', 'Ends in'),
  };
}

/** "2d 10h 07m 31s", ticking every second. */
function Remaining({ target }: { target: number }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [target]);
  if (now == null) return null;
  const c = countdownParts(target, now);
  if (c.done) return null;
  const two = (n: number) => String(n).padStart(2, '0');
  return <span className="tabular-nums" aria-hidden="true">{c.days}d {two(c.hours)}h {two(c.minutes)}m {two(c.seconds)}s</span>;
}

export function CampaignBanner() {
  const promo = usePromo();
  const { t, title, kicker, label } = useCopy(promo);
  const pathname = usePathname();
  // On the campaign's own page the bar would only point at itself.
  const show = promo != null && !pathname.startsWith(`/campaigns/${promo.slug}`);

  // The bar is fixed, so the page (and the fixed navigation under it) is pushed down by its height.
  useEffect(() => {
    if (!show) return;
    document.documentElement.style.setProperty('--promo-h', BAR_HEIGHT);
    return () => { document.documentElement.style.removeProperty('--promo-h'); };
  }, [show]);

  if (!show || !promo) return null;
  return (
    <Link
      href={`/campaigns/${promo.slug}`}
      className="fixed top-0 left-0 right-0 z-[60] flex items-center justify-center gap-2 sm:gap-4 px-3 text-2xs sm:text-xs tracking-widest uppercase hover:brightness-105 transition"
      style={{ height: BAR_HEIGHT, background: 'linear-gradient(90deg, #c9867f 0%, #ecbcab 50%, #c9867f 100%)', color: '#2a1512' }}
    >
      {kicker ? <strong className="font-semibold">{kicker}</strong> : null}
      <strong className={`font-semibold ${kicker ? 'hidden sm:inline' : ''}`}>{kicker ? `· ${title}` : title}</strong>
      {promo.target != null ? (
        <span className="flex items-center gap-2">
          <span className="hidden sm:inline">{label}</span>
          <Remaining target={promo.target} />
        </span>
      ) : null}
      <span aria-hidden="true">→</span>
      <span className="sr-only">{t('Ver la campaña', 'See the campaign')}</span>
    </Link>
  );
}

export function CampaignSplash() {
  const promo = usePromo();
  const { t, title, kicker, subtitle, label } = useCopy(promo);
  const [open, setOpen] = useState(false);
  const decided = useRef(false);
  const primary = useRef<HTMLAnchorElement>(null);
  const slug = promo?.slug;

  // Once per session, and never for someone arriving from a search engine.
  useEffect(() => {
    if (!slug || decided.current) return;
    decided.current = true;
    try { if (sessionStorage.getItem(SEEN_KEY + slug)) return; } catch { /* storage blocked: show it, it is only once per page load then */ }
    if (fromSearch(document.referrer)) return;
    setOpen(true);
  }, [slug]);

  const close = useCallback(() => {
    if (slug) { try { sessionStorage.setItem(SEEN_KEY + slug, '1'); } catch { /* ignore */ } }
    setOpen(false);
  }, [slug]);

  // While it is open: no page scroll behind it, focus on the main button, Escape closes it.
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    primary.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', onKey); };
  }, [open, close]);

  if (!open || !promo) return null;
  return (
    <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-[80] flex items-center justify-center overflow-y-auto bg-navy px-6 py-10">
      {promo.heroImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={promo.heroImage} alt="" className="absolute inset-0 h-full w-full object-cover opacity-40" />
      ) : null}
      <div className="absolute inset-0 bg-gradient-to-b from-navy/60 via-navy/70 to-navy" aria-hidden="true" />
      <div className="relative w-full max-w-2xl text-center">
        <p className="text-2xs tracking-widest uppercase text-rosegold mb-4">{kicker || 'Panama Treasures'}</p>
        <h2 className="font-display text-5xl md:text-7xl text-offwhite leading-tight">{title}</h2>
        {subtitle ? <p className="mt-4 text-lg text-offwhite/80">{subtitle}</p> : null}
        {promo.target != null ? <Countdown target={promo.target} label={label} /> : null}
        <div className="mt-10 flex flex-wrap justify-center gap-4">
          <Link ref={primary} href={`/campaigns/${promo.slug}`} onClick={close} className="btn-rose px-8 py-3 text-sm tracking-wide">
            {t('Ver la campaña', 'See the campaign')}
          </Link>
          <button type="button" onClick={close} className="border border-rosegold/50 text-rosegold px-8 py-3 text-sm tracking-wide hover:bg-rosegold/10 transition-colors">
            {t('Entrar a la tienda', 'Enter the store')}
          </button>
        </div>
      </div>
    </div>
  );
}
