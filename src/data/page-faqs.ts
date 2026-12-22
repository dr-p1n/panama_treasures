// Questions and answers for the service pages (/sell-to-us, /services, /jewelry) and for every brand page
// (/watches/[brand]). Every answer is something the rest of the site already says, from the same sources as
// src/data/faqs.ts: hours, payment and shipping (HomeClient JewelryStore schema), returns and authenticity
// (return-policy), valuation, consignment and sourcing (/services), how selling works (/sell-to-us), and the
// designer-jewelry premium (src/data/precious-metals.ts). Nothing here is a new promise, price or term.
//
// Google requires an FAQPage's answers to be visible on the page, so this list drives both the rendered
// section (components/PageFaq.tsx) and the JSON-LD (faqPageSchema below): one copy of the words.

export interface PageFaqItem {
  qEs: string;
  qEn: string;
  aEs: string;
  aEn: string;
}

export const SELL_TO_US_FAQ: PageFaqItem[] = [
  {
    qEs: '¿Cuánto cuesta la tasación?',
    qEn: 'How much does an appraisal cost?',
    aEs: 'Nada. La tasación es gratuita y confidencial.',
    aEn: 'Nothing. The appraisal is free and confidential.',
  },
  {
    qEs: '¿Cuánto tardan en hacerme una oferta?',
    qEn: 'How long until I get an offer?',
    aEs: 'Nuestro equipo revisa su solicitud y le contacta en un máximo de 48 horas.',
    aEn: 'Our team reviews your request and contacts you within 48 hours.',
  },
  {
    qEs: '¿Qué piezas compran y cuándo me pagan?',
    qEn: 'What do you buy, and when do I get paid?',
    aEs: 'Relojes de lujo, joyería fina, metales preciosos y monedas antiguas. Verificamos la pieza en persona en la tienda y, una vez acordado el precio, recibe su pago.',
    aEn: 'Luxury watches, fine jewelry, precious metals and antique coins. We verify the piece in person at the store and, once the price is agreed, you are paid.',
  },
];

// /services leads with the three services (buy, sell, collectibles). Verification, sourcing and consignment are how
// the shop works, so they are answered here. Consignment commission and term are not stated anywhere on the site, so
// the answer does not state them either.
export const SERVICES_FAQ: PageFaqItem[] = [
  {
    qEs: '¿Qué compran?',
    qEn: 'What do you buy?',
    aEs: 'Oro en cualquier quilataje (10k a 24k), plata, diamantes y piedras preciosas, joyería fina, relojes de lujo y monedas antiguas. La tasación es gratuita.',
    aEn: 'Gold in any karat (10k to 24k), silver, diamonds and gemstones, fine jewelry, luxury watches and antique coins. The appraisal is free.',
  },
  {
    qEs: '¿Qué venden?',
    qEn: 'What do you sell?',
    aEs: 'Relojes de lujo, joyería y gemas, verificados en nuestra tienda de Ciudad de Panamá. Enviamos a Panamá, Estados Unidos, Canadá y México sin costo de envío.',
    aEn: 'Luxury watches, jewelry and gems, verified at our Panama City store. We ship to Panama, the United States, Canada and Mexico at no shipping cost.',
  },
  {
    qEs: '¿Cómo verifican las piezas?',
    qEn: 'How do you verify pieces?',
    aEs: 'Revisamos origen, materiales y documentación en nuestra tienda de Ciudad de Panamá.',
    aEn: 'We review origin, materials and documentation at our Panama City store.',
  },
  {
    qEs: '¿Pueden buscar una pieza específica?',
    qEn: 'Can you find a specific piece?',
    aEs: 'Sí. Nuestro equipo activa su red internacional de contactos para localizarla, con la misma garantía de autenticidad que el resto del catálogo.',
    aEn: 'Yes. Our team works its international network to locate it, with the same authenticity guarantee as the rest of the catalog.',
  },
  {
    qEs: '¿Cómo funciona la consignación?',
    qEn: 'How does consignment work?',
    aEs: 'Tasamos su pieza gratuitamente y la exhibimos en la tienda física y en el sitio hasta encontrar al comprador adecuado.',
    aEn: 'We appraise your piece free of charge and show it in the store and on the site until the right buyer appears.',
  },
];

