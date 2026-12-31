'use client';
// The site-wide promotion of the published campaigns: a slim bar per campaign fixed above the navigation on every page,
// a countdown block above the content of the home page, and an entry screen (for the first campaign) the first time
// someone lands on the home page in a session. All of them come from the campaigns' own dates (src/lib/campaign-logic.ts)
// and disappear when a campaign ends; none exists while no campaign is published.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useLanguage } from '@/context/LanguageContext';
import { campaigns } from '@/data/campaigns';
import { activePromos, campaignContext, countdownParts, fromSearch, isHolidayCampaign, type Promo } from '@/lib/campaign-logic';
import Countdown from '@/components/CampaignCountdown';
import HolidaySnow from '@/components/HolidaySnow';
import GiftWord, { GiftBow, GiftNumber, HolidayTitle, LightsWord } from '@/components/GiftWord';

const SEEN_KEY = 'pt-promo-seen:';
const BAR_HEIGHT = '36px';

/** Every campaign that is on or about to start, decided in the browser so the page never needs a second publish to start or stop showing one. */
function usePromos(): Promo[] {
  const [promos, setPromos] = useState<Promo[]>([]);
  useEffect(() => {
    const tick = () => setPromos((prev) => {
      const next = activePromos(campaigns, Date.now());
      const same = prev.length === next.length && prev.every((p, i) => p.slug === next[i].slug && p.phase === next[i].phase);
      return same ? prev : next;
    });
    tick();
    const id = setInterval(tick, 30_000);
    return () => clearInterval(id);
  }, []);
  return promos;
}

/** What the entry screen promotes: the first of the list (a live campaign wins). */
function usePromo(): Promo | null {
  return usePromos()[0] ?? null;
}

function copyFor(promo: Promo | null, t: (es: string, en: string) => string, lang: string) {
  const pick = (es: string, en: string) => (lang === 'es' ? es || en : en || es);
  const ctx = promo ? campaignContext(promo.slug) : null;
  // The live Christmas campaign goes by one name only, with no line above it.
  const holiday = promo?.phase === 'live' && isHolidayCampaign(promo.slug);
  return {
    title: holiday ? t('Catálogo Navideño', 'Christmas Catalogue') : promo ? pick(promo.titleEs, promo.titleEn) : '',
    // What the campaign is, so nobody has to guess: the shop's own subtitle if it typed one, else the site's default for this campaign.
    kicker: ctx && !holiday ? pick(ctx.kickerEs, ctx.kickerEn) : '',
    subtitle: promo ? pick(promo.subtitleEs, promo.subtitleEn) || (ctx ? pick(ctx.subtitleEs, ctx.subtitleEn) : '') : '',
    label: promo?.phase === 'upcoming' ? t('Comienza en', 'Starts in') : t('Termina en', 'Ends in'),
  };
}

/** The words on the way into a campaign: the Christmas one is entered to see the gifts. */
function seeLabel(slug: string, t: (es: string, en: string) => string): string {
  return isHolidayCampaign(slug) ? t('Ver los regalos', 'See the gifts') : t('Ver la campaña', 'See the campaign');
}

function useCopy(promo: Promo | null) {
  const { t, lang } = useLanguage();
  return { t, ...copyFor(promo, t, lang) };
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

/** One slim rose gold bar for one campaign. `index` stacks it under the bars before it. */
function BannerRow({ promo, index }: { promo: Promo; index: number }) {
  const { t, title, kicker, label } = useCopy(promo);
  const holiday = promo.phase === 'live' && isHolidayCampaign(promo.slug);
  return (
    <Link
      href={`/campaigns/${promo.slug}`}
      className={`fixed left-0 right-0 z-[60] flex items-center justify-center gap-2 sm:gap-4 px-3 text-2xs sm:text-xs tracking-widest font-bold uppercase hover:brightness-105 transition ${holiday ? 'peppermint-bar' : 'bg-rose-metal'}`}
      style={{ top: `calc(${index} * ${BAR_HEIGHT})`, height: BAR_HEIGHT, color: '#2a1512' }}
    >
      {/* On the candy stripes the words need their own cream label; otherwise the wrapper adds nothing. */}
      <span className={holiday ? 'peppermint-label' : 'contents'}>
      {kicker ? <strong className="font-bold">{kicker}</strong> : null}
      <strong className={`font-bold ${kicker ? 'hidden sm:inline' : ''}`}>{kicker ? `· ${title}` : title}</strong>
      {promo.target != null ? (
        <span className="flex items-center gap-2">
          <span className="hidden sm:inline">{label}</span>
          <Remaining target={promo.target} />
        </span>
      ) : null}
      <span aria-hidden="true">→</span>
      <span className="sr-only">{seeLabel(promo.slug, t)}</span>
      </span>
    </Link>
  );
}

/** A bar for every campaign that is on or about to start, stacked one under the other above the navigation. */
export function CampaignBanner() {
  const promos = usePromos();
  const pathname = usePathname();
  // On a campaign's own page its bar would only point at itself.
  const shown = promos.filter((p) => !pathname.startsWith(`/campaigns/${p.slug}`));
  const count = shown.length;

  // The bars are fixed, so the page (and the fixed navigation under them) is pushed down by their total height.
  useEffect(() => {
    if (!count) return;
    document.documentElement.style.setProperty('--promo-h', `calc(${count} * ${BAR_HEIGHT})`);
    return () => { document.documentElement.style.removeProperty('--promo-h'); };
  }, [count]);

  if (!count) return null;
  return <>{shown.map((p, i) => <BannerRow key={p.slug} promo={p} index={i} />)}</>;
}

/** A ticking "now" in whole seconds; null until the browser has mounted, so the server and the first paint agree. */
function useNow(): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return now;
}

