// Spanish landing page for "compro oro" searches (/compro-oro-panama).
//
// Everything stated here is something the English /precious-metals page and
// src/data/precious-metals.ts already state: any karat, free valuation, an
// offer from the real market price, payment on the spot, a premium on designer
// jewelry. No new price, term or promise. Prices are only ever given at the
// store, and the FAQ says so.
//
// Lives in a data file so the FAQ shown on the page and the FAQPage JSON-LD are
// the same words.

export interface CompraOroFaq {
  q: string;
  a: string;
}

// The two answers aimed at "comprar oro / sell gold" searches. Bilingual so the Spanish page and the English page
// (/precious-metals) print, and mark up as FAQPage, the very same words.
export interface BilingualFaq {
  qEs: string;
  aEs: string;
  qEn: string;
  aEn: string;
}

export const GOLD_FAQ_NEW: BilingualFaq[] = [
  {
    qEs: '¿Dónde compran oro en Panamá?',
    aEs: 'En Panama Treasures, en San Francisco, Ciudad de Panamá. Compramos oro en cualquier quilataje (10k a 24k), plata, diamantes y piedras preciosas. Probamos y pesamos la pieza frente a ti y el pago es inmediato.',
    qEn: 'Where can I sell gold in Panama City?',
    aEn: 'At Panama Treasures, in San Francisco, Panama City. We buy gold in any karat (10k to 24k), silver, diamonds and gemstones. We test and weigh the piece in front of you and payment is immediate.',
  },
  {
    qEs: '¿Panama Treasures vende oro?',
    aEs: 'Vendemos relojes de lujo, joyería y gemas.',
    qEn: 'Does Panama Treasures sell gold?',
    aEn: 'We sell luxury watches, jewelry and gemstones.',
  },
];

// Three answers aimed at "vender oro / sell gold" searches. Same rule as above: only what the site already states
// (any karat, scrap gold accepted, offer from the market price, payment on the spot, visit or WhatsApp).
export const GOLD_FAQ_SELL: BilingualFaq[] = [
  {
    qEs: '¿Cómo vender oro en Panamá?',
    aEs: 'Visítanos en San Francisco, Ciudad de Panamá, o escríbenos por WhatsApp para coordinar. Probamos y pesamos tu pieza frente a ti, te hacemos una oferta y, si aceptas, te pagamos en el momento.',
    qEn: 'How do I sell gold in Panama?',
    aEn: 'Visit us in San Francisco, Panama City, or message us on WhatsApp to arrange a visit. We test and weigh your piece in front of you, make you an offer and, if you accept, pay you on the spot.',
  },
  {
    qEs: '¿Compran oro roto o dañado?',
    aEs: 'Sí. Compramos oro para fundición además de joyería, monedas y lingotes, en cualquier quilataje.',
    qEn: 'Do you buy broken or damaged gold?',
    aEn: 'Yes. We buy scrap gold as well as jewelry, coins and bullion, in any karat.',
  },
  {
    qEs: '¿Tengo que pedir cita para vender mi oro?',
    aEs: 'Puedes visitarnos en el horario de la tienda o escribirnos por WhatsApp para coordinar.',
    qEn: 'Do I need an appointment to sell my gold?',
    aEn: 'You can visit us during store hours or message us on WhatsApp to arrange a visit.',
  },
];

// Page copy for the "sell your gold" angle, in both languages, so /compro-oro-panama and /precious-metals print the
// very same words. Not stated here on purpose (the site does not say it yet): how the offer is calculated, which
// ID is asked for, how payment is made.
export interface Bi {
  es: string;
  en: string;
}

