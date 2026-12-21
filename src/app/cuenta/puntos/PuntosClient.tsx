'use client';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import type { PointsView } from '@/lib/loyalty-logic';
import { discountScanUrl, formatDate, usd } from '@/lib/loyalty-logic';
import QrCode from '../QrCode';
import ClubShell, { getJson, postJson } from '../ClubShell';

// "Sus puntos" (design: Programa de lealtad). Everything shown comes from the ledger and the shop's settings; a part with no data is not drawn,
// never filled with an invented number. DRAFT TEXTS (usted): Julio approves them.

const ERRORS: Record<string, string> = {
  not_enough_points: 'No le alcanzan los puntos para este canje.',
  already_done: 'Este canje ya se había hecho. Revise sus descuentos.',
  not_found: 'Ese descuento ya no está disponible.',
  no_session: 'Su sesión venció. Vuelva a entrar.',
  unavailable: 'No pudimos conectar en este momento. Intente de nuevo en un minuto.',
};

function Points() {
  const [view, setView] = useState<PointsView | null>(null);
  const [error, setError] = useState('');
  const [asking, setAsking] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ amountCents: number } | null>(null);
  const nonces = useRef<Record<number, string>>({}); // one per reward until it succeeds: a retry after a lost answer is the SAME request

  const load = useCallback(async () => {
    try {
      const { status, out } = await getJson<{ points?: PointsView }>('/api/cuenta/puntos');
      if (status === 200 && out.ok && out.points) { setView(out.points); setError(''); } else setError(ERRORS[String(out.error)] ?? ERRORS.unavailable);
    } catch { setError(ERRORS.unavailable); }
  }, []);
  useEffect(() => { load(); }, [load]);

  async function redeem(id: number, amountCents: number) {
    setBusy(true); setError('');
    nonces.current[id] ??= crypto.randomUUID().replace(/-/g, '');
    try {
      const { status, out } = await postJson('/api/cuenta/canjear', { rewardId: id, nonce: nonces.current[id] });
      if (status === 200 && out.ok) { delete nonces.current[id]; setDone({ amountCents }); setAsking(null); await load(); }
      else { if (out.error !== 'unavailable') delete nonces.current[id]; setError(ERRORS[String(out.error)] ?? ERRORS.unavailable); setAsking(null); }
    } catch { setError(ERRORS.unavailable); }
    setBusy(false);
  }

  if (!view) return error ? <p role="alert" className="text-sm text-gold">{error}</p> : <p role="status" className="text-offwhite/60">Cargando…</p>;
  const v = view;
  const levelPct = v.level?.next ? Math.max(0, Math.min(100, Math.floor((v.earnedTotal / (v.earnedTotal + v.level.next.missing)) * 100))) : 100;
  return (
    <div className="space-y-8">
      <section aria-label="Saldo de puntos" className="rounded-2xl border border-gold/40 bg-navy-light p-5">
        <div className="mb-4 flex items-center justify-between gap-3 text-xs">
          {v.level ? <span className="uppercase tracking-wide-md text-gold">Nivel {v.level.name}</span> : <span />}
          {v.memberSince ? <span className="text-offwhite/60">Miembro desde {new Date(v.memberSince - 5 * 3_600_000).getUTCFullYear()}</span> : null}
        </div>
        <p className="mb-4 flex items-baseline gap-2"><span className="font-display text-5xl font-bold leading-none text-gold">{v.balance.toLocaleString('en-US')}</span><span className="text-sm text-offwhite/70">puntos</span></p>
        {v.level?.next ? (
          <>
            <div role="progressbar" aria-label={`Avance hacia el nivel ${v.level.next.name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={levelPct} className="mb-3 h-2 overflow-hidden rounded-full bg-offwhite/10">
              <div className="h-2 rounded-full bg-gold" style={{ width: `${levelPct}%` }} />
            </div>
            <p className="text-sm text-offwhite/90">{v.level.next.missing.toLocaleString('en-US')} puntos más para el nivel {v.level.next.name}.</p>
          </>
        ) : v.level ? <p className="text-sm text-offwhite/90">Usted ya tiene el nivel más alto.</p> : null}
      </section>

      <section aria-labelledby="como">
        <h2 id="como" className="mb-3 text-sm font-semibold text-offwhite">Cómo suma puntos</h2>
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-xl border border-gold/20 bg-navy-mid p-3"><p className="text-lg font-semibold text-gold">{v.rules.earnPercent}%</p><p className="text-xs leading-snug text-offwhite/70">de cada compra vuelve en puntos</p></div>
          <div className="rounded-xl border border-gold/20 bg-navy-mid p-3"><p className="text-lg font-semibold text-gold">x2</p><p className="text-xs leading-snug text-offwhite/70">{v.rules.multiplier === 2 ? 'activo ahora, por campaña especial' : 'en campañas especiales'}</p></div>
        </div>
      </section>

      <section aria-labelledby="canje">
        <h2 id="canje" className="mb-1 text-sm font-semibold text-offwhite">Canjee en tienda</h2>
        <p className="mb-3 text-xs leading-relaxed text-offwhite/60">Use sus puntos como descuento en su próxima compra en tienda.</p>
        {done ? (
          <p role="status" className="mb-3 rounded-xl border border-gold/40 bg-navy-light p-3 text-sm text-offwhite">
            Listo: su descuento de {usd(done.amountCents)} ya está disponible. Muéstrelo en caja.
          </p>
        ) : null}
        {error ? <p role="alert" className="mb-3 text-sm text-gold">{error}</p> : null}
        {v.rewards.length === 0 ? <p className="text-sm text-offwhite/60">Muy pronto podrá canjear sus puntos por descuentos.</p> : (
          <ul className="space-y-2">
            {v.rewards.map((r) => (
              <li key={r.id} className="rounded-xl border border-gold/20 bg-navy-mid p-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-offwhite">Descuento de {usd(r.amountCents)}</p>
                    <p className="text-xs text-offwhite/60">{r.pointsCost.toLocaleString('en-US')} puntos</p>
                  </div>
                  {r.unlocked ? (
                    asking === r.id ? null : <button type="button" onClick={() => { setAsking(r.id); setError(''); setDone(null); }} className="min-h-[44px] rounded-lg bg-gold px-4 text-sm font-semibold text-navy">Canjear</button>
                  ) : <span className="text-xs text-offwhite/50">Le faltan {(r.pointsCost - v.balance).toLocaleString('en-US')}</span>}
                </div>
                {asking === r.id ? (
                  <div className="mt-3 border-t border-gold/20 pt-3">
                    <p className="mb-3 text-sm text-offwhite/80">¿Canjear {r.pointsCost.toLocaleString('en-US')} puntos por un descuento de {usd(r.amountCents)} en tienda?</p>
                    <div className="flex gap-2">
                      <button type="button" disabled={busy} onClick={() => redeem(r.id, r.amountCents)} className="min-h-[44px] flex-1 rounded-lg bg-gold px-4 text-sm font-semibold text-navy">{busy ? 'Canjeando…' : 'Sí, canjear'}</button>
                      <button type="button" disabled={busy} onClick={() => setAsking(null)} className="min-h-[44px] rounded-lg border border-gold/30 px-4 text-sm text-offwhite">Cancelar</button>
                    </div>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      {v.discounts && v.discounts.length ? (
        <section aria-labelledby="descuentos">
          <h2 id="descuentos" className="mb-3 text-sm font-semibold text-offwhite">Sus descuentos listos</h2>
          <ul className="space-y-2">
            {v.discounts.map((d) => (
              <li key={d.code} className="rounded-xl border border-gold/40 bg-navy-light p-3">
                <div className="flex items-baseline justify-between gap-3"><span className="font-display text-2xl font-bold text-offwhite">{usd(d.amountCents)}</span><span className="text-xs text-offwhite/60">{d.expiresAt ? `Vence ${formatDate(d.expiresAt)}` : 'Sin fecha de vencimiento'}</span></div>
                <div className="mt-2 flex items-center gap-3"><QrCode text={discountScanUrl(d.code)} label={`Código QR del descuento ${d.code}, para usar en tienda`} size={96} /><p className="text-xs text-offwhite/70">Muestre este código en caja: <span className="whitespace-nowrap tracking-wide-md text-gold">{d.code}</span></p></div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {v.tiers && v.tiers.length ? (
        <section aria-labelledby="beneficios">
          <h2 id="beneficios" className="mb-3 text-sm font-semibold text-offwhite">Beneficios exclusivos por nivel</h2>
          <ul className="space-y-2">
            {v.tiers.map((t) => (
              <li key={t.name} className={`rounded-xl border p-3 ${t.current ? 'border-gold bg-navy-light ring-1 ring-gold' : 'border-gold/20 bg-navy-mid'}`}>
                <p className="mb-1 flex items-center justify-between text-sm font-medium text-offwhite"><span>Nivel {t.name}</span>{t.current ? <span className="text-2xs uppercase tracking-wide-md text-gold">Su nivel</span> : null}</p>
                <ul className="space-y-0.5 text-xs leading-snug text-offwhite/70">{t.benefits.map((b) => <li key={b}>· {b}</li>)}</ul>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="actividad">
        <h2 id="actividad" className="mb-3 text-sm font-semibold text-offwhite">Actividad reciente</h2>
        {v.activity.length === 0 ? <p className="text-sm text-offwhite/60">Todavía no hay movimientos. Sus puntos aparecerán aquí después de su primera compra.</p> : (
          <ul>
            {v.activity.map((a, i) => (
              <li key={i} className="flex items-baseline justify-between gap-3 border-b border-gold/10 py-2.5 text-sm last:border-b-0">
                <span className="text-offwhite/90">{a.label}{a.multiplier > 1 ? ` · x${a.multiplier}` : ''}<span className="block text-xs text-offwhite/50">{formatDate(a.at)}</span></span>
                <span className={a.delta > 0 ? 'font-medium text-gold' : 'text-offwhite/70'}>{a.delta > 0 ? '+' : '−'}{Math.abs(a.delta).toLocaleString('en-US')}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export default function PuntosClient() {
  return <ClubShell active="puntos" eyebrow="Panama Treasures · Club" title="Sus puntos">{() => <Points />}</ClubShell>;
}
