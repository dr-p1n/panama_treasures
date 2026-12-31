'use client';
import React, { useEffect, useRef, useState } from 'react';
import { yappyPhone } from '@/lib/yappy';
import { getJson, postJson } from '@/app/cuenta/ClubShell';

// The Yappy payment block: the phone field and Yappy's own <btn-yappy> web component. A tap asks OUR server to create the order (`url` + `body` + phone),
// hands the answer to the component, and then waits for OUR server to say what happened (/api/cuenta/pago, fed by the signed notice). The component's
// events are never taken as proof of payment. DRAFT TEXTS (usted): Julio approves them.

const WAIT_MS = 7 * 60 * 1000; // a Yappy order lives 5 minutes
const EVERY_MS = 3000;
const MSG = {
  phone: 'Escribe tu número de Yappy: 8 dígitos que empiezan con 6.',
  notRegistered: 'Ese número no está registrado en Yappy.',
  offline: 'Yappy no está disponible en este momento. Intenta más tarde.',
  failed: 'El pago no se completó. Puedes intentarlo de nuevo.',
  late: 'Todavía no recibimos la confirmación. Si ya pagaste, no vuelvas a pagar: revisa tu Bóveda en unos minutos o escríbenos.',
  other: 'No pudimos iniciar el pago. Intenta de nuevo en un minuto.',
  session: 'Tu sesión venció. Vuelve a entrar.',
  waiting: 'Confirme el pago en tu app de Yappy. Esta pantalla se actualiza sola.',
};

type Button = HTMLElement & { eventPayment?: (p: Record<string, unknown>) => void; isButtonLoading?: boolean };
type Started = { id?: number; kind?: string; code?: string; checkout?: { transactionId: string; token: string; documentName: string } };

interface Props {
  scriptUrl: string;
  url: string;
  body: Record<string, unknown>;
  /** null = go ahead; a text = the form is not ready, show it and create no order. */
  check: () => string | null;
  onPaid: (code: string | null) => void;
}

export default function YappyPay(props: Props) {
  const [phone, setPhone] = useState('');
  const [error, setError] = useState('');
  const [waiting, setWaiting] = useState(false);
  const button = useRef<Button>(null);
  const live = useRef({ ...props, phone }); // the listeners are attached once and read the current form from here
  live.current = { ...props, phone };

  useEffect(() => {
    const el = button.current;
    if (!el) return;
    let alive = true;
    let busy = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let poll: (() => Promise<void>) | undefined;

    const stop = (message: string) => {
      clearTimeout(timer); poll = undefined; busy = false; el.isButtonLoading = false;
      if (alive) { setWaiting(false); setError(message); }
    };

    const watch = (kind: string, id: number) => {
      const until = Date.now() + WAIT_MS;
      poll = async () => {
        clearTimeout(timer);
        try {
          const { out } = await getJson<{ status?: string; code?: string | null }>(`/api/cuenta/pago?kind=${kind}&id=${id}`);
          if (!alive || !poll) return;
          if (out.status === 'confirmed') { stop(''); live.current.onPaid(out.code ?? null); return; }
          if (out.status === 'failed' || out.status === 'expired') return stop(MSG.failed);
        } catch { /* the next try decides */ }
        if (!alive || !poll) return;
        if (Date.now() > until) return stop(MSG.late);
        timer = setTimeout(poll, EVERY_MS);
      };
      timer = setTimeout(poll, EVERY_MS);
    };

    const click = async () => {
      if (busy) return;
      const { check, url, body, phone: typed } = live.current;
      const problem = check() ?? (yappyPhone(typed) ? null : MSG.phone);
      if (problem) return setError(problem);
      busy = true; setError(''); el.isButtonLoading = true;
      try {
        const { status, out } = await postJson<Started & { code?: string }>(url, { ...body, method: 'yappy', phone: typed });
        if (status === 200 && out.ok && out.checkout && out.id && out.kind) {
          el.eventPayment?.(out.checkout);
          el.isButtonLoading = false;
          if (alive) setWaiting(true);
          watch(out.kind, out.id);
          return;
        }
        stop(out.code === 'E005' ? MSG.notRegistered : out.error === 'no_session' ? MSG.session : MSG.other);
      } catch { stop(MSG.other); }
    };
    const success = () => { void poll?.(); };
    const failure = () => { void poll?.(); if (alive) setError(MSG.failed); };
    const online = (e: Event) => { if (alive && (e as CustomEvent).detail === false) setError(MSG.offline); };

    el.addEventListener('eventClick', click);
    el.addEventListener('eventSuccess', success);
    el.addEventListener('eventError', failure);
    el.addEventListener('isYappyOnline', online);
    // added after the listeners, so the component's first events are not missed
    if (!document.querySelector(`script[src="${props.scriptUrl}"]`)) {
      const s = document.createElement('script');
      s.type = 'module';
      s.src = props.scriptUrl;
      s.onerror = () => { s.remove(); if (alive) setError(MSG.offline); };
      document.head.appendChild(s);
    }
    return () => {
      alive = false; poll = undefined; clearTimeout(timer);
      el.removeEventListener('eventClick', click);
      el.removeEventListener('eventSuccess', success);
      el.removeEventListener('eventError', failure);
      el.removeEventListener('isYappyOnline', online);
    };
  }, [props.scriptUrl]);

  return (
    <div className="w-full space-y-3">
      <label className="block"><span className="text-xs uppercase tracking-widest text-offwhite/60">Tu número de Yappy</span>
        <input value={phone} onChange={(e) => { setPhone(e.target.value); setError(''); }} type="tel" inputMode="tel" autoComplete="tel" maxLength={16} placeholder="6000-0000" className="form-input" />
      </label>
      {waiting ? <p role="status" className="text-sm text-offwhite/80">{MSG.waiting}</p> : null}
      {error ? <p role="alert" className="text-sm text-gold">{error}</p> : null}
      <div className="flex justify-center">{React.createElement('btn-yappy', { ref: button, theme: 'blue', rounded: 'true' })}</div>
    </div>
  );
}
