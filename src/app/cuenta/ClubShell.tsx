'use client';
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { LanguageProvider } from '@/context/LanguageContext';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import CookieBanner from '@/components/CookieBanner';
import ClubNav, { type ClubTab } from './ClubNav';
import { signInHref } from '@/lib/return-path';

// The frame of the signed-in screens (Puntos, Billetera, Regalar): site header and footer, the Mi Bóveda tabs, and the session gate.
// Without a session nothing is fetched: the person is sent to /cuenta to enter. DRAFT TEXTS (usted), awaiting Julio.
export interface Me { name: string; email: string; whatsapp: string }

function Frame({ active, eyebrow, title, children }: { active: ClubTab; eyebrow: string; title: string; children: (me: Me) => React.ReactNode }) {
  const [phase, setPhase] = useState<'checking' | 'out' | 'in'>('checking');
  const [me, setMe] = useState<Me | null>(null);

  useEffect(() => {
    fetch('/api/cuenta/yo')
      .then(async (r) => {
        const out = await r.json().catch(() => ({}));
        if (r.ok && out.ok) { setMe(out.customer); setPhase('in'); } else setPhase('out');
      })
      .catch(() => setPhase('out'));
  }, []);

  return (
    <div className="page-enter min-h-screen bg-navy">
      <Header />
      <section className="px-6 pb-20 pt-32">
        <div className="mx-auto max-w-md">
          <p className="mb-5 text-2xs uppercase tracking-ultra text-gold-dark">{eyebrow}</p>
          <h1 className="mb-6 font-display text-4xl font-light leading-tight text-offwhite">{title}</h1>
          {phase === 'checking' ? <p role="status" className="text-offwhite/60">Cargando…</p> : null}
          {phase === 'out' ? (
            <div>
              <p className="mb-6 leading-relaxed text-offwhite/70">Para ver esta página, entre primero a Mi Bóveda con su correo.</p>
              <Link href={signInHref(window.location.pathname + window.location.search)} className="btn-primary inline-block">Entrar a Mi Bóveda</Link>
            </div>
          ) : null}
          {phase === 'in' && me ? (<><ClubNav active={active} />{children(me)}</>) : null}
        </div>
      </section>
      <Footer />
      <CookieBanner />
    </div>
  );
}

export default function ClubShell(props: { active: ClubTab; eyebrow: string; title: string; children: (me: Me) => React.ReactNode }) {
  return (
    <LanguageProvider>
      <Frame {...props} />
    </LanguageProvider>
  );
}

export async function getJson<T>(url: string): Promise<{ status: number; out: T & { ok?: boolean; error?: string } }> {
  const res = await fetch(url, { cache: 'no-store' });
  return { status: res.status, out: await res.json().catch(() => ({})) };
}

export async function postJson<T = Record<string, unknown>>(url: string, body: unknown): Promise<{ status: number; out: T & { ok?: boolean; error?: string } }> {
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { status: res.status, out: await res.json().catch(() => ({})) };
}
