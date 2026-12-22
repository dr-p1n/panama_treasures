'use client';
import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { fillCopy } from '@/lib/client-copy-logic';
import { usd } from '@/lib/loyalty-logic';
import { OCCASIONS, type ListKind, type MyWishlist } from '@/lib/wishlist-logic';
import { useShopLimits } from '@/lib/use-gift-limits';
import { availablePieces } from '@/lib/wishlist-catalog';
import ClubShell, { getJson, postJson } from '../ClubShell';
import { useTopOnChange } from '../use-top-on-change';

// "Mis listas de deseos": the lists I made (with what each has raised and its public link) and the form to make a new one. A list is a piece of the
// catalog or a contribution to my Bóveda; friends contribute from the public page (/lista). DRAFT TEXTS (usted): Julio approves them.

const FIELD_ERRORS: Record<string, string> = {
  kind: 'Elija qué desea pedir.',
  occasion: 'Elija la ocasión.',
  pieceId: 'Elija una pieza del catálogo.',
  title: 'Póngale un nombre a la lista.',
};
const tooMany = (n: number) => `Ya tiene ${n} ${n === 1 ? 'lista abierta' : 'listas abiertas'}. Cierre una para crear otra.`;
const KIND_LABEL: Record<ListKind, string> = { piece: 'Una pieza', wallet: 'Aporte a mi Bóveda', open: 'Regalos de Panama Treasures' };
const UNAVAILABLE = 'No pudimos conectar en este momento. Intente de nuevo en un minuto.';

