'use client';
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { isGiftAmount, usd } from '@/lib/loyalty-logic';
import { fillCopy, giftWaText } from '@/lib/client-copy-logic';
import { useShopLimits } from '@/lib/use-gift-limits';
import ClubShell, { postJson, type Me } from '../ClubShell';
import { useTopOnChange } from '../use-top-on-change';
import YappyPay from '@/components/YappyPay';

// "Regale un lingote": the 4 steps of the design (monto → personalizar → pago → confirmación). The certificate is created by the SERVER only after
// the payment is confirmed; this page never creates it. While the site cannot take payments (`payments` false), the first screen says so and the button
// writes to the shop on WhatsApp: nobody fills in three steps to find out.
// «Para mí» (?para=mi) is the same order with the buyer as recipient, so it skips step 2.
// DRAFT TEXTS (usted): Julio approves them.

type Method = 'yappy' | 'paguelofacil';
const METHODS: Array<{ id: Method; name: string; sub: string }> = [
  { id: 'yappy', name: 'Yappy', sub: 'Paga desde tu banca móvil' },
  { id: 'paguelofacil', name: 'Tarjeta', sub: 'Crédito o débito, con PagueloFacil' },
];
const FIELD_ERRORS: Record<string, string> = {
  recipientName: 'Escribe el nombre de quien lo recibe.',
  recipientEmail: 'Revisa el correo de quien lo recibe: es donde le llegará el regalo.',
  recipientWhatsapp: 'Revisa el WhatsApp (con código de país) o déjalo en blanco.',
  method: 'Elige cómo deseas pagar.',
};

