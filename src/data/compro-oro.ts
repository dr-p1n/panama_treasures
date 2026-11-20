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

export const COMPRO_ORO_FAQ: CompraOroFaq[] = [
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
