// Resources / knowledge-base articles.
//
// Cards on /resources are driven by this list. Entries with a `slug` AND a
// body render as full article pages at /resources/<slug> (see
// src/app/resources/[slug]/). Entries without a slug are teaser cards only.

export type ArticleTab = 'educational' | 'events' | 'market' | 'news';

export interface Article {
  tab: ArticleTab;
  /** Present => a full article page exists at /resources/<slug>. */
  slug?: string;
  titleEs: string;
  titleEn: string;
  excerptEs: string;
  excerptEn: string;
  tag: string;
  date: string; // YYYY-MM-DD
  /** Full body paragraphs. Present only for real (non-placeholder) articles. */
  bodyEs?: string[];
  bodyEn?: string[];
}

export const ARTICLES: Article[] = [
  {
    tab: 'educational',
    titleEs: 'Guía para identificar un Rolex auténtico',
    titleEn: 'Guide to Identifying an Authentic Rolex',
    excerptEs: 'Aprenda los puntos clave de verificación para identificar un Rolex genuino.',
    excerptEn: 'Learn the key verification points to identify a genuine Rolex.',
    tag: 'Guides',
    date: '2026-03-15',
  },
  {
    tab: 'educational',
    slug: 'why-in-house-movements-matter',
    titleEs: 'Por qué importan los movimientos de manufactura',
    titleEn: 'Why In-House Movements Matter',
    excerptEs:
      'Cuando una marca diseña y fabrica su propio movimiento, cambia el carácter, el mantenimiento y el valor a largo plazo del reloj. Te explicamos por qué.',
    excerptEn:
      'When a brand designs and builds its own movement, it changes the watch’s character, serviceability, and long-term value. Here’s why.',
    tag: 'Education',
    date: '2026-06-10',
    bodyEs: [
      'El “movimiento” es el mecanismo que hace funcionar un reloj: el motor que mide el tiempo. Un movimiento de manufactura, o “in-house”, es aquel que la propia marca diseña y produce internamente, en lugar de comprar un calibre genérico a un tercero como ETA, Sellita o Miyota y montarlo en su caja. Es una distinción que rara vez se ve a simple vista, pero que define buena parte del carácter y del valor de una pieza.',
      'Control y artesanía. Cuando una casa relojera fabrica su propio calibre, controla cada decisión: la arquitectura, la reserva de marcha, las terminaciones, las complicaciones. Eso permite innovación real y acabados de alto nivel — puentes biselados a mano, masas oscilantes grabadas, geometrías exclusivas — que un movimiento comprado en serie no ofrece.',
      'Prestigio e identidad. La integración vertical — hacer el movimiento, no solo ensamblarlo — es una señal de seriedad técnica. Marcas como Rolex, Patek Philippe, Audemars Piguet o Jaeger-LeCoultre construyeron su reputación sobre calibres propios, y ese sello pesa en la percepción del coleccionista.',
      'El otro lado: mantenimiento. Un movimiento de manufactura puede requerir servicio especializado y repuestos específicos de la marca, lo que a veces encarece o ralentiza una revisión. Un calibre de tercero, en cambio, suele ser fácil y económico de mantener en cualquier taller competente. Ninguna opción es “mejor” en abstracto: depende de cómo planee usar y conservar el reloj.',
      'Impacto en el valor. En el mercado de segunda mano, un calibre in-house suele apoyar una mejor retención de valor y mayor interés entre coleccionistas — aunque nunca por sí solo. La marca, el modelo, el estado y la integridad de la pieza siguen pesando más. Saber si un reloj monta un movimiento de manufactura es, sobre todo, una herramienta para entender qué está comprando y qué esperar a largo plazo.',
      'En Panama Treasures explicamos el calibre de cada pieza que pasa por nuestras manos, para que su decisión se base en información, no en suposiciones.',
    ],
    bodyEn: [
      'The “movement” is the mechanism that runs a watch — the engine that keeps time. An in-house, or “manufacture,” movement is one the brand designs and produces itself, rather than buying a generic caliber from a third party such as ETA, Sellita, or Miyota and fitting it into its case. It is a distinction you rarely see at a glance, yet it shapes much of a watch’s character and value.',
      'Control and craftsmanship. When a maker builds its own caliber, it controls every decision: the architecture, the power reserve, the finishing, the complications. That allows genuine innovation and high-level finishing — hand-beveled bridges, engraved rotors, exclusive geometries — that an off-the-shelf movement simply doesn’t offer.',
      'Prestige and identity. Vertical integration — making the movement, not just assembling it — signals technical seriousness. Brands like Rolex, Patek Philippe, Audemars Piguet, and Jaeger-LeCoultre built their reputations on proprietary calibers, and that hallmark carries real weight with collectors.',
      'The other side: servicing. A manufacture movement can require specialized service and brand-specific parts, which sometimes makes a service slower or more expensive. A third-party caliber, by contrast, is usually easy and affordable to maintain at any competent workshop. Neither is “better” in the abstract — it depends on how you plan to wear and keep the watch.',
      'Effect on value. On the pre-owned market, an in-house caliber tends to support stronger value retention and collector interest — though never on its own. Brand, model, condition, and the integrity of the piece still matter more. Knowing whether a watch carries a manufacture movement is, above all, a tool for understanding what you are buying and what to expect over the long run.',
      'At Panama Treasures we explain the caliber of every piece that passes through our hands, so your decision rests on information rather than assumptions.',
    ],
  },
  {
    tab: 'events',
    titleEs: 'Encuentro de Coleccionistas — Abril 2026',
    titleEn: 'Collectors Meetup — April 2026',
    excerptEs:
      'Únase a nosotros en nuestra tienda para una noche exclusiva de networking entre coleccionistas.',
    excerptEn: 'Join us at our store for an exclusive evening of networking among collectors.',
    tag: 'Event',
    date: '2026-04-12',
  },
  {
    tab: 'market',
    slug: 'watch-value-appreciation',
    titleEs: '¿Se revalorizan los relojes de lujo?',
    titleEn: 'Do Luxury Watches Appreciate in Value?',
    excerptEs:
      'Algunas referencias suben de valor durante años; otras lo pierden en silencio. Esto es lo que realmente determina el valor de reventa de un reloj.',
    excerptEn:
      'Some references climb in value for years; others quietly lose it. Here’s what actually drives a watch’s resale value.',
    tag: 'Market',
    date: '2026-06-10',
    bodyEs: [
      'Conviene separar dos ideas que suelen confundirse: “conservar el valor” y “revalorizarse”. La gran mayoría de los relojes, como casi cualquier bien, pierde valor con el uso. Pero un grupo selecto de piezas conserva su valor de forma notable, y unas pocas llegan a superar su precio de venta original. La diferencia casi nunca es casualidad.',
      'Marca y modelo. El factor más determinante. Ciertas marcas de primera línea — Rolex, Patek Philippe, Audemars Piguet — y modelos específicos, sobre todo deportivos en acero, han mostrado históricamente una demanda muy sólida. La mayoría de los relojes, en cambio, se comportan como cualquier artículo de lujo: se disfrutan, no se aprecian.',
      'Estado y procedencia. Un reloj en excelente estado, con su caja, sus papeles y un historial de servicio claro, vale más y se vende más rápido que el mismo modelo sin documentación. La integridad de la pieza — esfera original, ausencia de pulidos agresivos — pesa cada vez más entre los compradores informados.',
      'Escasez y demanda. Las referencias descontinuadas, las series limitadas y los modelos con listas de espera tienden a sostener su valor porque la oferta no crece. La demanda, sin embargo, cambia con el tiempo: ninguna apreciación está garantizada.',
      'Comprar bien importa tanto como elegir bien. En el mercado de segunda mano, pagar un precio justo y verificado es la mitad de la ecuación. Una pieza auténtica, correctamente valorada al entrar, parte de una base mucho más sólida.',
      'Una nota honesta: esto es información general, no asesoría de inversión. La mejor razón para comprar un reloj sigue siendo disfrutarlo. En Panama Treasures autenticamos cada pieza y la valoramos según el mercado real, para que su compra parta de datos y no de promesas.',
    ],
    bodyEn: [
      'It helps to separate two ideas that often get blurred: “holding value” and “appreciating.” The vast majority of watches, like almost any good, lose value with use. But a select group of pieces holds value remarkably well, and a few end up exceeding their original retail price. The difference is rarely an accident.',
      'Brand and model. The single biggest factor. Certain top-tier brands — Rolex, Patek Philippe, Audemars Piguet — and specific models, especially steel sports watches, have historically shown very strong demand. Most watches, by contrast, behave like any luxury item: they are there to be enjoyed, not to appreciate.',
      'Condition and provenance. A watch in excellent condition, with its box, papers, and a clear service history, is worth more and sells faster than the same model with no documentation. The integrity of the piece — an original dial, the absence of heavy polishing — matters more and more to informed buyers.',
      'Scarcity and demand. Discontinued references, limited series, and models with waitlists tend to hold value because supply doesn’t grow. Demand, however, shifts over time — no appreciation is ever guaranteed.',
      'Buying well matters as much as choosing well. On the pre-owned market, paying a fair, verified price is half the equation. An authentic piece, correctly valued going in, starts from a far more solid footing.',
      'An honest note: this is general information, not investment advice. The best reason to buy a watch is still to enjoy it. At Panama Treasures we authenticate every piece and price it to the real market, so your purchase starts from facts rather than promises.',
    ],
  },
];

export function getArticle(slug: string): Article | undefined {
  return ARTICLES.find((a) => a.slug === slug);
}

export function getArticlesWithPages(): Article[] {
  return ARTICLES.filter((a) => a.slug && a.bodyEn && a.bodyEs);
}
