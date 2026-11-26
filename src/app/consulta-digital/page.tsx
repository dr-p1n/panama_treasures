import Link from 'next/link';
import ConsultaShell from './ConsultaShell';
import ShareForm from './ShareForm';
import { Breadcrumb, ConsultaTabs, Faqs, PageHero, RelatedLinks, Steps, StoreBlock } from './ConsultaParts';
import { consultaGraph } from './jsonld';
import { consultaMetadata } from './metadata';
import { CONSULTA_PATHS, HUB } from '@/data/consulta-digital';

export const metadata = consultaMetadata({ title: HUB.title, description: HUB.description, path: CONSULTA_PATHS.hub });

const MESSAGE = 'Hola, quisiera una consulta digital de una pieza.';

export default function ConsultaDigitalPage() {
  const schema = consultaGraph({
    path: CONSULTA_PATHS.hub,
    name: HUB.title,
    description: HUB.description,
    trail: [{ name: 'Consulta digital', path: CONSULTA_PATHS.hub }],
  });
  return (
    <ConsultaShell message={MESSAGE}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }} />
      <section className="relative bg-navy pt-32 pb-16 px-6 overflow-hidden">
        <div className="grid-overlay-subtle" />
        <div className="relative max-w-4xl mx-auto">
          <Breadcrumb current="Consulta digital" />
          <ConsultaTabs active="hub" />
          <PageHero eyebrow="Consulta digital · Ciudad de Panamá" h1={HUB.h1} intro={HUB.intro} />
        </div>
      </section>

      <section className="pb-20 px-6 bg-navy">
        <div className="max-w-4xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-px bg-white/10">
          <div className="bg-navy p-8 flex flex-col gap-3">
            <p className="text-2xs text-gold-dark tracking-ultra uppercase">Quilate · Daniel</p>
            <h2 className="font-subhead text-2xl text-offwhite">De qué está hecha tu joya</h2>
            <p className="text-offwhite/60 text-sm leading-relaxed flex-1">Oro, plata, platino y gemas. Lee el sello, la certeza y qué respalda la lectura.</p>
            <Link href={CONSULTA_PATHS.quilate} className="btn-primary px-6 py-3 self-start">Abrir Quilate</Link>
          </div>
          <div className="bg-navy p-8 flex flex-col gap-3">
            <p className="text-2xs text-gold-dark tracking-ultra uppercase">Buril · Dario</p>
            <h2 className="font-subhead text-2xl text-offwhite">Qué define el valor de una pieza</h2>
            <p className="text-offwhite/60 text-sm leading-relaxed flex-1">Joyería, relojes y gemas, de valor de metal a pieza de colección.</p>
            <Link href={CONSULTA_PATHS.buril} className="px-6 py-3 self-start text-xs tracking-widest uppercase border border-gold/40 text-gold hover:border-gold transition-colors">Abrir Buril</Link>
          </div>
        </div>
      </section>

      <Steps title="Cómo funciona la consulta" steps={HUB.steps} />
      <ShareForm />
      <Faqs title="Preguntas frecuentes sobre la consulta digital" items={HUB.faq} />
      <RelatedLinks
        links={[
          { href: '/compro-oro-panama', title: 'Compro oro en Panamá', text: 'Cómo es el proceso en el local.', lang: 'es' },
          { href: '/services', title: 'Servicios', text: 'Autenticación de relojes, consignación y búsqueda de una pieza.' },
          { href: '/collection', title: 'Colección de relojes', text: 'Las piezas disponibles hoy en Panama Treasures.' },
        ]}
      />
      <StoreBlock message={MESSAGE} />
    </ConsultaShell>
  );
}
