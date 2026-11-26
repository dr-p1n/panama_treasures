'use client';
import React, { useState } from 'react';
import Link from 'next/link';
import { CERTAINTY, CONSENT_TEXT, MATERIALS, OWNER, type Product } from '@/lib/consulta-logic';

// "Comparte tu pieza": the only thing on /consulta-digital that stores anything, and only when the person ticks the box.
// The page is Spanish (forceLang="es"), so the form is too. The rules live in src/lib/consulta-logic.ts and the server
// re-checks everything; this only guides the person.
type State = 'idle' | 'sending' | 'done' | 'error';

export default function ShareForm() {
  const [product, setProduct] = useState<Product>('quilate');
  const [state, setState] = useState<State>('idle');
  const [problem, setProblem] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});

  async function submit(ev: React.FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    if (state === 'sending') return;
    const data = new FormData(ev.currentTarget);
    setState('sending');
    setProblem('');
    setFields({});
    try {
      const res = await fetch('/api/consulta', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          product,
          material: data.get('material'),
          certainty: product === 'quilate' ? data.get('certainty') : '',
          name: data.get('name'),
          contact: data.get('contact'),
          website: data.get('website') ?? '',
          consent: data.get('consent') === 'on',
          lang: 'es',
        }),
      });
      const out = await res.json().catch(() => ({}));
      if (res.ok && out.ok) { setState('done'); return; }
      setState('error');
      if (res.status === 400 && out.fields) { setFields(out.fields); setProblem('Revisa los campos marcados.'); }
      else if (res.status === 429) setProblem('Hay muchas solicitudes en este momento. Intenta de nuevo en un minuto.');
      else setProblem('No pudimos guardar tu consulta. Intenta de nuevo o escríbenos por WhatsApp.');
    } catch {
      setState('error');
      setProblem('Sin conexión. Revisa tu internet e intenta de nuevo.');
    }
  }

  const err = (k: string) => (fields[k] ? <p className="mt-1 text-xs text-gold" role="alert">{k === 'consent' ? 'Debes aceptar para compartir tu pieza.' : 'Revisa este dato.'}</p> : null);
  const owner = OWNER[product];

  return (
    <section id="comparte" className="px-6 py-20 bg-navy-mid scroll-mt-24" aria-labelledby="comparte-title">
      <div className="max-w-xl mx-auto">
        <p className="text-2xs text-gold-dark tracking-ultra uppercase mb-3">Comparte tu pieza</p>
        <h2 id="comparte-title" className="font-display text-3xl text-offwhite font-light mb-3">Cuéntale a Daniel o a Dario qué tienes</h2>
        <p className="text-offwhite/60 text-sm leading-relaxed mb-8">
          Es opcional. La lectura de Quilate y Buril no se guarda; solo si llenas este formulario guardamos tu nombre, tu contacto y lo que indiques, para responderte.
        </p>
        {state === 'done' ? (
          <div role="status" className="border border-gold/40 p-6">
            <p className="text-offwhite">Gracias. {owner} revisará tu pieza y te responderá.</p>
            <p className="mt-2 text-sm text-offwhite/60">Es una primera lectura sin ver la pieza; solo la revisión en persona la confirma.</p>
          </div>
        ) : (
          <form onSubmit={submit} noValidate className="space-y-5">
            <fieldset>
              <legend className="text-xs uppercase tracking-widest text-offwhite/60 mb-2">¿Con quién quieres hablar?</legend>
              <div className="grid grid-cols-2 gap-px bg-white/10">
                {(['quilate', 'buril'] as const).map((p) => (
                  <label key={p} className={`bg-navy px-4 py-3 text-sm cursor-pointer border ${product === p ? 'border-gold text-gold' : 'border-transparent text-offwhite/70'}`}>
                    <input type="radio" name="product" value={p} checked={product === p} onChange={() => setProduct(p)} className="sr-only" />
                    {p === 'quilate' ? 'Quilate · Daniel (material)' : 'Buril · Dario (joyas y relojes)'}
                  </label>
                ))}
              </div>
              {err('product')}
            </fieldset>

            <label className="block">
              <span className="text-xs uppercase tracking-widest text-offwhite/60">{product === 'quilate' ? 'Material' : 'Tipo de pieza'}</span>
              <select key={product} name="material" required defaultValue="" className="form-input">
                <option value="" disabled>Elige una opción</option>
                {MATERIALS[product].map((m) => <option key={m.key} value={m.key}>{m.name}</option>)}
              </select>
              {err('material')}
            </label>

            {product === 'quilate' ? (
              <label className="block">
                <span className="text-xs uppercase tracking-widest text-offwhite/60">Nivel de certeza de tu lectura</span>
                <select name="certainty" required defaultValue="" className="form-input">
                  <option value="" disabled>Elige una opción</option>
                  {CERTAINTY.map((c) => <option key={c.key} value={c.key}>{c.name}</option>)}
                </select>
                {err('certainty')}
              </label>
            ) : null}

            <label className="block">
              <span className="text-xs uppercase tracking-widest text-offwhite/60">Nombre</span>
              <input name="name" type="text" required autoComplete="name" maxLength={100} className="form-input" />
              {err('name')}
            </label>
            <label className="block">
              <span className="text-xs uppercase tracking-widest text-offwhite/60">WhatsApp o correo</span>
              <input name="contact" type="text" required autoComplete="email" inputMode="email" placeholder="+507 6000 0000 o tu@correo.com" maxLength={254} className="form-input" />
              {err('contact')}
            </label>

            {/* Honeypot: invisible to people, tempting to bots. A filled value is dropped without a word. */}
            <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
              <label>Website<input name="website" type="text" tabIndex={-1} autoComplete="off" /></label>
            </div>

            <div>
              <label className="flex items-start gap-3 text-sm text-offwhite/80 leading-relaxed cursor-pointer">
                <input name="consent" type="checkbox" required className="mt-1 h-5 w-5 flex-none accent-gold" />
                <span>{CONSENT_TEXT.es}</span>
              </label>
              <p className="mt-2 ml-8 text-xs text-offwhite/50">
                <Link href="/privacy-policy" className="underline hover:text-gold">Política de privacidad</Link>
                {' · '}
                <Link href="/arco-rights" className="underline hover:text-gold">Derechos ARCO</Link>
              </p>
              {err('consent')}
            </div>

            {problem ? <p className="text-sm text-gold" role="alert">{problem}</p> : null}
            <button type="submit" disabled={state === 'sending'} className="btn-primary px-8 py-3 text-sm tracking-wide disabled:opacity-60">
              {state === 'sending' ? 'Enviando…' : 'Compartir mi pieza'}
            </button>
          </form>
        )}
      </div>
    </section>
  );
}
