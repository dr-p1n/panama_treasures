'use client';
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { LanguageProvider } from '@/context/LanguageContext';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import CookieBanner from '@/components/CookieBanner';
import ClubNav from './ClubNav';

// Sign in / create an account with e-mail + a 6-digit PIN. All the rules (limits, consent, who may log in) are enforced by the API
// (src/lib/account-logic.ts); this page only guides the person. Customer text is Spanish, per the 3.0 brief.
// DRAFT TEXTS: every sentence here is awaiting Julio's approval.

const CONSENT =
  'Acepto que Panama Treasures guarde mi nombre, mi correo y mi WhatsApp para administrar mi cuenta, mis puntos y mis lingotes de regalo, conforme a la Ley 81 de 2019. Puedo ejercer mis derechos de acceso, rectificación, cancelación y oposición (ARCO) en cualquier momento.';

type Phase = 'checking' | 'form' | 'pin' | 'in';
type Mode = 'login' | 'register';
interface Customer { name: string; email: string; whatsapp: string }

const ERRORS: Record<string, string> = {
  invalid: 'Revise el correo y vuelva a intentar.',
  too_many: 'Pidió varios códigos seguidos. Espere unos minutos e intente de nuevo.',
  mail: 'No pudimos enviar el correo en este momento. Intente de nuevo en un minuto.',
  unavailable: 'No pudimos conectar en este momento. Intente de nuevo en un minuto.',
  invalid_pin: 'Ese código no es válido o ya venció. Revíselo o pida uno nuevo.',
  registration_incomplete: 'Faltan datos para crear su cuenta. Vuelva a empezar.',
  same_email: 'Ese ya es su correo actual.',
  taken: 'Ese correo no se pudo usar. Pruebe con otro.',
  no_session: 'Su sesión venció. Vuelva a entrar.',
};

async function post(url: string, body: unknown): Promise<{ status: number; out: Record<string, unknown> }> {
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { status: res.status, out: await res.json().catch(() => ({})) };
}