/** The block above the content of the home page: one rose gold countdown per campaign that is on or about to start. */
export function CampaignCountdownBand() {
  const promos = usePromos();
  const now = useNow();
  const { t, lang } = useLanguage();
  if (!promos.length || now == null) return null;
  const two = (n: number) => String(n).padStart(2, '0');
  return (
    <section aria-label={t('Campañas', 'Campaigns')} className="relative z-10 shrink-0 px-6 pb-8">
      <div className="mx-auto max-w-4xl space-y-3">
        {promos.map((promo) => {
          const { title, kicker, subtitle, label } = copyFor(promo, t, lang);
          const c = promo.target != null ? countdownParts(promo.target, now) : null;
          const cells: [number, string][] = c
            ? [[c.days, t('Días', 'Days')], [c.hours, t('Horas', 'Hours')], [c.minutes, t('Min', 'Min')], [c.seconds, t('Seg', 'Sec')]]
            : [];
          const holiday = promo.phase === 'live' && isHolidayCampaign(promo.slug);
          const spoken = c ? `${label} ${c.days} ${t('días', 'days')}, ${c.hours} ${t('horas', 'hours')}, ${c.minutes} ${t('minutos', 'minutes')}` : '';
          return (
            <React.Fragment key={promo.slug}>
              {holiday ? <LightsWord /> : null}
            <Link
              href={`/campaigns/${promo.slug}`}
              className={`${holiday ? '' : 'rose-band '}group relative flex flex-col items-center gap-4 px-5 py-4 text-center transition hover:brightness-110 md:flex-row md:justify-between md:text-left`}
            >
              {holiday ? <HolidaySnow /> : null}
              <div className="min-w-0">
                {holiday ? null : (
                  <p className="text-2xs tracking-widest uppercase text-rosegold">
                    {kicker || (promo.phase === 'live' ? t('Campaña en curso', 'Campaign live now') : t('Próximamente', 'Coming soon'))}
                  </p>
                )}
                <p className={`mt-1 font-display text-2xl md:text-3xl ${holiday ? 'holiday-shine' : 'rose-metal-text'}`}>{holiday ? <HolidayTitle /> : title}</p>
                {subtitle ? <p className="mt-1 text-sm text-offwhite/70">{subtitle}</p> : null}
              </div>
              <div className="flex flex-col items-center gap-2 md:items-end">
                {c && !c.done ? (
                  <>
                    <p className="text-2xs tracking-widest uppercase text-rosegold-light">{label}</p>
                    <div className={`grid grid-cols-4 ${holiday ? 'gap-3 pt-4' : 'gap-2'}`} aria-hidden="true">
                      {cells.map(([n, name], i) => (
                        <div key={name} className={`rose-cell relative flex flex-col items-center py-2 ${holiday ? 'gift-box w-16 sm:w-20' : 'w-14 sm:w-16'}`}>
                          {holiday ? <GiftBow /> : null}
                          <div className={holiday ? 'gift-tag flex w-full flex-col items-center' : 'contents'}>
                            <span className={`font-display text-2xl sm:text-3xl tabular-nums leading-none${holiday ? '' : ' rose-metal-text'}`}>{holiday ? <GiftNumber value={two(n)} box={i} /> : two(n)}</span>
                            <span className="mt-1 text-[0.6rem] tracking-widest uppercase text-rosegold">{name}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                    <p className="sr-only" role="timer" aria-live="off">{spoken}</p>
                  </>
                ) : null}
                <span className="text-2xs tracking-widest uppercase text-rosegold-light group-hover:text-offwhite transition-colors">
                  {seeLabel(promo.slug, t)} →
                </span>
              </div>
            </Link>
            </React.Fragment>
          );
        })}
      </div>
    </section>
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
    <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-[80] flex justify-center overflow-y-auto bg-navy px-6 py-10">
      {promo.heroImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={promo.heroImage} alt="" className="absolute inset-0 h-full w-full object-cover opacity-40" />
      ) : null}
      <div className="absolute inset-0 bg-gradient-to-b from-navy/60 via-navy/70 to-navy" aria-hidden="true" />
      {promo.phase === 'live' && isHolidayCampaign(promo.slug) ? <HolidaySnow /> : null}
      <div className="relative my-auto h-fit w-full max-w-2xl text-center">
        {promo.phase === 'live' && isHolidayCampaign(promo.slug) ? <div className="mb-6"><GiftWord /></div> : <p className="text-2xs tracking-widest uppercase text-rosegold mb-4">{kicker || 'Panama Treasures'}</p>}
        <h2 className={`font-display text-5xl md:text-7xl text-offwhite leading-tight${promo.phase === 'live' && isHolidayCampaign(promo.slug) ? ' holiday-shine' : ''}`}>{promo.phase === 'live' && isHolidayCampaign(promo.slug) ? <HolidayTitle /> : title}</h2>
        {subtitle ? <p className="mt-4 text-lg text-offwhite/80">{subtitle}</p> : null}
        {promo.target != null ? <Countdown target={promo.target} label={label} holiday={promo.phase === 'live' && isHolidayCampaign(promo.slug)} /> : null}
        <div className="mt-10 flex flex-wrap justify-center gap-4">
          <Link ref={primary} href={`/campaigns/${promo.slug}`} onClick={close} className="btn-rose px-8 py-3 text-sm tracking-wide">
            {seeLabel(promo.slug, t)}
          </Link>
          <button type="button" onClick={close} className="border border-rosegold/50 text-rosegold px-8 py-3 text-sm tracking-wide hover:bg-rosegold/10 transition-colors">
            {t('Entrar a la tienda', 'Enter the store')}
          </button>
        </div>
      </div>
    </div>
  );
}