export const JEWELRY_FAQ: PageFaqItem[] = [
  {
    qEs: '¿Dónde puedo ver las joyas y gemas?',
    qEn: 'Where can I see the jewelry and gems?',
    aEs: 'En nuestra tienda de San Francisco, Ciudad de Panamá, sin cita, o escríbanos por WhatsApp.',
    aEn: 'At our store in San Francisco, Panama City, no appointment needed, or message us on WhatsApp.',
  },
  {
    qEs: '¿Compran joyas y gemas?',
    qEn: 'Do you buy jewelry and gems?',
    aEs: 'Sí: diamantes, esmeraldas, zafiros, rubíes y joyería fina. Por la joyería de diseñador pagamos una prima por encima del valor de fundición.',
    aEn: 'Yes: diamonds, emeralds, sapphires, rubies and fine jewelry. For designer jewelry we pay a premium over melt value.',
  },
  {
    qEs: '¿En qué moneda están los precios y cómo se paga?',
    qEn: 'Which currency are prices in, and how do I pay?',
    aEs: 'Los precios están en dólares estadounidenses. Aceptamos tarjeta de crédito y de débito.',
    aEn: 'Prices are in US dollars. We accept credit and debit cards.',
  },
];

export const COLLECTIBLES_FAQ: PageFaqItem[] = [
  {
    qEs: '¿Dónde puedo ver las monedas, billetes y medallas?',
    qEn: 'Where can I see the coins, banknotes and medals?',
    aEs: 'En nuestra tienda de San Francisco, Ciudad de Panamá, sin cita, o escríbanos por WhatsApp.',
    aEn: 'At our store in San Francisco, Panama City, no appointment needed, or message us on WhatsApp.',
  },
  {
    qEs: '¿Compran monedas?',
    qEn: 'Do you buy coins?',
    aEs: 'Sí, compramos monedas antiguas. La tasación es gratuita.',
    aEn: 'Yes, we buy antique coins. The appraisal is free.',
  },
  {
    qEs: '¿En qué moneda están los precios y cómo se paga?',
    qEn: 'Which currency are prices in, and how do I pay?',
    aEs: 'Los precios están en dólares estadounidenses. Aceptamos tarjeta de crédito y de débito.',
    aEn: 'Prices are in US dollars. We accept credit and debit cards.',
  },
];

// One template for every brand page; only the brand name changes.
export function brandFaq(brand: string): PageFaqItem[] {
  return [
    {
      qEs: `¿Los relojes ${brand} son auténticos?`,
      qEn: `Are the ${brand} watches authentic?`,
      aEs: 'Cada pieza pasa por verificación en nuestra tienda de Ciudad de Panamá: origen, materiales y documentación. Si dentro de los 30 días posteriores a la compra un experto independiente reconocido demuestra por escrito que la pieza no es auténtica, le reembolsamos el 100% del precio pagado.',
      aEn: 'Every piece is checked at our Panama City store: origin, materials and documentation. If within 30 days of purchase a recognised independent expert demonstrates in writing that the piece is not authentic, we refund 100% of the price paid.',
    },
    {
      qEs: `¿Puedo ver un ${brand} en persona?`,
      qEn: `Can I see a ${brand} in person?`,
      aEs: 'Sí, en nuestra tienda de San Francisco, sin cita. Lunes a viernes de 10:00 a 17:00 y sábados de 10:00 a 15:00.',
      aEn: 'Yes, at our store in San Francisco, no appointment needed. Monday to Friday, 10:00 to 17:00, and Saturday, 10:00 to 15:00.',
    },
    {
      qEs: `¿Envían relojes ${brand} fuera de Panamá? ¿Incluyen caja y papeles?`,
      qEn: `Do you ship ${brand} watches abroad? Do they include box and papers?`,
      aEs: 'Enviamos a Panamá, Estados Unidos, Canadá y México sin costo de envío. La ficha de cada reloj indica si incluye caja y papeles.',
      aEn: 'We ship to Panama, the United States, Canada and Mexico at no shipping cost. Each watch listing states whether box and papers are included.',
    },
  ];
}

// FAQPage JSON-LD in English, the language the server HTML of these pages is in.
export function faqPageSchema(pageUrl: string, items: PageFaqItem[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    '@id': `${pageUrl}#faq`,
    inLanguage: 'en',
    mainEntity: items.map((item) => ({
      '@type': 'Question',
      name: item.qEn,
      acceptedAnswer: { '@type': 'Answer', text: item.aEn },
    })),
  };
}
