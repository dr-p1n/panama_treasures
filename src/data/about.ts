// The three commitments the About page makes, as text.
//
// Separated from the page so the JSON-LD on /about is generated from the same
// words the page renders — the icons stay in the component, since an SVG is not
// data. Same reason as src/data/precious-metals.ts: a promise stated twice in
// two files eventually gets edited in one of them.

export interface Commitment {
  id: 'verified' | 'store' | 'satisfaction';
  titleEs: string;
  titleEn: string;
  descEs: string;
  descEn: string;
}

export const COMMITMENTS: Commitment[] = [
  {
    id: 'verified',
    titleEs: 'Piezas verificadas',
    titleEn: 'Verified pieces',
    descEs:
      'Cada pieza es cuidadosamente seleccionada y verificada antes de ser listada. Garantizamos la calidad de cada artículo.',
    descEn:
      'Every piece is carefully selected and verified before being listed. We guarantee the quality of each item.',
  },
  {
    id: 'store',
    titleEs: 'Tienda física',
    titleEn: 'Physical store',
    descEs:
      'Nuestra tienda en Ciudad de Panamá está abierta al público. Puede visitar y ver las piezas en persona antes de comprar.',
    descEn:
      'Our store in Panama City is open to the public. You can visit and see the pieces in person before buying.',
  },
  {
    id: 'satisfaction',
    titleEs: 'Garantía de satisfacción',
    titleEn: 'Satisfaction guarantee',
    descEs:
      'Si no está completamente satisfecho con su compra, trabajamos con usted para encontrar una solución. Su confianza es nuestra prioridad.',
    descEn:
      'If you are not completely satisfied with your purchase, we work with you to find a solution. Your trust is our priority.',
  },
];
