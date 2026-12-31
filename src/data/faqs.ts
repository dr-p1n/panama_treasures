// Questions the shop actually gets, answered from what the rest of the site
// already commits to. Each answer's source is named so nobody has to guess
// whether a number here is real:
//
//   hours, payment, shipping  → the JewelryStore schema in src/app/HomeClient.tsx
//   returns, authenticity     → src/app/return-policy/ReturnPolicyClient.tsx
//   valuation, consignment    → src/app/services/ServicesClient.tsx
//   how selling works         → src/app/sell-to-us/SellToUsClient.tsx
//   box and papers            → per-piece flags in src/data/watches.ts
//
// Google requires an FAQPage's answers to be visible on the page, so this list
// drives both the rendered page and the JSON-LD. Changing a policy means
// changing it here and in the page it came from, or the two will disagree.

export interface Faq {
  questionEs: string;
  questionEn: string;
  answerEs: string;
  answerEn: string;
}

export const FAQS: Faq[] = [
  {
    questionEs: '¿Dónde está la tienda?',
    questionEn: 'Where is the store?',
    answerEs:
      'Al lado de Repostería Aida, Casa 97, Vía Belisario Porras, frente a C. Belén, San Francisco, Ciudad de Panamá. Puede venir sin cita: casi todo lo que hacemos se resuelve mejor con la pieza en la mano.',
    answerEn:
      'Next to Repostería Aida, House 97, Vía Belisario Porras, in front of C. Belén, San Francisco, Panama City. No appointment needed: almost everything we do is easier with the piece in hand.',
  },
  {
    questionEs: '¿Cuál es el horario?',
    questionEn: 'What are your opening hours?',
    answerEs: 'Lunes a viernes de 10:00 a 17:00 y sábados de 10:00 a 15:00. Domingos cerrado.',
    answerEn: 'Monday to Friday, 10:00 to 17:00, and Saturday, 10:00 to 15:00. Closed on Sunday.',
  },
  {
    questionEs: '¿Cómo sé que una pieza es auténtica?',
    questionEn: 'How do I know a piece is authentic?',
    answerEs:
      'Cada pieza pasa por verificación en nuestra tienda en Ciudad de Panamá: origen, materiales y documentación. Además queda por escrito: si dentro de los treinta (30) días posteriores a la compra un experto independiente reconocido demuestra por escrito que la pieza no es auténtica, le reembolsamos el 100% del precio pagado, sin cargo por reposición.',
    answerEn:
      'Every piece is checked at our Panama City store — origin, materials and documentation. It is also in writing: if within thirty (30) days of purchase a recognised independent expert demonstrates in writing that a piece is not authentic, we refund 100% of the price paid, with no restocking fee.',
  },
  {
    questionEs: '¿Puedo devolver o cambiar una pieza?',
    questionEn: 'Can I return or exchange a piece?',
    answerEs:
      'Sí, dentro de los siete (7) días calendario desde la entrega, sea por defecto o por cambio de opinión. Las devoluciones por cambio de opinión tienen un cargo por reposición del 30%; las que responden a un defecto no declarado o a falta de autenticidad se reembolsan al 100%. Los cambios aplican en el mismo plazo de siete días.',
    answerEn:
      'Yes, within seven (7) calendar days of delivery, whether for a defect or simply a change of mind. Change-of-mind returns carry a 30% restocking fee; returns for an undisclosed defect or a lack of authenticity are refunded in full. Exchanges work within the same seven-day window.',
  },
  {
    questionEs: '¿Compran relojes, oro y joyas? ¿Cómo funciona?',
    questionEn: 'Do you buy watches, gold and jewelry? How does it work?',
    answerEs:
      'Sí. Envíe los datos y fotos de su pieza, nuestros expertos la tasan sin costo y le hacen una oferta, verificamos la condición en persona en la tienda y, una vez acordado, se procede con el pago.',
    answerEn:
      'Yes. Send the details and photos of your piece, our experts value it free of charge and make an offer, we verify its condition in person at the store, and once it is agreed we proceed with payment.',
  },
  {
    questionEs: '¿Ofrecen consignación?',
    questionEn: 'Do you offer consignment?',
    answerEs:
      'Sí. Tasamos su pieza gratuitamente y la exhibimos en la tienda física y en el sitio hasta encontrar el comprador adecuado.',
    answerEn:
      'Yes. We appraise your piece free of charge and show it in the store and on the site until the right buyer appears.',
  },
  {
    questionEs: '¿Pueden buscar una pieza que no tienen en vitrina?',
    questionEn: 'Can you source a piece you do not have in stock?',
    answerEs:
      'Sí. Si la pieza no está en vitrina, nuestro equipo activa su red internacional de contactos para localizarla, con la misma garantía de autenticidad que el resto del catálogo.',
    answerEn:
      'Yes. If the piece is not on the floor, our team works its international network to locate it, with the same authenticity guarantee as the rest of the catalog.',
  },
  {
    questionEs: '¿Hacen envíos?',
    questionEn: 'Do you ship?',
    answerEs:
      'Enviamos a Panamá, Estados Unidos, Canadá y México sin costo de envío. La preparación toma de 1 a 3 días y el tránsito de 2 a 10 días según el destino.',
    answerEn:
      'We ship to Panama, the United States, Canada and Mexico at no shipping cost. Handling takes 1 to 3 days and transit 2 to 10 days depending on the destination.',
  },
  {
    questionEs: '¿Qué formas de pago aceptan?',
    questionEn: 'What payment methods do you accept?',
    answerEs: 'Tarjeta de crédito y de débito, en dólares estadounidenses.',
    answerEn: 'Credit and debit cards, in US dollars.',
  },
  {
    questionEs: '¿Las piezas incluyen caja y papeles?',
    questionEn: 'Do pieces come with box and papers?',
    answerEs:
      'Depende de la pieza, y siempre está declarado: la ficha de cada reloj indica si incluye caja y papeles.',
    answerEn:
      'It depends on the piece, and it is always stated: every watch listing shows whether box and papers are included.',
  },
];
