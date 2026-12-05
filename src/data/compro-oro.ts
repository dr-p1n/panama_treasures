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

export const COMPRO_ORO_FAQ: CompraOroFaq[] = [
  ...GOLD_FAQ_NEW.map((f) => ({ q: f.qEs, a: f.aEs })),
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