export const SELL_GOLD: {
  h1: Bi;
  subtitle: Bi;
  lead: Bi;
  price: { title: Bi; text: Bi };
  bring: { title: Bi; text: Bi };
  where: { title: Bi; text: Bi; hoursWeek: Bi; hoursSat: Bi; hoursSun: Bi };
} = {
  h1: { es: 'Vender oro en Panamá', en: 'Sell Gold in Panama City' },
  subtitle: {
    es: 'Valoramos tu oro frente a ti y te pagamos al instante.',
    en: 'Gold, silver & precious gemstones: free valuation, immediate payment.',
  },
  lead: {
    es: 'En Panama Treasures compramos oro de cualquier quilataje (10k a 24k), plata, diamantes y piedras preciosas, en San Francisco, Ciudad de Panamá. Probamos y pesamos tu pieza frente a ti, te hacemos una oferta basada en el precio real del mercado y, si aceptas, te pagamos en el momento.',
    en: 'At Panama Treasures we buy gold in any karat (10k to 24k), silver, diamonds and gemstones in San Francisco, Panama City. We test and weigh your piece in front of you, make an offer based on the real market price and, if you accept, pay you on the spot.',
  },
  price: {
    title: { es: '¿De qué depende cuánto te pagan por tu oro?', en: 'What decides how much we pay for your gold?' },
    text: {
      es: 'El valor de una pieza de oro depende de su quilataje, su peso y el precio del oro ese día, que cambia con el mercado. En la joyería de diseñador, la firma y el acabado también cuentan: pagamos una prima por encima del valor de fundición. Los precios solo se dan en la tienda, una vez valorada la pieza.',
      en: 'The value of a piece of gold depends on its karat, its weight and the price of gold that day, which moves with the market. For designer jewelry the maker and the finish count too: we pay a premium above melt value. Prices are given only in the store, once the piece has been valued.',
    },
  },
  bring: {
    title: { es: 'Qué traer para vender tu oro', en: 'What to bring to sell your gold' },
    text: {
      es: 'Trae tu pieza. Si no sabes su quilataje, lo probamos nosotros. Compramos joyería, monedas, lingotes y oro roto o para fundición.',
      en: 'Bring your piece. If you do not know its karat, we test it for you. We buy jewelry, coins, bullion and broken or scrap gold.',
    },
  },
  where: {
    title: { es: 'Dónde y cuándo', en: 'Where and when' },
    text: {
      es: 'Al lado de Repostería Aida, Casa 97, Vía Belisario Porras, frente a C. Belén, San Francisco, Ciudad de Panamá. Visítanos o escríbenos por WhatsApp para coordinar.',
      en: 'Next to Repostería Aida, House 97, Vía Belisario Porras, across from C. Belén, San Francisco, Panama City. Visit us or message us on WhatsApp to arrange a visit.',
    },
    hoursWeek: { es: 'Lun–Vie: 10:00 AM – 5:00 PM', en: 'Mon–Fri: 10:00 AM – 5:00 PM' },
    hoursSat: { es: 'Sábado: 10:00 AM – 3:00 PM', en: 'Saturday: 10:00 AM – 3:00 PM' },
    hoursSun: { es: 'Domingo: Cerrado', en: 'Sunday: Closed' },
  },
};

export const COMPRO_ORO_FAQ: CompraOroFaq[] = [
  ...GOLD_FAQ_NEW.map((f) => ({ q: f.qEs, a: f.aEs })),
  ...GOLD_FAQ_SELL.map((f) => ({ q: f.qEs, a: f.aEs })),
  {
    q: '¿Compran oro de cualquier quilataje en Panamá?',
    a: 'Sí. Compramos joyería, monedas, lingotes y oro para fundición en cualquier quilataje: 10k, 14k, 18k, 22k y 24k.',
  },
  {
    q: '¿Cuánto cuesta la valoración de mi oro?',
    a: 'Nada: la valoración es gratuita. Probamos y pesamos cada pieza frente a ti, con equipos profesionales y total transparencia.',
  },
  {
    q: '¿Cómo se determina cuánto pagan por mi oro?',
    a: 'Te hacemos una oferta basada en el precio real del mercado, sin compromiso. Los precios solo se dan en el local, una vez valorada la pieza.',
  },
  {
    q: '¿Cuándo me pagan si vendo mi oro?',
    a: 'Si aceptas la oferta, te pagamos en el momento. Es sencillo, seguro y discreto.',
  },
  {
    q: '¿También compran plata, diamantes y joyas de diseñador?',
    a: 'Sí. Compramos plata fina (.925 y superior), diamantes sueltos o engastados, esmeraldas, zafiros, rubíes, monedas y lingotes. Por la joyería de diseñador pagamos una prima por encima del valor de fundición.',
  },
  {
    q: '¿Dónde puedo vender mi oro en Ciudad de Panamá?',
    a: 'En nuestra tienda de San Francisco, en Ciudad de Panamá. También puedes escribirnos por WhatsApp para coordinar tu visita. La dirección y el horario están en la página Nosotros.',
  },
];
