'use client';
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { LanguageProvider } from '@/context/LanguageContext';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import CookieBanner from '@/components/CookieBanner';
import ClubNav from './ClubNav';
import { safeReturn } from '@/lib/return-path';
import { useTopOnChange } from './use-top-on-change';

// One single entry: e-mail → 6-digit code → (only the first time) name, WhatsApp and consent. All the rules (limits, consent, who may log in) are
// enforced by the API (src/lib/account-logic.ts); this page only guides the person. After signing in they go back where they were (?volver=, only our
// own screens) or to the Bóveda; this page stays on screen only for "Mis datos" (?ver=datos). Customer text is Spanish, per the 3.0 brief.
// DRAFT TEXTS: every sentence here is awaiting Julio's approval.

const CONSENT =
  'Acepto que Panama Treasures guarde mi nombre, mi correo y mi WhatsApp para administrar mi cuenta, mis puntos y mis lingotes de regalo, conforme a la Ley 81 de 2019. Puedo ejercer mis derechos de acceso, rectificación, cancelación y oposición (ARCO) en cualquier momento.';

type Phase = 'checking' | 'form' | 'pin' | 'new' | 'in';
interface Customer { name: string; email: string; whatsapp: string }

const ERRORS: Record<string, string> = {
  invalid: 'Revisa el correo y vuelve a intentar.',
  too_many: 'Pediste varios códigos seguidos. Espera unos minutos e intenta de nuevo.',
  mail: 'No pudimos enviar el correo en este momento. Intenta de nuevo en un minuto.',
  unavailable: 'No pudimos conectar en este momento. Intenta de nuevo en un minuto.',
  invalid_pin: 'Ese código no es válido o ya venció. Revísalo o pide uno nuevo.',
  registration_incomplete: 'Revisa tu nombre y tu WhatsApp (con código de país).',
  same_email: 'Ese ya es tu correo actual.',
  taken: 'Ese correo no se pudo usar. Prueba con otro.',
  no_session: 'Tu sesión venció. Vuelve a entrar.',
};

/** Where a signed-in person belongs: back where they came from, or the Bóveda. */
const goOn = () => window.location.replace(safeReturn(new URLSearchParams(window.location.search).get('volver')) || '/cuenta/billetera');

async function post(url: string, body: unknown): Promise<{ status: number; out: Record<string, unknown> }> {
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { status: res.status, out: await res.json().catch(() => ({})) };
}

