// What the shop buys over the counter, and how the process runs.
//
// Lives here rather than inside the page component so the JSON-LD on
// /precious-metals is generated from the same words the page renders — two
// copies of this list would drift the first time a karat changed.

export interface BuyCategory {
  titleEs: string;
  titleEn: string;
  descEs: string;
  descEn: string;
}

export const WHAT_WE_BUY: BuyCategory[] = [
  {
    titleEs: 'Oro',
    titleEn: 'Gold',
    descEs:
      'Joyería, monedas, lingotes y oro para fundición — en cualquier quilataje (10k, 14k, 18k, 22k, 24k).',
    descEn: 'Jewelry, coins, bullion and scrap gold — in any karat (10k, 14k, 18k, 22k, 24k).',
  },
  {
    titleEs: 'Plata',
    titleEn: 'Silver',
    descEs: 'Cubertería, monedas, joyería y plata fina (.925 y superior).',
    descEn: 'Flatware, coins, jewelry and fine silver (.925 and above).',
  },
  {
    titleEs: 'Diamantes y piedras preciosas',
    titleEn: 'Diamonds & gemstones',
    descEs:
      'Diamantes sueltos o engastados, esmeraldas, zafiros, rubíes y otras piedras preciosas.',
    descEn: 'Loose or set diamonds, emeralds, sapphires, rubies and other precious stones.',
  },
  {
    titleEs: 'Monedas y lingotes',
    titleEn: 'Coins & bullion',
    descEs: 'Monedas de oro y plata, lingotes de inversión y piezas numismáticas antiguas.',
    descEn: 'Gold and silver coins, investment bullion and antique numismatic pieces.',
  },
];

// A premium above melt value, stated separately from the materials above
// because it is a different kind of claim: what the piece is, not what it
// weighs. Rendered as its own band on the page and appended to the
// OfferCatalog in page.tsx, so the words stay in one place.
export const DESIGNER_JEWELRY: BuyCategory = {
  titleEs: 'Joyería de diseñador — pagamos una prima',
  titleEn: 'Designer jewelry — we pay a premium',
  descEs:
    'Una pieza firmada por una casa reconocida vale más que su metal y sus piedras. Valoramos la artesanía, el diseño y el acabado, no solo el peso en la balanza, y pagamos una prima por encima del valor de fundición.',
  descEn:
    'A signed piece from a recognised house is worth more than its metal and its stones. We value the craftsmanship, the design and the finishing, not just the weight on the scale, and we pay a premium above melt value for it.',
};

export interface BuyStep {
  // Stable handle for the step, so the page can pair each one with its
  // silhouette without depending on array order.
  slug: 'bring-in' | 'valuation' | 'offer' | 'payment';
  titleEs: string;
  titleEn: string;
  descEs: string;
  descEn: string;
}

export const BUY_STEPS: BuyStep[] = [
  {
    slug: 'bring-in',
    titleEs: 'Tráenos tu pieza',
    titleEn: 'Bring in your piece',
    descEs:
      'Visítanos en nuestra tienda en Ciudad de Panamá o escríbenos por WhatsApp para coordinar.',
    descEn: 'Visit our store in Panama City, or message us on WhatsApp to arrange a visit.',
  },
  {
    slug: 'valuation',
    titleEs: 'Valoración gratuita',
    titleEn: 'Free valuation',
    descEs:
      'Probamos y pesamos cada pieza frente a ti, con equipos profesionales y total transparencia.',
    descEn:
      'We test and weigh each piece in front of you, with professional equipment and full transparency.',
  },
  {
    slug: 'offer',
    titleEs: 'Oferta justa',
    titleEn: 'Fair offer',
    descEs: 'Te hacemos una oferta basada en el precio real del mercado, sin compromiso.',
    descEn: 'We make you an offer based on the real market price, with no obligation.',
  },
  {
    slug: 'payment',
    titleEs: 'Pago inmediato',
    titleEn: 'Immediate payment',
    descEs: 'Si aceptas, te pagamos en el momento. Sencillo, seguro y discreto.',
    descEn: 'If you accept, we pay you on the spot. Simple, secure and discreet.',
  },
];
