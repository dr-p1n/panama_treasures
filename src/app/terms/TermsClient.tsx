'use client';
import LegalPage, { type LegalDoc } from '@/components/LegalPage';

const DOC: LegalDoc = {
  path: '/terms',
  title: { es: 'Términos y Condiciones', en: 'Terms and Conditions' },
  updated: { es: 'Última actualización: diciembre 2026', en: 'Last updated: December 2026' },
  intro: {
    es: 'Estos términos rigen el uso de este sitio y la compra y venta de piezas con Panama Treasures. Al comprar, usted los acepta.',
    en: 'These terms govern the use of this site and the purchase and sale of pieces with Panama Treasures. By buying, you accept them.',
  },
  sections: {
    es: [
      {
        title: '1. Quiénes somos',
        content: `Panama Treasures es una tienda de compraventa de relojes, joyería, metales preciosos y monedas antiguas en Ciudad de Panamá.\nCorreo: info@panamatreasures.com\nWhatsApp: +507 6731-3004\nDirección: Al lado de Repostería Aida, Casa 97, Vía Belisario Porras, frente a C. Belén, Ciudad de Panamá.`,
      },
      {
        title: '2. Productos',
        content: `Las piezas que vendemos son de segunda mano. Cada una es única y está sujeta a disponibilidad. El estado, y si incluye caja y papeles, se indica en su ficha.`,
      },
      {
        title: '3. Precios y pago',
        content: `Los precios se expresan en dólares de los Estados Unidos (USD). Cada compra es un pago único: no hay suscripciones ni cargos recurrentes. Aceptamos tarjeta de crédito, tarjeta de débito y Yappy. La venta queda confirmada cuando recibimos el pago y la pieza sigue disponible. Si no está disponible, le reembolsamos el 100%.`,
      },
      {
        title: '4. Entrega',
        content: `Puede retirar su pieza en la tienda o recibirla en Panamá según nuestra Política de Entrega (/delivery-policy).`,
      },
      {
        title: '5. Cancelaciones, cambios y reembolsos',
        content: `Se rigen por nuestra Política de Devoluciones (/return-policy), que incluye la cancelación antes de la entrega.`,
      },
      {
        title: '6. Autenticidad',
        content: `Garantizamos la autenticidad de cada pieza en los términos de la Política de Devoluciones. Las marcas mencionadas pertenecen a sus titulares; Panama Treasures no es distribuidor oficial de ellas salvo que se indique.`,
      },
      {
        title: '7. Datos personales',
        content: `Tratamos sus datos conforme a nuestra Política de Privacidad (/privacy-policy) y a la Ley 81 de 2019.`,
      },
      {
        title: '8. Ley aplicable',
        content: `Estos términos se rigen por las leyes de la República de Panamá. No limitan los derechos que le otorga la Ley 45 de 2007 ni la jurisdicción de ACODECO.`,
      },
    ],
    en: [
      {
        title: '1. Who we are',
        content: `Panama Treasures buys and sells watches, jewelry, precious metals and antique coins in Panama City.\nEmail: info@panamatreasures.com\nWhatsApp: +507 6731-3004\nAddress: Next to Repostería Aida, House 97, Vía Belisario Porras, in front of C. Belén, Panama City.`,
      },
      {
        title: '2. Products',
        content: `The pieces we sell are preowned. Each one is unique and subject to availability. Its condition, and whether box and papers are included, is stated in its listing.`,
      },
      {
        title: '3. Prices and payment',
        content: `Prices are in United States dollars (USD). Every purchase is a one-off payment: there are no subscriptions or recurring charges. We accept credit cards, debit cards and Yappy. A sale is confirmed once we receive payment and the piece is still available. If it is not available, we refund 100%.`,
      },
      {
        title: '4. Delivery',
        content: `You may collect your piece at the store or receive it in Panama under our Delivery Policy (/delivery-policy).`,
      },
      {
        title: '5. Cancellations, exchanges and refunds',
        content: `These follow our Return Policy (/return-policy), which includes cancellation before delivery.`,
      },
      {
        title: '6. Authenticity',
        content: `We guarantee the authenticity of every piece on the terms of the Return Policy. Brand names belong to their owners; Panama Treasures is not an official dealer of them unless stated.`,
      },
      {
        title: '7. Personal data',
        content: `We process your data under our Privacy Policy (/privacy-policy) and Law 81 of 2019.`,
      },
      {
        title: '8. Governing law',
        content: `These terms are governed by the laws of the Republic of Panama. They do not limit your rights under Law 45 of 2007 or the jurisdiction of ACODECO.`,
      },
    ],
  },
};

export default function TermsClient() {
  return <LegalPage doc={DOC} />;
}
