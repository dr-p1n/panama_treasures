'use client';
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import type { CardState, WalletView } from '@/lib/loyalty-logic';
import { CARD_STATE_LABEL, formatDate, usd } from '@/lib/loyalty-logic';
import ClubShell, { getJson } from '../ClubShell';
import QrCode from '../QrCode';

// "Mi Bóveda" (the digital wallet). Lingotes with balance and expiry, loyalty gems/dijes (word pending), and the QR the team scans at the counter.
// DRAFT TEXTS (usted): Julio approves them.

function Wallet({ email }: { email: string }) {
  const [w, setW] = useState<WalletView | null>(null);
  const [error, setError] = useState('');
  const [sel, setSel] = useState('');

  useEffect(() => {
    getJson<{ wallet?: WalletView }>('/api/cuenta/billetera')
      .then(({ status, out }) => {
        if (status === 200 && out.ok && out.wallet) {
          const active = out.wallet.cards.filter((c) => c.state === 'active');
          setW(out.wallet); setSel(active.length === 1 ? active[0].code : ''); // with a single one there is nothing to choose: its code is already open
        }
        else setError(out.error === 'no_session' ? 'Su sesión venció. Vuelva a entrar.' : 'No pudimos conectar en este momento. Intente de nuevo en un minuto.');
      })
      .catch(() => setError('No pudimos conectar en este momento. Intente de nuevo en un minuto.'));
  }, []);

  if (!w) return error ? <p role="alert" className="text-sm text-gold">{error}</p> : <p role="status" className="text-offwhite/60">Cargando…</p>;
  const badge = (s: CardState) => (s === 'active' ? null : <span className="rounded-full border border-offwhite/20 px-2 py-0.5 text-2xs uppercase text-offwhite/60">{CARD_STATE_LABEL[s]}</span>);
  const current = w.cards.filter((c) => c.state === 'active');
  const past = w.cards.filter((c) => c.state !== 'active'); // used, expired and voided: kept, but out of the way
  const card = (c: WalletView['cards'][number]) => {
    const open = c.code === sel && c.state === 'active';
    return (
      <li key={c.code} className={`rounded-2xl border ${open ? 'border-gold bg-navy-light' : 'border-gold/20 bg-navy-mid'} ${c.state !== 'active' ? 'opacity-60' : ''}`}>
        <button type="button" onClick={() => setSel(open ? '' : c.code)} aria-expanded={c.state === 'active' ? open : undefined} disabled={c.state !== 'active'}
          className="flex w-full flex-col gap-2 rounded-2xl p-4 text-left">
          <span className="flex items-center justify-between gap-2 text-xs"><span className="text-gold">{c.title}</span><span className="flex items-center gap-2 text-offwhite/60">{badge(c.state)}{c.expiresAt ? `Vence ${formatDate(c.expiresAt)}` : 'Sin fecha de vencimiento'}</span></span>
          <span className="font-display text-3xl font-bold leading-none text-offwhite">{usd(c.balanceCents)}{c.balanceCents !== c.amountCents ? <span className="ml-2 text-sm font-normal text-offwhite/50">de {usd(c.amountCents)}</span> : null}</span>
          {c.from || c.message ? <span className="text-xs text-offwhite/70">{[c.from, c.message ? `«${c.message}»` : ''].filter(Boolean).join(' · ')}</span> : null}
        </button>
        {open ? (
          <div className="flex items-center gap-4 border-t border-gold/20 p-4">
            <QrCode text={c.code} label={`Código QR del lingote ${c.code}, para usar en tienda`} />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-offwhite">Usar en tienda</p>
              <p className="text-xs leading-snug text-offwhite/70">Muestre este código en caja.</p>
              <p className="text-xs tracking-wide-md text-gold">{c.code}</p>
            </div>
          </div>
        ) : null}
      </li>
    );
  };

  return (
    <div className="space-y-8">
      {w.claimedNow > 0 ? (
        <p role="status" className="rounded-xl border border-gold/40 bg-navy-light p-3 text-sm text-offwhite">
          {w.claimedNow === 1 ? 'Agregamos a su Bóveda el lingote que le enviaron' : `Agregamos a su Bóveda los ${w.claimedNow} lingotes que le enviaron`} a {email}.
        </p>
      ) : null}

      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-2xl border border-gold/30 bg-navy-light p-4"><p className="mb-1 text-xs text-offwhite/60">Saldo en lingotes</p><p className="font-display text-3xl font-bold text-gold">{usd(w.certificatesCents)}</p></div>
        <Link href="/cuenta/puntos" className="rounded-2xl border border-gold/30 bg-navy-light p-4"><p className="mb-1 text-xs text-offwhite/60">Puntos</p><p className="font-display text-3xl font-bold text-offwhite">{w.points.toLocaleString('en-US')}</p></Link>
      </div>

      <section aria-labelledby="certs">
        <h2 id="certs" className="mb-3 text-sm font-semibold text-offwhite">Sus lingotes</h2>
        {w.cards.length === 0 ? (
          <p className="text-sm leading-relaxed text-offwhite/60">Todavía no tiene lingotes. Puede comprar uno, o recibirlo como regalo en {email}.</p>
        ) : current.length === 0 ? (
          <p className="text-sm leading-relaxed text-offwhite/60">No tiene lingotes vigentes.</p>
        ) : (
          <>
            <p className="mb-3 text-xs text-offwhite/60">Toque un lingote para ver su código y usarlo en tienda.</p>
            <ul className="space-y-2.5">{current.map(card)}</ul>
          </>
        )}
        {past.length ? (
          <details className="mt-4">
            <summary className="flex min-h-[44px] cursor-pointer items-center text-sm text-offwhite/60 hover:text-gold">Anteriores ({past.length})</summary>
            <ul className="mt-2 space-y-2.5">{past.map(card)}</ul>
          </details>
        ) : null}
      </section>

      {w.sent.length ? (
        <section aria-labelledby="sent">
          <h2 id="sent" className="mb-3 text-sm font-semibold text-offwhite">Lingotes que usted envió</h2>
          <ul>
            {w.sent.map((s, i) => (
              <li key={i} className="flex items-baseline justify-between gap-3 border-b border-gold/10 py-2.5 text-sm last:border-b-0">
                <span className="text-offwhite/90">{s.to}<span className="block text-xs text-offwhite/50">{formatDate(s.at)}</span></span>
                <span className="text-right">{usd(s.amountCents)}<span className="block text-xs text-offwhite/50">{s.claimed ? 'Ya está en su Bóveda' : 'Esperando que lo abra'}</span></span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div>
        <div className="grid grid-cols-2 gap-2">
          <Link href="/cuenta/regalar?para=mi" className="flex min-h-[50px] items-center justify-center rounded-xl bg-gold px-2 text-center text-sm font-semibold text-navy">Comprar uno para mí</Link>
          <Link href="/cuenta/regalar" className="flex min-h-[50px] items-center justify-center rounded-xl border border-gold/30 text-sm font-semibold text-offwhite">Regalar uno</Link>
        </div>
        <Link href="/catalog" className="mt-2 flex min-h-[44px] items-center justify-center text-sm text-offwhite/60 underline hover:text-gold">Ver catálogo</Link>
      </div>
    </div>
  );
}

export default function BilleteraClient() {
  return <ClubShell active="billetera" eyebrow="Panama Treasures" title="Mi Bóveda">{(me) => <Wallet email={me.email} />}</ClubShell>;
}
