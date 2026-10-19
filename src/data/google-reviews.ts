// The three newest written 5-star reviews on the Google Business listing,
// copied by hand on 2026-10-19. The reviewers wrote in Spanish; the English is
// Google's own translation. Display only: never emit these as Review markup
// (Google disallows a business marking up reviews of itself, and
// scripts/validate-jsonld.py fails the build if it appears).
export interface GoogleReview {
  name: string;
  stars: number;
  es: string;
  en: string;
}

export const googleReviews: GoogleReview[] = [
  {
    name: 'Victoria E. Díaz',
    stars: 5,
    es: 'Buena atención, gracias chicos',
    en: 'Great service, thanks guys',
  },
  {
    name: 'Evan Surgeon',
    stars: 5,
    es: 'Excelente experiencia con Panama Treasure. Un negocio que vale la pena apoyar, con buena atención y un equipo que se esfuerza por ofrecer lo mejor a sus clientes. ¡Muchos éxitos y que sigan creciendo! 100% recomendado.',
    en: 'Excellent experience with Panama Treasure! A business worth supporting, with great service and a team that strives to offer the best to its customers. Wishing them much success and continued growth! 100% recommended.',
  },
  {
    name: 'Jaime Magallon',
    stars: 5,
    es: 'Excelente experiencia en Panama Traasures. Muy buena atención al cliente, productos de calidad y una gran variedad de opciones. El personal es amable y atento, y se nota el compromiso por brindar un buen servicio. Sin duda, una tienda que recomiendo y a la que volvería a comprar. ¡Totalmente recomendada!',
    en: 'Excellent experience at Panama Treasures. Very good customer service, quality products, and a great variety of options. The staff is friendly and attentive, and their commitment to providing good service is evident. Without a doubt, a store I recommend and would shop at again. Highly recommended!',
  },
];
