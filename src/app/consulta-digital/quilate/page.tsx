import ConsultaShell from '../ConsultaShell';
import ConsultaIsland from '../ConsultaIsland';
import { Breadcrumb, ConsultaTabs, Faqs, PageHero, RelatedLinks, Steps, StoreBlock } from '../ConsultaParts';
import { consultaGraph } from '../jsonld';
import { consultaMetadata } from '../metadata';
import { CONSULTA_PATHS, QUILATE } from '@/data/consulta-digital';
import { HALLMARKS } from '@/lib/arqueo/quilate';
import rubric from '@/data/consulta-rubric.json';

export const metadata = consultaMetadata({ title: QUILATE.title, description: QUILATE.description, path: CONSULTA_PATHS.quilate });

const MESSAGE = 'Hola Daniel, quisiera consultar una pieza con Quilate.';
const METAL_NAME = Object.fromEntries(rubric.quilate.materials.map((m) => [m.key, m.name])) as Record<string, string>;

export default function QuilatePage() {
  const schema = consultaGraph({
    path: CONSULTA_PATHS.quilate,
    name: QUILATE.title,
    description: QUILATE.description,
    trail: [
      { name: 'Consulta digital', path: CONSULTA_PATHS.hub },
      { name: 'Quilate', path: CONSULTA_PATHS.quilate },
    ],
  });
  const hallmarks = Object.entries(HALLMARKS);
  return (
    <ConsultaShell message={MESSAGE}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }} />
      <section className="relative bg-navy pt-32 pb-12 px-6 overflow-hidden">
        <div className="grid-overlay-subtle" />
        <div className="relative max-w-4xl mx-auto">
          <Breadcrumb current="Quilate" />
          <ConsultaTabs active="quilate" />
          <PageHero eyebrow={QUILATE.eyebrow} h1={QUILATE.h1} intro={QUILATE.intro} small={QUILATE.small} />
        </div>
      </section>

      <section className="pb-20 px-6 bg-navy">
        <div className="max-w-5xl mx-auto">
          <ConsultaIsland name="quilate" />
        </div>
      </section>

      <Steps title={QUILATE.stepsTitle} steps={QUILATE.steps} />

      <section className="py-20 px-6 bg-navy">
        <div className="max-w-3xl mx-auto">
          <h2 className="font-display text-3xl md:text-4xl text-offwhite font-light mb-6">{QUILATE.hallmarkTitle}</h2>
          <p className="text-offwhite/60 text-sm leading-relaxed mb-8">{QUILATE.hallmarkIntro}</p>
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Sellos de joyería, metal y quilates</caption>
            <thead>
              <tr className="text-2xs text-gold-dark tracking-ultra uppercase">
                <th scope="col" className="py-3 pr-4 font-normal">Sello</th>
                <th scope="col" className="py-3 pr-4 font-normal">Metal</th>
                <th scope="col" className="py-3 pr-4 font-normal">Quilates</th>
                <th scope="col" className="py-3 font-normal">Metal puro</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10 border-y border-white/10 text-offwhite/80">
              {hallmarks.map(([stamp, h]) => (
                <tr key={stamp}>
                  <th scope="row" className="py-3 pr-4 font-normal text-offwhite">{stamp}</th>
                  <td className="py-3 pr-4">{METAL_NAME[h.material] ?? h.material}</td>
                  <td className="py-3 pr-4">{h.material === 'oro' ? `${Math.round((h.purity * 24))} k` : '—'}</td>
                  <td className="py-3">{Math.round(h.purity * 1000) / 10} %</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-offwhite/50 text-sm mt-6">{QUILATE.hallmarkNote}</p>
        </div>
      </section>

      <section className="py-20 px-6 bg-navy-mid">
        <div className="max-w-3xl mx-auto grid gap-10">
          <div>
            <h2 className="font-display text-3xl md:text-4xl text-offwhite font-light mb-6">{QUILATE.stonesTitle}</h2>
            {QUILATE.stonesText.map((text) => (
              <p key={text} className="text-offwhite/60 text-sm leading-relaxed mb-4">{text}</p>
            ))}
          </div>
          <div>
            <h2 className="font-display text-3xl md:text-4xl text-offwhite font-light mb-6">{QUILATE.notPriceTitle}</h2>
            <p className="text-offwhite/60 text-sm leading-relaxed">{QUILATE.notPriceText}</p>
          </div>
        </div>
      </section>

      <Faqs title="Preguntas frecuentes sobre el sello y la gema" items={QUILATE.faq} />
      <RelatedLinks
        links={[
          { href: CONSULTA_PATHS.buril, title: 'Buril · el workshop de Dario', text: 'Qué define el valor de una joya o un reloj.' },
          { href: '/compro-oro-panama', title: 'Compro oro en Panamá', text: 'Cómo es el proceso en el local.', lang: 'es' },
          { href: CONSULTA_PATHS.hub, title: 'Consulta digital', text: 'Las dos consultas, Quilate y Buril, en un solo lugar.' },
        ]}
      />
      <StoreBlock message={MESSAGE} />
    </ConsultaShell>
  );
}