function CuentaContent() {
  const [phase, setPhase] = useState<Phase>('checking');
  const [mode, setMode] = useState<Mode>('login');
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
  const [mailStep, setMailStep] = useState<'idle' | 'new' | 'pin'>('idle');
  const [newMail, setNewMail] = useState('');
  const [mailPin, setMailPin] = useState('');

  useEffect(() => {
    fetch('/api/cuenta/yo')
      .then(async (r) => {
        const out = await r.json().catch(() => ({}));
        if (r.ok && out.ok) { setCustomer(out.customer); setPhase('in'); } else setPhase('form');
      })
      .catch(() => setPhase('form'));
  }, []);

  useEffect(() => {
    if (customer) { setPName(customer.name); setPWa(customer.whatsapp ? `+${customer.whatsapp}` : ''); }
  }, [customer]);

  const fail = (out: Record<string, unknown>) => setError(ERRORS[String(out.error)] ?? ERRORS.unavailable);

  async function sendPin(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (mode === 'register' && (!name.trim() || whatsapp.replace(/\D/g, '').length < 8 || !consent)) {
      setError('Complete su nombre, su WhatsApp y acepte el tratamiento de datos para crear la cuenta.');
      return;
    }
    setBusy(true);
    try {
      const { status, out } = await post('/api/cuenta/pin', { email, mode });
      if (status === 200) { setPin(''); setPhase('pin'); } else fail(out);
    } catch { fail({}); }
    setBusy(false);
  }

  async function checkPin(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const body = { email, pin, register: mode === 'register' ? { name, whatsapp, consent } : undefined };
      const { status, out } = await post('/api/cuenta/entrar', body);
      if (status === 200 && out.ok) { setCustomer(out.customer as Customer); setPhase('in'); } else fail(out);
    } catch { fail({}); }
    setBusy(false);
  }

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setError(''); setNote(''); setBusy(true);
    try {
      const { status, out } = await post('/api/cuenta/perfil', { name: pName, whatsapp: pWa });
      if (status === 200 && out.ok) { setCustomer(out.customer as Customer); setNote('Datos guardados.'); }
      else if (status === 400) setError('Revise su nombre y su WhatsApp (con código de país).');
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
        setNote('Correo actualizado. Por seguridad cerramos sus sesiones en otros dispositivos.');
      } else fail(out);
    } catch { fail({}); }
    setBusy(false);
  }

  async function logout() {
    await post('/api/cuenta/salir', {}).catch(() => undefined);
    setCustomer(null); setEmail(''); setPin(''); setNote(''); setError(''); setMailStep('idle'); setPhase('form'); setMode('login');
  }

  return (
    <div className="page-enter min-h-screen bg-navy">
      <Header />
      <section className="pt-32 pb-20 px-6">
        <div className="max-w-md mx-auto">
          <p className="text-2xs text-gold-dark tracking-ultra uppercase mb-5">Panama Treasures</p>
          <h1 className="font-display text-4xl text-offwhite font-light leading-tight mb-6">{phase === 'in' ? `Hola, ${customer?.name.split(' ')[0] ?? ''}` : 'Mi Bóveda'}</h1>

          {phase === 'checking' ? <p className="text-offwhite/60" role="status">Cargando…</p> : null}

          {phase === 'form' ? (
            <>
              <div role="tablist" className="flex gap-6 border-b border-gold/20 mb-8">
                {(['login', 'register'] as const).map((m) => (
                  <button key={m} role="tab" aria-selected={mode === m} type="button" onClick={() => { setMode(m); setError(''); }}
                    className={`pb-3 min-h-[44px] text-sm tracking-wide-lg uppercase transition-colors ${mode === m ? 'text-gold border-b-2 border-gold' : 'text-offwhite/60 hover:text-offwhite'}`}>
                    {m === 'login' ? 'Entrar' : 'Crear cuenta'}
                  </button>
                ))}
              </div>
              <form onSubmit={sendPin} noValidate className="space-y-5">
                {mode === 'register' ? (
                  <>
                    <label className="block">
                      <span className="text-xs uppercase tracking-widest text-offwhite/60">Nombre</span>
                      <input value={name} onChange={(e) => setName(e.target.value)} type="text" autoComplete="name" maxLength={80} className="form-input" />
                    </label>
                    <label className="block">
                      <span className="text-xs uppercase tracking-widest text-offwhite/60">WhatsApp</span>
                      <input value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} type="tel" inputMode="tel" autoComplete="tel" maxLength={24} placeholder="+507 6000-0000" className="form-input" />
                    </label>
                  </>
                ) : null}
                <label className="block">
                  <span className="text-xs uppercase tracking-widest text-offwhite/60">Correo</span>
                  <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} maxLength={254} className="form-input" />
                </label>
                {mode === 'register' ? (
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
                ) : null}
                {error ? <p role="alert" className="text-sm text-gold">{error}</p> : null}
                <button type="submit" disabled={busy} className="btn-primary w-full">{busy ? 'Enviando…' : 'Enviarme un código'}</button>
                <p className="text-xs text-offwhite/50">Le enviamos un código de 6 dígitos a su correo. No necesita contraseña.</p>
              </form>
            </>
          ) : null}

          {phase === 'pin' ? (
            <form onSubmit={checkPin} noValidate className="space-y-5">
              <p className="text-offwhite/70 leading-relaxed">Si el correo es correcto, le enviamos un código de 6 dígitos a <span className="text-offwhite">{email}</span>. Vence en 10 minutos.</p>
              <label className="block">
                <span className="text-xs uppercase tracking-widest text-offwhite/60">Código</span>
                <input value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))} type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]*" maxLength={6} placeholder="000000" className="form-input tracking-ultra text-center text-2xl" autoFocus />
              </label>
              {error ? <p role="alert" className="text-sm text-gold">{error}</p> : null}
              <button type="submit" disabled={busy || pin.length !== 6} className="btn-primary w-full">{busy ? 'Verificando…' : mode === 'register' ? 'Crear mi cuenta' : 'Entrar'}</button>
              <button type="button" onClick={() => { setPhase('form'); setError(''); }} className="block w-full min-h-[44px] text-sm text-offwhite/60 underline hover:text-gold">Usar otro correo o pedir un código nuevo</button>
            </form>
          ) : null}

          {phase === 'in' ? (
            <div>
              <ClubNav active="datos" />
              <p className="text-offwhite/70 leading-relaxed mb-8">Sesión iniciada con <span className="text-offwhite">{customer?.email}</span>.</p>

              <h2 className="text-xs uppercase tracking-widest text-gold mb-4">Mis datos</h2>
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
              </form>

              <h2 className="text-xs uppercase tracking-widest text-gold mb-4">Mi correo</h2>
              {mailStep === 'idle' ? (
                <button type="button" onClick={() => { setMailStep('new'); setError(''); setNote(''); }} className="btn-outline block px-6 py-3 text-sm tracking-wide mb-10">Cambiar correo</button>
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
                  <p className="text-offwhite/70 leading-relaxed">Si el correo está disponible, le enviamos un código de 6 dígitos a <span className="text-offwhite">{newMail}</span>. Hasta que lo confirme, sigue valiendo su correo actual.</p>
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
