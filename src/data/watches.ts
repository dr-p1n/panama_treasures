export interface Watch {
  id: string;
  slug: string;
  brand: string;
  model: string;
  reference: string;
  year: number;
  condition: 'Mint' | 'Excellent' | 'Good';
  movement: string;
  caseSizeMm: number;
  priceUsd: number;
  descriptionEs: string;
  descriptionEn: string;
  images: string[];
  category: 'Sport' | 'Dress' | 'Vintage' | 'Complication';
  status: 'Available' | 'Sold' | 'Reserved';
  stripePaymentLink: string;
  featured?: boolean;
}

export const watches: Watch[] = [
  {
    id: 'pt-001',
    slug: 'rolex-daytona-116520',
    brand: 'Rolex',
    model: 'Daytona',
    reference: '116520',
    year: 2015,
    condition: 'Excellent',
    movement: 'Automatic Cal. 4130',
    caseSizeMm: 40,
    priceUsd: 18500,
    descriptionEs: 'Rolex Daytona ref. 116520 en acero inoxidable con esfera negra. Movimiento automático calibre 4130 con rotor Perpetual. Condición excelente con desgaste mínimo de uso. Incluye caja y documentación originales. Autenticado por nuestro equipo de expertos en Ciudad de Panamá.',
    descriptionEn: 'Rolex Daytona ref. 116520 in stainless steel with black dial. Automatic caliber 4130 movement with Perpetual rotor. Excellent condition with minimal wear. Includes original box and documentation. Authenticated by our expert team in Panama City.',
    images: [
      'https://images.unsplash.com/photo-1587836374828-4dbafa94cf0e?w=800&q=80',
      'https://images.unsplash.com/photo-1548171915-e79a380a2a4b?w=800&q=80',
      'https://images.unsplash.com/photo-1523170335258-f5ed11844a49?w=800&q=80',
    ],
    category: 'Sport',
    status: 'Available',
    stripePaymentLink: 'https://buy.stripe.com/test_PLACEHOLDER_001',
    featured: true,
  },
  {
    id: 'pt-002',
    slug: 'rolex-submariner-126610ln',
    brand: 'Rolex',
    model: 'Submariner',
    reference: '126610LN',
    year: 2021,
    condition: 'Mint',
    movement: 'Automatic Cal. 3235',
    caseSizeMm: 41,
    priceUsd: 14900,
    descriptionEs: 'Rolex Submariner Date ref. 126610LN con bisel negro y esfera negra. Calibre 3235 con reserva de marcha de 70 horas. En estado mint, prácticamente sin uso. Con caja, garantía y papeles completos. Pieza excepcional para coleccionistas.',
    descriptionEn: 'Rolex Submariner Date ref. 126610LN with black bezel and black dial. Caliber 3235 with 70-hour power reserve. Mint condition, practically unworn. Complete with box, warranty card and papers. An exceptional piece for collectors.',
    images: [
      'https://images.unsplash.com/photo-1547996160-81dfa63595aa?w=800&q=80',
      'https://images.unsplash.com/photo-1533139502658-0198f920d8e8?w=800&q=80',
      'https://images.unsplash.com/photo-1614164185128-e4ec99c436d7?w=800&q=80',
    ],
    category: 'Sport',
    status: 'Available',
    stripePaymentLink: 'https://buy.stripe.com/test_PLACEHOLDER_002',
    featured: true,
  },
  {
    id: 'pt-003',
    slug: 'omega-speedmaster-31130423001005',
    brand: 'Omega',
    model: 'Speedmaster Moonwatch',
    reference: '311.30.42.30.01.005',
    year: 2019,
    condition: 'Excellent',
    movement: 'Manual Cal. 1861',
    caseSizeMm: 42,
    priceUsd: 5800,
    descriptionEs: 'Omega Speedmaster Professional "Moonwatch" con calibre manual 1861. El mismo movimiento que llevó a los astronautas a la Luna. Excelente condición con esfera y brazalete en estado impecable. Referencia icónica de la historia de la relojería.',
    descriptionEn: 'Omega Speedmaster Professional "Moonwatch" with manual caliber 1861 — the same movement that went to the Moon. Excellent condition with pristine dial and bracelet. An iconic reference in the history of watchmaking.',
    images: [
      'https://images.unsplash.com/photo-1609587312208-cea54be969e7?w=800&q=80',
      'https://images.unsplash.com/photo-1606744824163-985d376605aa?w=800&q=80',
      'https://images.unsplash.com/photo-1523170335258-f5ed11844a49?w=800&q=80',
    ],
    category: 'Sport',
    status: 'Available',
    stripePaymentLink: 'https://buy.stripe.com/test_PLACEHOLDER_003',
    featured: true,
  },
  {
    id: 'pt-004',
    slug: 'omega-seamaster-planet-ocean-22005000',
    brand: 'Omega',
    model: 'Seamaster Planet Ocean',
    reference: '2200.50.00',
    year: 2017,
    condition: 'Excellent',
    movement: 'Automatic Co-Axial Cal. 9300',
    caseSizeMm: 45,
    priceUsd: 8500,
    descriptionEs: 'Omega Seamaster Planet Ocean Chronograph ref. 2200.50.00 en acero inoxidable con esfera azul y bisel de cerámica negra. Movimiento automático Co-Axial calibre 9300 con certificación COSC. Cronógrafo integrado con subdiales a las 3, 6 y 9. Condición excelente con caja y documentación originales. Una pieza icónica de la colección Seamaster.',
    descriptionEn: 'Omega Seamaster Planet Ocean Chronograph ref. 2200.50.00 in stainless steel with blue dial and black ceramic bezel. Automatic Co-Axial caliber 9300 movement with COSC certification. Integrated chronograph with sub-dials at 3, 6, and 9 o\'clock. Excellent condition with original box and documentation. An iconic piece from the Seamaster collection.',
    images: [
      'https://images.unsplash.com/photo-1547996160-81dfa63595aa?w=800&q=80',
      'https://images.unsplash.com/photo-1609587312208-cea54be969e7?w=800&q=80',
      'https://images.unsplash.com/photo-1523170335258-f5ed11844a49?w=800&q=80',
    ],
    category: 'Sport',
    status: 'Available',
    stripePaymentLink: 'https://buy.stripe.com/test_PLACEHOLDER_004',
    featured: true,
  },
  {
    id: 'pt-005',
    slug: 'cartier-tank-must-wsta0041',
    brand: 'Cartier',
    model: 'Tank Must',
    reference: 'WSTA0041',
    year: 2022,
    condition: 'Mint',
    movement: 'Quartz',
    caseSizeMm: 33,
    priceUsd: 3200,
    descriptionEs: 'Cartier Tank Must en acero inoxidable con esfera verde icónica. Movimiento de cuarzo de alta precisión. Estado mint con todos los accesorios originales. Una pieza atemporal que ha vestido a los más grandes nombres del siglo XX.',
    descriptionEn: 'Cartier Tank Must in stainless steel with iconic green dial. High-precision quartz movement. Mint condition with all original accessories. A timeless piece that has graced the wrists of the greatest names of the 20th century.',
    images: [
      'https://images.unsplash.com/photo-1533139502658-0198f920d8e8?w=800&q=80',
      'https://images.unsplash.com/photo-1547996160-81dfa63595aa?w=800&q=80',
      'https://images.unsplash.com/photo-1609587312208-cea54be969e7?w=800&q=80',
    ],
    category: 'Dress',
    status: 'Available',
    stripePaymentLink: 'https://buy.stripe.com/test_PLACEHOLDER_005',
    featured: false,
  },
  {
    id: 'pt-006',
    slug: 'tudor-black-bay-79230n',
    brand: 'Tudor',
    model: 'Black Bay 58',
    reference: 'M79030N-0001',
    year: 2023,
    condition: 'Mint',
    movement: 'Automatic Cal. MT5402',
    caseSizeMm: 39,
    priceUsd: 3750,
    descriptionEs: 'Tudor Black Bay 58 en acero con esfera negra. Calibre MT5402 con certificación COSC y reserva de marcha de 70 horas. Diseño inspirado en los clásicos de buceo de los años 50. Estado mint con caja y garantía completa.',
    descriptionEn: 'Tudor Black Bay 58 in steel with black dial. MT5402 caliber with COSC certification and 70-hour power reserve. Design inspired by Tudor\'s classic diving watches of the 1950s. Mint condition with complete box and warranty.',
    images: [
      'https://images.unsplash.com/photo-1606744824163-985d376605aa?w=800&q=80',
      'https://images.unsplash.com/photo-1523170335258-f5ed11844a49?w=800&q=80',
      'https://images.unsplash.com/photo-1587836374828-4dbafa94cf0e?w=800&q=80',
    ],
    category: 'Sport',
    status: 'Available',
    stripePaymentLink: 'https://buy.stripe.com/test_PLACEHOLDER_006',
    featured: false,
  },
];

export function getFeaturedWatches(): Watch[] {
  return watches.filter(w => w.featured && w.status === 'Available').slice(0, 4);
}

export function getWatchBySlug(slug: string): Watch | undefined {
  return watches.find(w => w.slug === slug);
}

export function getRelatedWatches(watch: Watch, count = 3): Watch[] {
  return watches
    .filter(w => w.id !== watch.id && w.status === 'Available' && (w.brand === watch.brand || w.category === watch.category))
    .slice(0, count);
}

export function formatPrice(usd: number): string {
  return `$${usd.toLocaleString('en-US')} USD`;
}