function Gift({ me, self, setSelf }: { me: Me; self: boolean; setSelf: (v: boolean) => void }) {
  const { gift: limits, copy, payments, yappyScript } = useShopLimits(); // the shop's quick amounts and "Otro" range (Admin → Lealtad → Ajustes) and its texts (Admin → Lealtad → Textos)
  const amountError = `Escribe un monto entre ${usd(limits.minCents)} y ${usd(limits.maxCents)}, en dólares enteros.`;
  const [step, setStep] = useState(1);
  const stepTop = useTopOnChange<HTMLParagraphElement>(step);
  const [amount, setAmount] = useState<number>(25_000);
  const [custom, setCustom] = useState(false); // "Otro": the buyer types the amount
  const [customText, setCustomText] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [wa, setWa] = useState('');
  const [message, setMessage] = useState('');
  const [method, setMethod] = useState<Method>('yappy');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState('');

  const waText = encodeURIComponent(self ? fillCopy(copy.wa_self_text, { monto: usd(amount), nombre: me.name }) : giftWaText(copy.wa_gift_text, { monto: usd(amount), nombre: name.trim(), correo: email.trim().toLowerCase() }));
  const order = self ? [1, 3, 4] : [1, 2, 3, 4];
  const shown = order.indexOf(step) + 1;

  const recipientProblem = () => (!name.trim() ? FIELD_ERRORS.recipientName : !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim()) ? FIELD_ERRORS.recipientEmail : '');
  // With payments closed the WhatsApp message is the whole order, so it must say the amount and, for a gift, who receives it.
  const orderByWhatsapp = (e: React.MouseEvent) => {
    const problem = !isGiftAmount(amount, limits) ? amountError : self ? '' : recipientProblem();
    if (problem) { e.preventDefault(); setError(problem); }
  };

  const yappy = step === 3 && method === 'yappy' && yappyScript; // Yappy brings its own button in place of "Pagar"

  // what the server receives; «para mí» sends the buyer as recipient
  const orderBody = { amountCents: amount, recipientName: self ? me.name : name, recipientEmail: self ? me.email : email, recipientWhatsapp: self ? '' : wa, message: self ? '' : message };

  function next() {
    setError('');
    if (step === 1 && !isGiftAmount(amount, limits)) return setError(amountError);
    if (step === 2) {
      if (recipientProblem()) return setError(recipientProblem());
      if (wa.trim() && !/^\d{8,15}$/.test(wa.replace(/\D/g, ''))) return setError(FIELD_ERRORS.recipientWhatsapp);
    }
    if (step === 3) return pay();
    if (step === 4) { setStep(1); setName(''); setEmail(''); setWa(''); setMessage(''); setCode(''); return; }
    setStep(order[shown]);
  }

  async function pay() {
    setBusy(true); setError('');
    try {
      const { status, out } = await postJson<{ code?: string; fields?: string[] }>('/api/cuenta/regalo', { ...orderBody, method });
      if (status === 200 && out.ok && out.code) { setCode(out.code); setStep(4); }
      else if (status === 400 && out.fields?.length) setError(out.fields[0] === 'amount' ? amountError : FIELD_ERRORS[out.fields[0]] ?? 'Revisa los datos del regalo.');
      else if (out.error === 'payments_unavailable') setError(copy.pay_unavailable_gift);
      else if (out.error === 'no_session') setError('Tu sesión venció. Vuelve a entrar.');
      else setError('No pudimos conectar en este momento. Intenta de nuevo en un minuto.');
    } catch { setError('No pudimos conectar en este momento. Intenta de nuevo en un minuto.'); }
    setBusy(false);
  }

  if (payments === null) return <p role="status" className="text-offwhite/60">Cargando…</p>;
  const closed = !payments;

  const pick = (on: boolean) => (on ? 'border-gold bg-navy-light ring-1 ring-gold' : 'border-gold/20 bg-navy-mid');
  const recipientFields = (
    <>
      <label className="block"><span className="text-xs uppercase tracking-widest text-offwhite/60">Para</span><input value={name} onChange={(e) => { setName(e.target.value); setError(''); }} type="text" autoComplete="off" maxLength={60} className="form-input" /></label>
      <label className="block"><span className="text-xs uppercase tracking-widest text-offwhite/60">Correo de quien lo recibe</span><input value={email} onChange={(e) => { setEmail(e.target.value); setError(''); }} type="email" inputMode="email" autoCapitalize="none" spellCheck={false} maxLength={254} className="form-input" /><span className="mt-1 block text-xs text-offwhite/50">{closed ? 'Con ese correo verá el lingote en su Bóveda.' : 'Ahí le llegará el regalo. Entrará a su Bóveda con ese mismo correo.'}</span></label>
    </>
  );

  return (
    <div className="space-y-6">
      {closed ? (
        <p className="rounded-xl border border-gold/40 bg-navy-light p-4 text-sm leading-relaxed text-offwhite">{copy.pay_unavailable_gift}</p>
      ) : (
        <>
          <p ref={stepTop} className="scroll-mt-32 text-2xs uppercase tracking-ultra text-gold-dark">Paso {shown} de {order.length}</p>
          <div className="flex gap-1.5" aria-hidden="true">{order.map((n) => <div key={n} className={`h-1 flex-1 rounded-full ${n <= step ? 'bg-gold' : 'bg-offwhite/10'}`} />)}</div>
        </>
      )}

      {step === 1 ? (
        <div role="group" aria-label="Para quién es el lingote" className="grid grid-cols-2 gap-2">
          {([[true, 'Para mí'], [false, 'Para regalar']] as const).map(([v, label]) => (
            <button key={label} type="button" aria-pressed={self === v} onClick={() => { setSelf(v); setError(''); }} className={`min-h-[44px] rounded-xl border text-sm font-semibold text-offwhite ${pick(self === v)}`}>{label}</button>
          ))}
        </div>
      ) : null}

      {closed ? null : (
        <div className="flex aspect-[1.6] flex-col justify-between rounded-2xl border border-gold/40 bg-navy-light p-5" role="img" aria-label={`Lingote de ${usd(amount)}${self ? ' para ti' : step >= 2 && name ? ` para ${name}` : ''}`}>
          <div className="flex items-center justify-between"><span className="font-display text-lg text-gold">Panama Treasures</span><span className="text-2xs uppercase tracking-wide-lg text-offwhite/60">Lingote</span></div>
          <div><p className="font-display text-4xl font-bold leading-none text-offwhite">{amount > 0 ? usd(amount) : '$—'}</p><p className="mt-1 text-sm text-offwhite/70">Para: {self ? me.name : step >= 2 && name.trim() ? name.trim() : '—'}</p></div>
        </div>
      )}

      {step === 1 ? (
        <div>
          <h2 className="mb-3 text-sm font-semibold text-offwhite">Elige el monto</h2>
          <div className="grid grid-cols-2 gap-2">
            {limits.quickCents.map((a) => (
              <button key={a} type="button" aria-pressed={!custom && a === amount} onClick={() => { setCustom(false); setAmount(a); setError(''); }} className={`min-h-[52px] rounded-xl border text-base font-semibold text-offwhite ${pick(!custom && a === amount)}`}>{usd(a)}</button>
            ))}
            <button type="button" aria-pressed={custom} onClick={() => { setCustom(true); setAmount(Number(customText) * 100 || 0); setError(''); }} className={`col-span-2 min-h-[52px] rounded-xl border text-base font-semibold text-offwhite ${pick(custom)}`}>Otro monto</button>
          </div>
          {custom ? (
            <label className="mt-3 block"><span className="text-xs uppercase tracking-widest text-offwhite/60">Monto en dólares</span>
              <input value={customText} onChange={(e) => { const t = e.target.value.replace(/\D/g, '').slice(0, 5); setCustomText(t); setAmount(Number(t) * 100); }} type="text" inputMode="numeric" autoComplete="off" placeholder="150" className="form-input" />
              <span className="mt-1 block text-xs text-offwhite/50">Desde {usd(limits.minCents)} hasta {usd(limits.maxCents)}, en dólares enteros.</span>
            </label>
          ) : null}
          {closed && !self ? <div className="mt-5 space-y-5">{recipientFields}</div> : null}
          {self ? null : <p className="mt-5 text-sm leading-relaxed text-offwhite/60">¿Prefieres una lista de deseos para que entre varios te regalen? <Link href="/cuenta/listas" className="inline-flex min-h-[44px] items-center text-gold underline">Crear mi lista</Link></p>}
        </div>
      ) : null}

      {step === 2 ? (
        <div className="space-y-5">
          <h2 className="text-sm font-semibold text-offwhite">Personalícelo</h2>
          {recipientFields}
          <label className="block"><span className="text-xs uppercase tracking-widest text-offwhite/60">WhatsApp de quien lo recibe (opcional)</span><input value={wa} onChange={(e) => setWa(e.target.value)} type="tel" inputMode="tel" maxLength={24} placeholder="+507 6000-0000" className="form-input" /></label>
          <label className="block"><span className="text-xs uppercase tracking-widest text-offwhite/60">Mensaje (opcional)</span><textarea value={message} onChange={(e) => setMessage(e.target.value)} maxLength={200} rows={3} className="form-input resize-none" placeholder={copy.gift_message_ph} /></label>
        </div>
      ) : null}

      {step === 3 ? (
        <div className="space-y-2.5">
          <h2 className="text-sm font-semibold text-offwhite">¿Cómo desea pagar?</h2>
          {METHODS.map((m) => (
            <button key={m.id} type="button" aria-pressed={m.id === method} onClick={() => setMethod(m.id)} className={`flex min-h-[56px] w-full items-center justify-between rounded-xl border px-4 text-left ${pick(m.id === method)}`}>
              <span><span className="block text-sm font-semibold text-offwhite">{m.name}</span><span className="block text-xs text-offwhite/60">{m.sub}</span></span>
              <span className={`h-[18px] w-[18px] rounded-full border-2 ${m.id === method ? 'border-gold bg-gold' : 'border-offwhite/40'}`} aria-hidden="true" />
            </button>
          ))}
          <p className="text-xs text-offwhite/50">{fillCopy(self ? copy.pay_note_self : copy.pay_note, { correo: me.email })}</p>
        </div>
      ) : null}

      {step === 4 ? (
        <div className="flex flex-col items-center gap-3 pt-2 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-gold"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#0A0A0A" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l5 5L20 7" /></svg></div>
          <h2 className="font-display text-2xl text-offwhite">{self ? copy.self_done_title : copy.gift_done_title}</h2>
          <p className="text-sm leading-relaxed text-offwhite/70">{self ? copy.self_done_body : fillCopy(copy.gift_done_body, { nombre: name })}</p>
          {code ? <p className="text-sm tracking-wide-md text-gold">CÓDIGO {code}</p> : null}
        </div>
      ) : null}

      {error ? (
        <div role="alert" className="space-y-2 text-sm text-gold">
          <p>{error}</p>
          {error === copy.pay_unavailable_gift ? <a href={`https://wa.me/${copy.whatsapp_number}?text=${waText}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[44px] items-center underline">Escribir por WhatsApp</a> : null}
        </div>
      ) : null}

      {yappy && !closed ? (
        <YappyPay scriptUrl={yappy} url="/api/cuenta/regalo" body={orderBody}
          check={() => (isGiftAmount(amount, limits) ? null : amountError)} onPaid={(c) => { setCode(c ?? ''); setStep(4); }} />
      ) : null}

      {closed ? (
        <a href={`https://wa.me/${copy.whatsapp_number}?text=${waText}`} target="_blank" rel="noopener noreferrer"
          onClick={orderByWhatsapp}
          className="flex min-h-[50px] items-center justify-center rounded-xl bg-gold text-sm font-semibold text-navy">Pedirlo por WhatsApp</a>
      ) : null}

      <div className={closed ? 'hidden' : 'flex gap-2'}>
        {step > 1 && step < 4 ? <button type="button" onClick={() => { setStep(order[shown - 2]); setError(''); }} className="min-h-[50px] rounded-xl border border-gold/30 px-5 text-sm text-offwhite">Atrás</button> : null}
        {yappy ? null : <button type="button" disabled={busy} onClick={next} className="min-h-[50px] flex-1 rounded-xl bg-gold text-sm font-semibold text-navy">{busy ? 'Un momento…' : step === 3 ? `Pagar ${usd(amount)}` : step === 4 ? (self ? 'Comprar otro' : 'Regalar otro') : 'Continuar'}</button>}
      </div>
      {step === 4 ? <Link href="/cuenta/billetera" className="block min-h-[44px] text-center text-sm text-offwhite/60 underline hover:text-gold">Volver a mi Bóveda</Link> : null}
    </div>
  );
}

export default function RegalarClient() {
  const [self, setSelf] = useState(false);
  useEffect(() => { setSelf(new URLSearchParams(window.location.search).get('para') === 'mi'); }, []);
  return <ClubShell active="regalar" eyebrow="Panama Treasures" title={self ? 'Tu lingote' : 'Regala un lingote'}>{(me) => <Gift me={me} self={self} setSelf={setSelf} />}</ClubShell>;
}
