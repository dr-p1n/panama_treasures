'use client';
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { LanguageProvider } from '@/context/LanguageContext';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import CookieBanner from '@/components/CookieBanner';
import { fillCopy } from '@/lib/client-copy-logic';
import { usd } from '@/lib/loyalty-logic';
import { useShopLimits } from '@/lib/use-gift-limits';
import { isContributionAmount, wishQuickAmounts, type PublicWishlist } from '@/lib/wishlist-logic';
import { getJson, postJson } from '../cuenta/ClubShell';
import { signInHref } from '@/lib/return-path';
import YappyPay from '@/components/YappyPay';

// The PUBLIC page of a wishlist (/lista?c=<slug>): anybody with the link sees the list and how much it has raised (names as "Nombre I.", nothing else);
// while the site cannot take payments, the page says so at once and the button writes to the shop on WhatsApp, with no account needed. Once payments
// open, contributing requires signing in to Mi Bóveda (and the person comes back to this list afterwards).
// Its owner sees what friends see, but without the contribution form ("Ver mi lista" in Mis listas).
// DRAFT TEXTS (usted): Julio approves them.

type Method = 'yappy' | 'paguelofacil';
const METHODS: Array<{ id: Method; name: string; sub: string }> = [
  { id: 'yappy', name: 'Yappy', sub: 'Paga desde tu banca móvil' },
  { id: 'paguelofacil', name: 'Tarjeta', sub: 'Crédito o débito, con PagueloFacil' },
];
const UNAVAILABLE = 'No pudimos conectar en este momento. Intenta de nuevo en un minuto.';
const pick = (on: boolean) => (on ? 'border-gold bg-navy-light ring-1 ring-gold' : 'border-gold/20 bg-navy-mid');

