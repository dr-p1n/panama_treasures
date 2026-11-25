import Link from 'next/link';
import { trackedWhatsAppHref } from '@/lib/tracking';
import { CONSULTA_PATHS, PRICE_LINE, STORE, type Faq } from '@/data/consulta-digital';

// Static, server-rendered building blocks shared by the three pages. No hooks, no client code.

const TAB_CLASS = 'px-5 py-2 text-xs tracking-widest uppercase border transition-colors';

export function ConsultaTabs({ active }: { active: 'hub' | 'quilate' | 'buril' }) {
  const items = [
    { key: 'hub', label: 'Consulta digital', href: CONSULTA_PATHS.hub },
    { key: 'quilate', label: 'Quilate · Daniel', href: CONSULTA_PATHS.quilate },
    { key: 'buril', label: 'Buril · Dario', href: CONSULTA_PATHS.buril },
  ] as const;
  return (
    <nav aria-label="Consulta digital" className="flex flex-wrap gap-3 mb-10">
      {items.map((item) => (
        <Link
          key={item.key}
          href={item.href}
          aria-current={item.key === active ? 'page' : undefined}
          className={`${TAB_CLASS} ${item.key === active ? 'border-gold text-gold' : 'border-white/15 text-offwhite/70 hover:border-gold/60 hover:text-offwhite'}`}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}

export function Breadcrumb({ current }: { current: string }) {
  return (
    <p className="text-xs text-offwhite/50 mb-6">
      <Link href="/" className="hover:text-offwhite">Inicio</Link>
      {current === 'Consulta digital' ? null : (
        <>
          {' › '}
          <Link href={CONSULTA_PATHS.hub} className="hover:text-offwhite">Consulta digital</Link>
        </>
      )}
      {' › '}
      <span>{current}</span>
    </p>
  );
}

export function Faqs({ title, items }: { title: string; items: Faq[] }) {
  return (
    <section className="py-20 px-6 bg-navy-mid">
      <div className="max-w-3xl mx-auto">
        <h2 className="font-display text-3xl md:text-4xl text-offwhite font-light mb-10">{title}</h2>
        <div className="divide-y divide-white/10 border-y border-white/10">
          {items.map((item) => (
            <div key={item.q} className="py-6">
              <h3 className="font-subhead text-xl text-offwhite mb-2">{item.q}</h3>
              <p className="text-offwhite/60 text-sm leading-relaxed">{item.a}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function StoreBlock({ message }: { message: string }) {
  return (
    <section className="py-20 px-6 bg-navy">
      <div className="max-w-3xl mx-auto text-center">
        <h2 className="font-display text-4xl md:text-5xl text-offwhite font-light mb-4">Pásate por el local</h2>
        <p className="text-offwhite/60 text-sm leading-relaxed mb-2">{STORE.address}.</p>
        <p className="text-offwhite/60 text-sm leading-relaxed mb-8">{STORE.hours}. {PRICE_LINE}</p>
        <a
          href={trackedWhatsAppHref({ channel: 'consulta-digital', message })}
          target="_blank"
          rel="noopener noreferrer"
          className="btn-primary px-8 py-3 inline-block"
        >
          Escríbenos por WhatsApp
        </a>
      </div>
    </section>
  );
}

export interface RelatedLink {
  href: string;
  title: string;
  text: string;
  lang?: string;
}

export function RelatedLinks({ title = 'Sigue leyendo', links }: { title?: string; links: RelatedLink[] }) {
  return (
    <section className="py-16 px-6 bg-navy-mid">
      <div className="max-w-5xl mx-auto">
        <h2 className="font-display text-3xl text-offwhite font-light mb-8">{title}</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-px bg-white/10">
          {links.map((link) => (
            <Link key={link.href} href={link.href} lang={link.lang} className="bg-navy p-6 block hover:bg-navy-light transition-colors">
              <span className="font-subhead text-xl text-gold block mb-2">{link.title}</span>
              <span className="text-offwhite/60 text-sm leading-relaxed">{link.text}</span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

export function Steps({ title, steps }: { title: string; steps: { title: string; text: string }[] }) {
  return (
    <section className="py-20 px-6 bg-navy-mid">
      <div className="max-w-5xl mx-auto">
        <h2 className="font-display text-3xl md:text-4xl text-offwhite font-light mb-10">{title}</h2>
        <ol className={`grid grid-cols-1 gap-8 ${steps.length === 4 ? 'md:grid-cols-2 lg:grid-cols-4' : 'md:grid-cols-3'}`}>
          {steps.map((step, i) => (
            <li key={step.title} className="border-l-2 border-gold/60 pl-5">
              <span className="font-display text-3xl text-gold font-light block mb-1">{i + 1}</span>
              <h3 className="font-subhead text-xl text-offwhite mb-2">{step.title}</h3>
              <p className="text-offwhite/60 text-sm leading-relaxed">{step.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

export function PageHero({ eyebrow, h1, intro, small }: { eyebrow: string; h1: string; intro: string; small?: string }) {
  return (
    <>
      <p className="text-2xs text-gold-dark tracking-ultra uppercase mb-6">{eyebrow}</p>
      <h1 className="font-display text-4xl md:text-6xl text-offwhite font-light leading-tight mb-6">{h1}</h1>
      <p className="text-offwhite/80 text-lg md:text-xl max-w-2xl leading-relaxed mb-4">{intro}</p>
      {small ? <p className="text-offwhite/50 text-sm max-w-2xl">{small}</p> : null}
    </>
  );
}
