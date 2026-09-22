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
    descEs: 'Joyería, monedas, lingotes y oro para fundición — en cualquier quilataje (10k, 14k, 18k, 22k, 24k).',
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
    descEs: 'Diamantes sueltos o engastados, esmeraldas, zafiros, rubíes y otras piedras preciosas.',
    descEn: 'Loose or set diamonds, emeralds, sapphires, rubies and other precious stones.',
  },
  {
    titleEs: 'Monedas y lingotes',
    titleEn: 'Coins & bullion',
    descEs: 'Monedas de oro y plata, lingotes de inversión y piezas numismáticas antiguas.',
    descEn: 'Gold and silver coins, investment bullion and antique numismatic pieces.',
  },
];

export interface BuyStep {
  titleEs: string;
  titleEn: string;
  descEs: string;
  descEn: string;
}

export const BUY_STEPS: BuyStep[] = [
  {
    titleEs: 'Tráenos tu pieza',
    titleEn: 'Bring in your piece',
    descEs: 'Visítanos en nuestra tienda en Ciudad de Panamá o escríbenos por WhatsApp para coordinar.',
    descEn: 'Visit our store in Panama City, or message us on WhatsApp to arrange a visit.',
  },
  {
    titleEs: 'Valoración gratuita',
    titleEn: 'Free valuation',
    descEs: 'Probamos y pesamos cada pieza frente a ti, con equipos profesionales y total transparencia.',
    descEn: 'We test and weigh each piece in front of you, with professional equipment and full transparency.',
  },
  {
    titleEs: 'Oferta justa',
    titleEn: 'Fair offer',
    descEs: 'Te hacemos una oferta basada en el precio real del mercado, sin compromiso.',
    descEn: 'We make you an offer based on the real market price, with no obligation.',
  },
  {
    titleEs: 'Pago inmediato',
    titleEn: 'Immediate payment',
    descEs: 'Si aceptas, te pagamos en el momento. Sencillo, seguro y discreto.',
    descEn: 'If you accept, we pay you on the spot. Simple, secure and discreet.',
  },
];
