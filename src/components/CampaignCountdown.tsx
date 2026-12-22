'use client';
import React, { useEffect, useState } from 'react';
import { useLanguage } from '@/context/LanguageContext';
import { countdownParts } from '@/lib/campaign-logic';
import { GiftBow, GiftNumber } from '@/components/GiftWord';

/** Days, hours, minutes and seconds until `target`. The digits are decoration for the eye; screen readers get one calm sentence that changes once a minute. */
export default function Countdown({ target, label, holiday = false }: { target: number; label: string; holiday?: boolean }) {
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
      <p className="text-2xs tracking-widest uppercase text-rosegold mb-3">{label}</p>
      <div className={`mx-auto grid max-w-md grid-cols-4 ${holiday ? 'gap-3 pt-4 sm:gap-4' : 'gap-2 sm:gap-3'}`} aria-hidden="true">
        {cells.map(([n, name], i) => (
          <div key={name} className={`relative border border-rosegold/40 bg-navy/60 px-1 py-3${holiday ? ' gift-box' : ''}`}>
            {holiday ? <GiftBow /> : null}
            {/* In the holiday the box is a wrapped present and the number sits on its tag; otherwise the wrapper adds nothing. */}
            <div className={holiday ? 'gift-tag' : 'contents'}>
              <div className="font-display text-3xl sm:text-5xl text-offwhite tabular-nums">{holiday ? <GiftNumber value={String(n).padStart(2, '0')} box={i} /> : String(n).padStart(2, '0')}</div>
              <div className="mt-1 text-2xs tracking-widest uppercase text-rosegold">{name}</div>
            </div>
          </div>
        ))}
      </div>
      <p className="sr-only" role="timer" aria-live="off">{spoken}</p>
    </div>
  );
}