function CuentaContent() {
  const [phase, setPhase] = useState<Phase>('checking');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [consent, setConsent] = useState(false);
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [customer, setCustomer] = useState<Customer | null>(null);
  // "Mis datos": edit name and WhatsApp; change the e-mail with a PIN sent to the new address
  const [pName, setPName] = useState('');
  const [pWa, setPWa] = useState('');
  const [note, setNote] = useState('');
  const [editing, setEditing] = useState(false); // "Mis datos" shows the data; the form opens only when asked
  const [mailStep, setMailStep] = useState<'idle' | 'new' | 'pin'>('idle');
  const [newMail, setNewMail] = useState('');
  const [mailPin, setMailPin] = useState('');

  useEffect(() => {
    fetch('/api/cuenta/yo')
      .then(async (r) => {
        const out = await r.json().catch(() => ({}));
        if (!r.ok || !out.ok) return setPhase('form');
        if (new URLSearchParams(window.location.search).get('ver') !== 'datos') return goOn();
        setCustomer(out.customer); setPhase('in');
      })
      .catch(() => setPhase('form'));
  }, []);

  useEffect(() => {
    if (customer) { setPName(customer.name); setPWa(customer.whatsapp ? `+${customer.whatsapp}` : ''); }
  }, [customer]);

  useTopOnChange(phase);

  const fail = (out: Record<string, unknown>) => setError(ERRORS[String(out.error)] ?? ERRORS.unavailable);

  async function sendPin(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const { status, out } = await post('/api/cuenta/pin', { email });
      if (status === 200) { setPin(''); setPhase('pin'); } else fail(out);
    } catch { fail({}); }
    setBusy(false);
  }

  // The same call for both steps: without `register` it signs in, or says the address is new; the code stays good until the data is complete.
  async function enter(e: React.FormEvent, register?: { name: string; whatsapp: string; consent: boolean }) {
    e.preventDefault();
    setError('');
    if (register && (!name.trim() || whatsapp.replace(/\D/g, '').length < 8 || !consent)) {
      setError('Completa tu nombre, tu WhatsApp y acepta el tratamiento de datos para crear la cuenta.');
      return;
    }
    setBusy(true);
    try {
      const { status, out } = await post('/api/cuenta/entrar', { email, pin, register });
      if (status === 200 && out.ok) return goOn(); // stays busy while the next page loads
      if (out.error === 'registration_incomplete' && !register) setPhase('new');
      else {
        if (out.error === 'invalid_pin') setPhase('pin');
        fail(out);
      }
    } catch { fail({}); }
    setBusy(false);
  }

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setError(''); setNote(''); setBusy(true);
    try {
      const { status, out } = await post('/api/cuenta/perfil', { name: pName, whatsapp: pWa });
      if (status === 200 && out.ok) { setCustomer(out.customer as Customer); setEditing(false); setNote('Datos guardados.'); }
      else if (status === 400) setError('Revisa tu nombre y tu WhatsApp (con código de país).');
      else fail(out);
    } catch { fail({}); }
    setBusy(false);
  }

  async function sendMailPin(e: React.FormEvent) {
    e.preventDefault();
    setError(''); setNote(''); setBusy(true);
    try {
      const { status, out } = await post('/api/cuenta/correo', { correo: newMail });
      if (status === 200) { setMailPin(''); setMailStep('pin'); } else fail(out);
    } catch { fail({}); }
    setBusy(false);
  }

  async function confirmMail(e: React.FormEvent) {
    e.preventDefault();
    setError(''); setBusy(true);
    try {
      const { status, out } = await post('/api/cuenta/correo', { correo: newMail, pin: mailPin });
      if (status === 200 && out.ok) {
        setCustomer(out.customer as Customer); setMailStep('idle'); setNewMail(''); setMailPin('');
        setNote('Correo actualizado. Por seguridad cerramos tus sesiones en otros dispositivos.');
      } else fail(out);
    } catch { fail({}); }
    setBusy(false);
  }

  async function logout() {
    await post('/api/cuenta/salir', {}).catch(() => undefined);
    setCustomer(null); setEmail(''); setPin(''); setName(''); setWhatsapp(''); setConsent(false); setNote(''); setError(''); setMailStep('idle'); setEditing(false); setBusy(false); setPhase('form');
  }

  return (
    <div className="page-enter min-h-screen bg-navy">
      <Header />
      <section className="pt-32 pb-20 px-6">
        <div className="max-w-md mx-auto">
          <p className="text-2xs text-gold-dark tracking-ultra uppercase mb-5">{phase === 'in' ? 'Panama Treasures' : 'Tu Bóveda'}</p>
          <h1 className="font-display text-4xl text-offwhite font-light leading-tight mb-6">{phase === 'in' ? 'Mis datos' : 'Abona y compra tus tesoros'}</h1>

          {phase === 'checking' ? <p className="text-offwhite/60" role="status">Cargando…</p> : null}

          {phase === 'form' ? (
            <form onSubmit={sendPin} noValidate className="space-y-5">
              <p className="leading-relaxed text-offwhite/70">Tu Bóveda es tu wallet digital en Panama Treasures: certificados de regalo, abonos a piezas y metas a largo plazo.</p>
              <label className="block">
                <span className="text-xs uppercase tracking-widest text-offwhite/60">Correo</span>
                <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} maxLength={254} className="form-input" />
              </label>
              {error ? <p role="alert" className="text-sm text-gold">{error}</p> : null}
              <button type="submit" disabled={busy} className="btn-primary w-full">{busy ? 'Enviando…' : 'Enviarme un código'}</button>
              <p className="text-xs text-offwhite/50">Sin contraseña. Si es tu primera vez, tu cuenta se crea al entrar.</p>
              <p className="text-xs text-offwhite/50">Al continuar, aceptas nuestra <Link href="/privacy-policy" className="underline hover:text-gold">política de privacidad</Link>.</p>
            </form>
          ) : null}

          {phase === 'pin' ? (
            <form onSubmit={(e) => enter(e)} noValidate className="space-y-5">
              <p className="text-offwhite/70 leading-relaxed">Te enviamos un código de 6 dígitos a <span className="text-offwhite">{email}</span>. Vence en 10 minutos.</p>
              <label className="block">
                <span className="text-xs uppercase tracking-widest text-offwhite/60">Código</span>
                <input value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))} type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]*" maxLength={6} placeholder="000000" className="form-input tracking-ultra text-center text-2xl" autoFocus />
              </label>
              {error ? <p role="alert" className="text-sm text-gold">{error}</p> : null}
              <button type="submit" disabled={busy || pin.length !== 6} className="btn-primary w-full">{busy ? 'Verificando…' : 'Continuar'}</button>
              <button type="button" onClick={() => { setPhase('form'); setError(''); }} className="block w-full min-h-[44px] text-sm text-offwhite/60 underline hover:text-gold">Usar otro correo o pedir un código nuevo</button>
            </form>
          ) : null}

          {phase === 'new' ? (
            <form onSubmit={(e) => enter(e, { name, whatsapp, consent })} noValidate className="space-y-5">
              <p className="leading-relaxed text-offwhite/70">Es tu primera vez. Completa estos datos para crear tu cuenta.</p>
              <label className="block">
                <span className="text-xs uppercase tracking-widest text-offwhite/60">Nombre</span>
                <input value={name} onChange={(e) => setName(e.target.value)} type="text" autoComplete="name" maxLength={80} className="form-input" />
              </label>
              <label className="block">
                <span className="text-xs uppercase tracking-widest text-offwhite/60">WhatsApp</span>
                <input value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} type="tel" inputMode="tel" autoComplete="tel" maxLength={24} placeholder="+507 6000-0000" className="form-input" />
              </label>
              <div>
                <label className="flex items-start gap-3 text-sm text-offwhite/80 leading-relaxed cursor-pointer">
                  <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1 h-5 w-5 flex-none accent-gold" />
                  <span>{CONSENT}</span>
                </label>
                <p className="mt-2 ml-8 text-xs text-offwhite/50">
                  <Link href="/privacy-policy" className="underline hover:text-gold">Política de privacidad</Link>
                  {' · '}
                  <Link href="/arco-rights" className="underline hover:text-gold">Derechos ARCO</Link>
                </p>
              </div>
              {error ? <p role="alert" className="text-sm text-gold">{error}</p> : null}
              <button type="submit" disabled={busy} className="btn-primary w-full">{busy ? 'Un momento…' : 'Crear mi cuenta'}</button>
            </form>
          ) : null}

          {phase === 'in' ? (
            <div>
              <ClubNav active="datos" />
              {editing ? (
                <form onSubmit={saveProfile} noValidate className="space-y-5 mb-10">
                  <label className="block">
                    <span className="text-xs uppercase tracking-widest text-offwhite/60">Nombre</span>
                    <input value={pName} onChange={(e) => setPName(e.target.value)} type="text" autoComplete="name" maxLength={80} className="form-input" />
                  </label>
                  <label className="block">
                    <span className="text-xs uppercase tracking-widest text-offwhite/60">WhatsApp</span>
                    <input value={pWa} onChange={(e) => setPWa(e.target.value)} type="tel" inputMode="tel" autoComplete="tel" maxLength={24} className="form-input" />
                  </label>
                  <button type="submit" disabled={busy} className="btn-primary w-full">{busy ? 'Guardando…' : 'Guardar cambios'}</button>
                  <button type="button" onClick={() => { setEditing(false); setError(''); setPName(customer?.name ?? ''); setPWa(customer?.whatsapp ? `+${customer.whatsapp}` : ''); }} className="block w-full min-h-[44px] text-sm text-offwhite/60 underline hover:text-gold">Cancelar</button>
                </form>
              ) : (
                <div className="mb-10">
                  <p className="text-offwhite">{customer?.name}</p>
                  <p className="mb-4 text-offwhite/70">{customer?.whatsapp ? `+${customer.whatsapp}` : ''}</p>
                  <button type="button" onClick={() => { setEditing(true); setError(''); setNote(''); }} className="btn-outline block px-6 py-3 text-sm tracking-wide">Editar mis datos</button>
                </div>
              )}

              <h2 className="text-xs uppercase tracking-widest text-gold mb-4">Mi correo</h2>
              {mailStep === 'idle' ? (
                <div className="mb-10">
                  <p className="mb-4 break-all text-offwhite">{customer?.email}</p>
                  <button type="button" onClick={() => { setMailStep('new'); setError(''); setNote(''); }} className="btn-outline block px-6 py-3 text-sm tracking-wide">Cambiar correo</button>
                </div>
              ) : null}
              {mailStep === 'new' ? (
                <form onSubmit={sendMailPin} noValidate className="space-y-5 mb-10">
                  <label className="block">
                    <span className="text-xs uppercase tracking-widest text-offwhite/60">Nuevo correo</span>
                    <input value={newMail} onChange={(e) => setNewMail(e.target.value)} type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} maxLength={254} className="form-input" />
                  </label>
                  <button type="submit" disabled={busy} className="btn-primary w-full">{busy ? 'Enviando…' : 'Enviar código al nuevo correo'}</button>
                  <button type="button" onClick={() => { setMailStep('idle'); setError(''); }} className="block w-full min-h-[44px] text-sm text-offwhite/60 underline hover:text-gold">Cancelar</button>
                </form>
              ) : null}
              {mailStep === 'pin' ? (
                <form onSubmit={confirmMail} noValidate className="space-y-5 mb-10">
                  <p className="text-offwhite/70 leading-relaxed">Si el correo está disponible, te enviamos un código de 6 dígitos a <span className="text-offwhite">{newMail}</span>. Hasta que lo confirmes, sigue valiendo tu correo actual.</p>
                  <label className="block">
                    <span className="text-xs uppercase tracking-widest text-offwhite/60">Código</span>
                    <input value={mailPin} onChange={(e) => setMailPin(e.target.value.replace(/\D/g, '').slice(0, 6))} type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]*" maxLength={6} placeholder="000000" className="form-input tracking-ultra text-center text-2xl" autoFocus />
                  </label>
                  <button type="submit" disabled={busy || mailPin.length !== 6} className="btn-primary w-full">{busy ? 'Verificando…' : 'Confirmar nuevo correo'}</button>
                  <button type="button" onClick={() => { setMailStep('new'); setError(''); }} className="block w-full min-h-[44px] text-sm text-offwhite/60 underline hover:text-gold">Usar otro correo</button>
                </form>
              ) : null}

              {note ? <p role="status" className="text-sm text-offwhite mb-6">{note}</p> : null}
              {error ? <p role="alert" className="text-sm text-gold mb-6">{error}</p> : null}
              <div className="border-t border-gold/20 pt-6"><button type="button" onClick={logout} className="text-sm text-offwhite/60 underline hover:text-gold min-h-[44px]">Cerrar sesión</button></div>
            </div>
          ) : null}
        </div>
      </section>
      <Footer />
      <CookieBanner />
    </div>
  );
}

export default function CuentaClient() {
  return (
    <LanguageProvider>
      <CuentaContent />
    </LanguageProvider>
  );
}