// `preview`: the owner sees the same box their friends see, switched off (they cannot give to their own list).
function Contribute({ list, signedIn, onDone, preview = false }: { list: PublicWishlist; signedIn: boolean; onDone: () => void; preview?: boolean }) {
  const { gift: limits, wish, copy, payments, yappyScript } = useShopLimits(); // the shop's quick amounts, "Otro" range and quick-button cap (Admin → Lealtad → Ajustes) and its texts (Admin → Lealtad → Textos)
  const quick = wishQuickAmounts(limits, wish);
  const [amount, setAmount] = useState<number>(quick[1] ?? quick[0] ?? limits.minCents);
  const [custom, setCustom] = useState(false);
  const [customText, setCustomText] = useState('');
  const [message, setMessage] = useState('');
  const [method, setMethod] = useState<Method>('yappy');
  const [error, setError] = useState('');
  const [fallback, setFallback] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (!custom && !quick.includes(amount)) setAmount(quick[1] ?? quick[0] ?? limits.minCents); }, [quick.join(), custom]);

  if (!list.open) return <p className="rounded-2xl border border-gold/15 bg-navy-mid p-4 text-sm text-offwhite/70">Esta lista ya está cerrada.</p>;
  if (payments === null) return null;
  const closed = !payments;
  if (!closed && !signedIn) {
    return (
      <div className="space-y-3 rounded-2xl border border-gold/20 bg-navy-mid p-4">
        <p className="text-sm leading-relaxed text-offwhite/80">Entra a Mi Bóveda para aportar.</p>
        <Link href={signInHref(`/lista?c=${list.slug}`)} className="flex min-h-[50px] items-center justify-center rounded-xl bg-gold text-sm font-semibold text-navy">Entrar a Mi Bóveda</Link>
      </div>
    );
  }

  const amountError = `Escribe un monto entre ${usd(limits.minCents)} y ${usd(limits.maxCents)}, en dólares enteros.`;

  async function pay() {
    setError(''); setFallback(false);
    if (!isContributionAmount(amount, limits, wish)) return setError(amountError);
    setBusy(true);
    try {
      const { status, out } = await postJson('/api/lista/aportar', { slug: list.slug, amountCents: amount, message, method });
      if (status === 200 && out.ok) onDone();
      else if (out.error === 'payments_unavailable') { setFallback(true); setError(copy.pay_unavailable_wish); }
      else if (out.error === 'closed') setError('Esta lista ya está cerrada.');
      else if (out.error === 'own_list') setError('Esta es tu propia lista. Comparte el enlace para que otras personas aporten.');
      else if (out.error === 'no_session') setError('Tu sesión venció. Entra de nuevo a Mi Bóveda.');
      else if (status === 400) setError('Revisa el monto y el método de pago.');
      else setError(UNAVAILABLE);
    } catch { setError(UNAVAILABLE); }
    setBusy(false);
  }

  const waText = encodeURIComponent(fillCopy(copy.wa_contribute_text, { monto: usd(amount), lista: list.title, dueno: list.ownerName }));
  return (
    <fieldset disabled={preview} className={`min-w-0 space-y-5 rounded-2xl border border-gold/20 bg-navy-mid p-4 ${preview ? 'opacity-50' : ''}`}>
      <h2 className="text-sm font-semibold text-offwhite">Haz tu aporte</h2>
      {closed ? <p className="text-sm leading-relaxed text-offwhite/80">{copy.pay_unavailable_wish}</p> : null}
      <div className="grid grid-cols-3 gap-2">
        {quick.map((a) => (
          <button key={a} type="button" aria-pressed={!custom && a === amount} onClick={() => { setCustom(false); setAmount(a); setError(''); }} className={`min-h-[52px] rounded-xl border text-base font-semibold text-offwhite ${pick(!custom && a === amount)}`}>{usd(a)}</button>
        ))}
        <button type="button" aria-pressed={custom} onClick={() => { setCustom(true); setAmount(Number(customText) * 100 || 0); setError(''); }} className={`col-span-3 min-h-[52px] rounded-xl border text-base font-semibold text-offwhite ${pick(custom)}`}>Otro monto</button>
      </div>
      {custom ? (
        <label className="block"><span className="text-xs uppercase tracking-widest text-offwhite/60">Monto en dólares</span>
          <input value={customText} onChange={(e) => { const t = e.target.value.replace(/\D/g, '').slice(0, 5); setCustomText(t); setAmount(Number(t) * 100); }} type="text" inputMode="numeric" autoComplete="off" placeholder="150" className="form-input" />
          <span className="mt-1 block text-xs text-offwhite/50">Desde {usd(limits.minCents)} hasta {usd(limits.maxCents)}, en dólares enteros.</span></label>
      ) : null}
      {closed ? (
        <>
          {error ? <p role="alert" className="text-sm text-gold">{error}</p> : null}
          {preview ? <button type="button" className="min-h-[50px] w-full rounded-xl bg-gold text-sm font-semibold text-navy">Aportar por WhatsApp</button> : <a href={`https://wa.me/${copy.whatsapp_number}?text=${waText}`} target="_blank" rel="noopener noreferrer"
            onClick={(e) => { if (!isContributionAmount(amount, limits, wish)) { e.preventDefault(); setError(amountError); } }}
            className="flex min-h-[50px] items-center justify-center rounded-xl bg-gold text-sm font-semibold text-navy">Aportar por WhatsApp</a>}
        </>
      ) : (<>
      <label className="block"><span className="text-xs uppercase tracking-widest text-offwhite/60">Mensaje (opcional)</span>
        <textarea value={message} onChange={(e) => setMessage(e.target.value)} maxLength={140} rows={2} className="form-input resize-none" placeholder={copy.contribution_message_ph} /></label>
      <div><span className="text-xs uppercase tracking-widest text-offwhite/60">Cómo paga</span>
        <div className="mt-2 grid gap-2">
          {METHODS.map((m) => (
            <button key={m.id} type="button" aria-pressed={method === m.id} onClick={() => setMethod(m.id)} className={`min-h-[56px] rounded-xl border px-4 text-left ${pick(method === m.id)}`}>
              <span className="block text-sm font-semibold text-offwhite">{m.name}</span><span className="block text-xs text-offwhite/60">{m.sub}</span>
            </button>
          ))}
        </div></div>
      {error ? (
        <div role="alert" className="space-y-2 text-sm text-gold">
          <p>{error}</p>
          {fallback ? <a href={`https://wa.me/${copy.whatsapp_number}?text=${waText}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[44px] items-center underline">Escribir por WhatsApp</a> : null}
        </div>
      ) : null}
      {method === 'yappy' && yappyScript && !preview ? (
        <YappyPay scriptUrl={yappyScript} url="/api/lista/aportar" body={{ slug: list.slug, amountCents: amount, message }}
          check={() => (isContributionAmount(amount, limits, wish) ? null : amountError)} onPaid={onDone} />
      ) : (
        <button type="button" disabled={busy} onClick={pay} className="min-h-[50px] w-full rounded-xl bg-gold text-sm font-semibold text-navy">{busy ? 'Un momento…' : `Aportar ${usd(amount)}`}</button>
      )}
      </>)}
    </fieldset>
  );
}

function Lista() {
  const { copy } = useShopLimits(); // the shop's texts (Admin → Lealtad → Textos)
  const [phase, setPhase] = useState<'loading' | 'ready' | 'missing' | 'error'>('loading');
  const [list, setList] = useState<PublicWishlist | null>(null);
  const [signedIn, setSignedIn] = useState(false);
  const [own, setOwn] = useState<boolean | null>(null); // is it mine? null until known: the form never flashes before its owner
  const [thanks, setThanks] = useState(false);

  const load = (slug: string) => getJson<{ list?: PublicWishlist }>(`/api/lista?c=${encodeURIComponent(slug)}`)
    .then(({ status, out }) => {
      if (status === 200 && out.ok && out.list) { setList(out.list); setPhase('ready'); }
      else setPhase(status === 404 ? 'missing' : 'error');
    })
    .catch(() => setPhase('error'));

  useEffect(() => {
    const slug = new URLSearchParams(window.location.search).get('c') ?? '';
    if (!slug) { setPhase('missing'); return; }
    load(slug);
    getJson('/api/cuenta/yo').then(async ({ status, out }) => {
      const inside = status === 200 && !!out.ok;
      setSignedIn(inside);
      const mine = inside ? (await getJson<{ lists?: Array<{ slug: string }> }>('/api/cuenta/listas')).out.lists : [];
      setOwn(!!mine?.some((l) => l.slug === slug));
    }).catch(() => setOwn(false));
  }, []);

  if (phase === 'loading') return <p role="status" className="text-offwhite/60">Cargando…</p>;
  if (phase === 'missing') return <div className="space-y-4"><h1 className="font-display text-3xl font-light text-offwhite">No encontramos esta lista</h1><p className="text-sm leading-relaxed text-offwhite/70">Revisa que el enlace esté completo, o pídeselo de nuevo a quien te lo compartió.</p></div>;
  if (phase === 'error' || !list) return <p role="alert" className="text-sm text-gold">{UNAVAILABLE}</p>;

  return (
    <div className="space-y-6">
      <div>
        <p className="mb-5 text-2xs uppercase tracking-ultra text-gold-dark">Lista de deseos · {list.occasionLabel}</p>
        <h1 className="font-display text-4xl font-light leading-tight text-offwhite">{list.title}</h1>
        <p className="mt-3 text-sm text-offwhite/70">{list.ownerName} pide {list.kind === 'piece' ? 'esta pieza' : list.kind === 'open' ? 'regalos de Panama Treasures' : 'un aporte a su Bóveda'}.</p>
      </div>

      {list.kind === 'piece' ? (
        <div className="flex items-center gap-4 rounded-2xl border border-gold/20 bg-navy-mid p-3">
          {list.pieceImage ? <img src={list.pieceImage} alt={list.pieceTitle} width={96} height={96} className="h-24 w-24 flex-none rounded-lg bg-white object-contain" /> : null}
          <p className="font-semibold text-offwhite">{list.pieceTitle}</p>
        </div>
      ) : (
        <p className="rounded-2xl border border-gold/20 bg-navy-mid p-4 text-sm text-offwhite/80">{list.kind === 'open' ? 'Sin una cifra: cada aporte suma. ' : 'Aporte a su Bóveda. '}Cada aporte llega a {list.ownerName} como un lingote.</p>
      )}

      {list.message ? <p className="border-l-2 border-gold/40 pl-4 text-sm italic leading-relaxed text-offwhite/80">«{list.message}»</p> : null}

      {list.goalCents > 0 ? (
        <div>
          <div className="h-1.5 overflow-hidden rounded-full bg-offwhite/10" role="img" aria-label={`${list.pct} % de la meta`}><div className="h-full rounded-full bg-gold" style={{ width: `${list.pct}%` }} /></div>
          <p className="mt-2 text-sm text-offwhite/80"><span className="font-semibold text-gold">{usd(list.raisedCents)}</span> de {usd(list.goalCents)} · {list.count === 1 ? '1 aporte' : `${list.count} aportes`}</p>
          {list.reached ? <p className="mt-1 text-sm font-semibold text-gold">{copy.wish_reached}</p> : null}
        </div>
      ) : (
        <p className="text-sm text-offwhite/80"><span className="font-semibold text-gold">{usd(list.raisedCents)}</span> recibidos · {list.count === 1 ? '1 aporte' : `${list.count} aportes`}</p>
      )}

      {list.contributions.length ? (
        <ul className="space-y-2 text-sm text-offwhite/80">
          {list.contributions.map((c, i) => (
            <li key={i} className="border-b border-gold/10 pb-2"><span className="text-offwhite">{c.name}</span> · {usd(c.amountCents)}{c.message ? <span className="text-offwhite/60"> · «{c.message}»</span> : null}</li>
          ))}
        </ul>
      ) : <p className="text-sm text-offwhite/60">{copy.wish_no_contributions}</p>}

      {own && list.open ? <Contribute list={list} signedIn={signedIn} onDone={() => {}} preview /> : null}

      {own === null ? null : own ? (
        <div className="space-y-3 rounded-2xl border border-gold/20 bg-navy-mid p-4">
          <p className="text-sm leading-relaxed text-offwhite/80">{list.open ? 'Así ven tu lista tus amigos. Ellos encuentran aquí cómo aportar.' : 'Esta lista ya está cerrada.'}</p>
          <Link href="/cuenta/listas" className="flex min-h-[50px] items-center justify-center rounded-xl bg-gold text-sm font-semibold text-navy">Volver a mis listas</Link>
        </div>
      ) : thanks ? (
        <p role="status" className="rounded-2xl border border-gold/30 bg-navy-light p-4 text-sm text-offwhite">{copy.wish_thanks}</p>
      ) : (
        <Contribute list={list} signedIn={signedIn} onDone={() => { setThanks(true); load(list.slug); }} />
      )}
    </div>
  );
}

export default function ListaClient() {
  return (
    <LanguageProvider>
      <div className="page-enter min-h-screen bg-navy">
        <Header />
        <section className="px-6 pb-20 pt-32"><div className="mx-auto max-w-md"><Lista /></div></section>
        <Footer />
        <CookieBanner />
      </div>
    </LanguageProvider>
  );
}
