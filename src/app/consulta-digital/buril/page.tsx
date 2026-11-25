import ConsultaShell from '../ConsultaShell';
import ConsultaIsland from '../ConsultaIsland';
import { Breadcrumb, ConsultaTabs, Faqs, PageHero, RelatedLinks, StoreBlock } from '../ConsultaParts';
import { consultaGraph } from '../jsonld';
import { consultaMetadata } from '../metadata';
import { BURIL, CONSULTA_PATHS } from '@/data/consulta-digital';
import rubric from '@/data/consulta-rubric.json';

export const metadata = consultaMetadata({ title: BURIL.title, description: BURIL.description, path: CONSULTA_PATHS.buril });

const MESSAGE = 'Hola Dario, quisiera consultar una pieza con Buril.';

const joyeria = rubric.buril.joyeria;
const reloj = rubric.buril.reloj;
const weightOf = (key: string) => Math.round((joyeria.rubric.factors.find((f) => f.key === key)?.weight ?? 0) * 100);

export default function BurilPage() {
  const schema = consultaGraph({
    path: CONSULTA_PATHS.buril,
    name: BURIL.title,
    description: BURIL.description,
    trail: [
      { name: 'Consulta digital', path: CONSULTA_PATHS.hub },
      { name: 'Buril', path: CONSULTA_PATHS.buril },
    ],
  });
  return (
    <ConsultaShell message={MESSAGE}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }} />
      <section className="relative bg-navy pt-32 pb-12 px-6 overflow-hidden">
        <div className="grid-overlay-subtle" />
        <div className="relative max-w-4xl mx-auto">
          <Breadcrumb current="Buril" />
          <ConsultaTabs active="buril" />
          <PageHero eyebrow={BURIL.eyebrow} h1={BURIL.h1} intro={BURIL.intro} small={BURIL.small} />
        </div>
      </section>

      <section className="pb-20 px-6 bg-navy">
        <div className="max-w-5xl mx-auto">
          <ConsultaIsland name="buril" />
        </div>
      </section>

      <section className="py-20 px-6 bg-navy-mid">
        <div className="max-w-4xl mx-auto">
          <h2 className="font-display text-3xl md:text-4xl text-offwhite font-light mb-6">{BURIL.factorsTitle}</h2>
          <p className="text-offwhite/60 text-sm leading-relaxed mb-8">{BURIL.factorsText}</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-px bg-white/10">
            {joyeria.form.factors.map((factor) => (
              <div key={factor.key} className="bg-navy p-6">
                <h3 className="font-subhead text-xl text-offwhite mb-1">
                  {factor.name} <span className="text-gold-dark text-sm">{weightOf(factor.key)} %</span>
                </h3>
                <p className="text-offwhite/60 text-sm leading-relaxed">1 · {factor.anchors[0]}</p>
                <p className="text-offwhite/60 text-sm leading-relaxed">5 · {factor.anchors[factor.anchors.length - 1]}</p>
              </div>
            ))}
          </div>
          <p className="text-offwhite/50 text-sm mt-6">
            La pestaña Reloj lee {reloj.form.factors.length} factores propios: {reloj.form.factors.map((f) => f.name.toLowerCase()).join(', ')}.
          </p>
        </div>
      </section>

      <section className="py-20 px-6 bg-navy">
        <div className="max-w-4xl mx-auto">
          <h2 className="font-display text-3xl md:text-4xl text-offwhite font-light mb-6">{BURIL.tiersTitle}</h2>
          <p className="text-offwhite/60 text-sm leading-relaxed mb-8">{BURIL.tiersText}</p>
          <ol className="grid gap-px bg-white/10">
            {joyeria.form.tiers.map((tier, i) => (
              <li key={tier.name} className="bg-navy p-6 flex gap-5">
                <span className="font-display text-3xl text-gold font-light">{i + 1}</span>
                <div>
                  <h3 className="font-subhead text-xl text-offwhite mb-1">{tier.name}</h3>
                  <p className="text-offwhite/60 text-sm leading-relaxed">{tier.description}</p>
                </div>
              </li>
            ))}
          </ol>
          <h2 className="font-display text-3xl md:text-4xl text-offwhite font-light mt-16 mb-6">{BURIL.notPriceTitle}</h2>
          <p className="text-offwhite/60 text-sm leading-relaxed">{BURIL.notPriceText}</p>
        </div>
      </section>

      <Faqs title="Preguntas frecuentes sobre el valor de una pieza" items={BURIL.faq} />
      <RelatedLinks
        links={[
          { href: '/compro-oro-panama', title: 'Compro oro en Panamá', text: 'Cómo es el proceso en el local.', lang: 'es' },
          { href: CONSULTA_PATHS.quilate, title: 'Quilate · el algoritmo de Daniel', text: 'De qué está hecha tu joya: lee el sello y la gema.' },
          { href: '/services', title: 'Servicios', text: 'Autenticación de relojes, consignación y búsqueda de una pieza.' },
        ]}
      />
      <StoreBlock message={MESSAGE} />
    </ConsultaShell>
  );
}