function Lists() {
  const { wish, copy: texts } = useShopLimits(); // goal range and open-lists limit the shop set (Admin → Lealtad → Ajustes) and its texts (Admin → Lealtad → Textos)
  const [lists, setLists] = useState<MyWishlist[] | null>(null);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState('');
  const [canShare, setCanShare] = useState(false); // the phone's own share menu
  const [ready, setReady] = useState(''); // slug of the list just made: shows «Su lista está lista»
  const [kind, setKind] = useState<ListKind>('piece');
  const [occasion, setOccasion] = useState<string>('cumpleanos');
  const [pieceId, setPieceId] = useState('');
  const [title, setTitle] = useState('');
  const [goal, setGoal] = useState('');
  const [message, setMessage] = useState('');
  const pieces = useMemo(() => availablePieces(), []);
  const chosen = kind === 'piece' ? pieces.find((p) => p.id === pieceId) : undefined;

  // «Agregar a mi lista» on a watch page arrives as ?pieza=<id>: the new-list form opens with that piece chosen. A piece no longer for sale is ignored.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('pieza');
    if (id && pieces.some((p) => p.id === id)) { setPieceId(id); setKind('piece'); setCreating(true); }
  }, [pieces]);
  const forgetPiece = () => window.history.replaceState(window.history.state, '', '/cuenta/listas'); // so a reload does not open the form again

  const load = () => getJson<{ lists?: MyWishlist[] }>('/api/cuenta/listas')
    .then(({ status, out }) => { if (status === 200 && out.ok && out.lists) setLists(out.lists); else setError(out.error === 'no_session' ? 'Su sesión venció. Vuelva a entrar.' : UNAVAILABLE); })
    .catch(() => setError(UNAVAILABLE));
  useEffect(() => { load(); setCanShare(typeof navigator.share === 'function'); }, []);

  const link = (slug: string) => `${window.location.origin}/lista?c=${slug}`;
  async function copy(slug: string) {
    try { await navigator.clipboard.writeText(link(slug)); setCopied(slug); setTimeout(() => setCopied(''), 2500); } catch { setError('No pudimos copiar el enlace. Mantenga presionado el enlace para copiarlo.'); }
  }

  async function share(slug: string) {
    try { await navigator.share({ text: fillCopy(texts.wish_share_text, { enlace: link(slug) }) }); }
    catch (e) { if ((e as { name?: string }).name !== 'AbortError') await copy(slug); } // closing the menu is not an error
  }
  const shareButtons = (slug: string) => (
    <>
      {canShare ? <button type="button" onClick={() => share(slug)} className="col-span-2 min-h-[44px] rounded-xl bg-gold text-sm font-semibold text-navy">Compartir</button> : null}
      <button type="button" onClick={() => copy(slug)} className={`min-h-[44px] rounded-xl border border-gold/30 text-sm text-offwhite ${canShare ? '' : 'col-span-2'}`}>{copied === slug ? 'Enlace copiado' : 'Copiar enlace'}</button>
      <a href={`https://wa.me/?text=${encodeURIComponent(fillCopy(texts.wish_share_text, { enlace: link(slug) }))}`} target="_blank" rel="noopener noreferrer" className={`flex min-h-[44px] items-center justify-center rounded-xl text-sm ${canShare ? 'border border-gold/30 text-offwhite' : 'col-span-2 bg-gold font-semibold text-navy'}`}>{canShare ? 'WhatsApp' : 'Enviar por WhatsApp'}</a>
    </>
  );

  async function create(e: React.FormEvent) {
    e.preventDefault(); setError(''); setBusy(true);
    try {
      const { status, out } = await postJson<{ fields?: string[]; slug?: string }>('/api/cuenta/listas', { kind, occasion, pieceId: kind === 'piece' ? pieceId : '', title, goalCents: kind === 'wallet' ? Number(goal.replace(/\D/g, '')) * 100 : 0, message });
      if (status === 200 && out.ok) { setCreating(false); setTitle(''); setGoal(''); setMessage(''); setPieceId(''); forgetPiece(); await load(); setReady(out.slug ?? ''); }
      else if (status === 400 && out.fields?.length) setError(out.fields[0] === 'goalCents' ? `Escriba una meta entre ${usd(wish.goalMinCents)} y ${usd(wish.goalMaxCents)}, en dólares enteros.` : FIELD_ERRORS[out.fields[0]] ?? 'Revise los datos de la lista.');
      else if (status === 409) setError(tooMany(wish.maxOpen));
      else if (out.error === 'no_session') setError('Su sesión venció. Vuelva a entrar.');
      else setError(UNAVAILABLE);
    } catch { setError(UNAVAILABLE); }
    setBusy(false);
  }

  async function close(slug: string) {
    if (!window.confirm('¿Cerrar esta lista? Ya no recibirá más aportes. Lo reunido se queda en su Bóveda.')) return;
    const { status } = await postJson('/api/cuenta/listas/cerrar', { slug });
    if (status === 200) await load(); else setError(UNAVAILABLE);
  }

  const full = !!lists && lists.filter((l) => l.open).length >= wish.maxOpen;
  const formOpen = !!lists && creating && !full; // while creating, only the form is on screen
  useTopOnChange(formOpen);
  useTopOnChange(!!ready);

  const pick = (on: boolean) => (on ? 'border-gold bg-navy-light ring-1 ring-gold' : 'border-gold/20 bg-navy-mid');
  if (!lists) return error ? <p role="alert" className="text-sm text-gold">{error}</p> : <p role="status" className="text-offwhite/60">Cargando…</p>;

  const made = lists.find((l) => l.slug === ready);
  if (made) {
    return (
      <div className="space-y-4">
        {error ? <p role="alert" className="text-sm text-gold">{error}</p> : null}
        <div role="status" className="space-y-1 text-center"><h2 className="font-display text-2xl text-offwhite">Su lista está lista</h2><p className="text-sm leading-relaxed text-offwhite/70">«{made.title}». Compártala para que sus amigos aporten.</p></div>
        <div className="grid grid-cols-2 gap-2">
          {shareButtons(made.slug)}
          <Link href={`/lista?c=${made.slug}`} className="col-span-2 flex min-h-[44px] items-center justify-center rounded-xl border border-gold/30 text-sm text-offwhite">Ver mi lista</Link>
          <button type="button" onClick={() => { setReady(''); setError(''); }} className="col-span-2 min-h-[44px] text-sm text-offwhite/60 underline hover:text-gold">Volver a mis listas</button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {formOpen ? null : (<>
      <p className="text-sm leading-relaxed text-offwhite/70">{texts.wish_intro}</p>

      {lists.length === 0 ? <p className="text-sm text-offwhite/60">Todavía no tiene listas.</p> : null}

      <ul className="space-y-3">
        {lists.map((l) => (
          <li key={l.slug} className={`rounded-2xl border p-4 ${l.open ? 'border-gold/30 bg-navy-light' : 'border-gold/15 bg-navy-mid opacity-70'}`}>
            <div className="flex items-start gap-3">
              {l.pieceImage ? <img src={l.pieceImage} alt="" width={64} height={64} className="h-16 w-16 flex-none rounded-lg bg-white object-contain" /> : null}
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-offwhite">{l.title}</p>
                <p className="text-xs text-offwhite/60">{l.occasionLabel} · {KIND_LABEL[l.kind]}{l.open ? '' : ' · Cerrada'}</p>
              </div>
            </div>
            {l.goalCents > 0 ? (
              <>
                <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-offwhite/10" role="img" aria-label={`${l.pct} % de la meta`}><div className="h-full rounded-full bg-gold" style={{ width: `${l.pct}%` }} /></div>
                <p className="mt-2 text-sm text-offwhite/80"><span className="font-semibold text-gold">{usd(l.raisedCents)}</span> de {usd(l.goalCents)} · {l.count === 1 ? '1 aporte' : `${l.count} aportes`}{l.reached ? ' · ¡Meta alcanzada!' : ''}</p>
              </>
            ) : (
              <p className="mt-3 text-sm text-offwhite/80"><span className="font-semibold text-gold">{usd(l.raisedCents)}</span> recibidos · {l.count === 1 ? '1 aporte' : `${l.count} aportes`}</p>
            )}
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Link href={`/lista?c=${l.slug}`} className="col-span-2 flex min-h-[44px] items-center justify-center rounded-xl border border-gold/30 text-sm text-offwhite">Ver mi lista</Link>
              {l.open ? (
                <>
                  {shareButtons(l.slug)}
                  <button type="button" onClick={() => close(l.slug)} className="col-span-2 min-h-[40px] text-sm text-offwhite/60 underline hover:text-gold">Cerrar lista</button>
                </>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      </>)}

      {formOpen ? (
        <form onSubmit={create} noValidate className="space-y-5 rounded-2xl border border-gold/20 bg-navy-mid p-4">
          <h2 className="text-sm font-semibold text-offwhite">Nueva lista</h2>
          <div className="grid gap-2">
            {([['piece', 'Una pieza del catálogo', 'Sus amigos reúnen el precio de un reloj.'], ['wallet', 'Un aporte a mi Bóveda', 'Usted pone una meta en dólares.'], ['open', 'Regalos de Panama Treasures', 'Sin una cifra: cada aporte suma.']] as const).map(([k, label, sub]) => (
              <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={`min-h-[56px] rounded-xl border px-4 text-left ${pick(kind === k)}`}><span className="block text-sm font-semibold text-offwhite">{label}</span><span className="block text-xs text-offwhite/60">{sub}</span></button>
            ))}
          </div>
          {kind === 'piece' ? (
            <label className="block"><span className="text-xs uppercase tracking-widest text-offwhite/60">Pieza</span>
              <select value={pieceId} onChange={(e) => setPieceId(e.target.value)} className="form-input"><option value="">Elija una pieza</option>{pieces.map((p) => <option key={p.id} value={p.id}>{p.title} — {usd(p.priceCents)}</option>)}</select>
              <span className="mt-1 block text-xs text-offwhite/50">La meta es el precio de la pieza.</span></label>
          ) : null}
          {chosen ? (
            <div className="flex items-center gap-3 rounded-xl border border-gold/20 bg-navy-light p-3">
              <img src={chosen.image} alt="" width={80} height={80} className="h-20 w-20 flex-none rounded-lg bg-white object-contain" />
              <p className="text-sm text-offwhite">{chosen.title}<span className="block font-semibold text-gold">{usd(chosen.priceCents)}</span></p>
            </div>
          ) : null}
          {kind === 'piece' ? null : (
            <>
              <label className="block"><span className="text-xs uppercase tracking-widest text-offwhite/60">Nombre de la lista</span><input value={title} onChange={(e) => setTitle(e.target.value)} type="text" maxLength={60} placeholder={texts.wish_title_ph} className="form-input" /></label>
              {kind === 'open' ? <p className="text-xs text-offwhite/50">Cada aporte llega a su Bóveda como un lingote. La lista sigue abierta hasta que usted la cierre.</p> : (
              <label className="block"><span className="text-xs uppercase tracking-widest text-offwhite/60">Meta en dólares</span><input value={goal} onChange={(e) => setGoal(e.target.value.replace(/\D/g, '').slice(0, 5))} type="text" inputMode="numeric" placeholder="500" className="form-input" /><span className="mt-1 block text-xs text-offwhite/50">Desde {usd(wish.goalMinCents)} hasta {usd(wish.goalMaxCents)}, en dólares enteros.</span></label>)}
            </>
          )}
          <div><span className="text-xs uppercase tracking-widest text-offwhite/60">Ocasión</span>
            <div className="mt-2 flex flex-wrap gap-2">{OCCASIONS.map((o) => <button key={o.id} type="button" aria-pressed={occasion === o.id} onClick={() => setOccasion(o.id)} className={`min-h-[44px] rounded-full border px-4 text-sm text-offwhite ${pick(occasion === o.id)}`}>{o.label}</button>)}</div></div>
          <label className="block"><span className="text-xs uppercase tracking-widest text-offwhite/60">Mensaje (opcional)</span><textarea value={message} onChange={(e) => setMessage(e.target.value)} maxLength={200} rows={3} className="form-input resize-none" placeholder={texts.wish_message_ph} /></label>
          {error ? <p role="alert" className="text-sm text-gold">{error}</p> : null}
          <div className="flex gap-2">
            <button type="button" onClick={() => { setCreating(false); setError(''); setPieceId(''); forgetPiece(); }} className="min-h-[50px] rounded-xl border border-gold/30 px-5 text-sm text-offwhite">Cancelar</button>
            <button type="submit" disabled={busy} className="min-h-[50px] flex-1 rounded-xl bg-gold text-sm font-semibold text-navy">{busy ? 'Un momento…' : 'Crear lista'}</button>
          </div>
        </form>
      ) : (
        <>
          {error ? <p role="alert" className="text-sm text-gold">{error}</p> : null}
          {full
            ? <p className="text-center text-sm text-offwhite/60">{tooMany(wish.maxOpen)}</p>
            : <button type="button" onClick={() => { setCreating(true); setError(''); }} className="min-h-[50px] w-full rounded-xl bg-gold text-sm font-semibold text-navy">Crear una lista de deseos</button>}
        </>
      )}
      <Link href="/cuenta/regalar" className="block min-h-[44px] text-center text-sm text-offwhite/60 underline hover:text-gold">Regalar un lingote</Link>
    </div>
  );
}

export default function ListasClient() {
  return <ClubShell active="listas" eyebrow="Panama Treasures" title="Mis listas de deseos">{() => <Lists />}</ClubShell>;
}
