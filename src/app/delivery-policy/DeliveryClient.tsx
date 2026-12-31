'use client';
import LegalPage, { type LegalDoc } from '@/components/LegalPage';

const DOC: LegalDoc = {
  path: '/delivery-policy',
  title: { es: 'Política de Entrega', en: 'Delivery Policy' },
  updated: { es: 'Última actualización: diciembre 2026', en: 'Last updated: December 2026' },
  intro: {
    es: 'Cómo recibe la pieza que compra en Panama Treasures.',
    en: 'How you receive the piece you buy from Panama Treasures.',
  },
  sections: {
    es: [
      {
        title: '1. Cobertura',
        content: `Entregamos únicamente dentro de la República de Panamá.`,
      },
      {
        title: '2. Retiro en tienda',
        content: `Puede retirar su pieza sin costo en la tienda, de lunes a viernes de 10:00 a 17:00 y sábados de 10:00 a 15:00.`,
      },
      {
        title: '3. Envíos',
        content: `El envío no tiene costo. La preparación toma de 1 a 3 días y el tránsito de 2 a 10 días según el destino.`,
      },
      {
        title: '4. Al recibir',
        content: `Revise la pieza y sus accesorios al recibirla. Si el paquete llega dañado o falta algo, escríbanos de inmediato. El plazo de devolución empieza en la fecha de entrega.`,
      },
      {
        title: '5. Contacto',
        content: `Correo: info@panamatreasures.com\nWhatsApp: +507 6731-3004\nDirección: Al lado de Repostería Aida, Casa 97, Vía Belisario Porras, frente a C. Belén, Ciudad de Panamá.`,
      },
    ],
    en: [
      {
        title: '1. Coverage',
        content: `We deliver only within the Republic of Panama.`,
      },
      {
        title: '2. Store pickup',
        content: `You may collect your piece free of charge at the store, Monday to Friday 10:00 to 17:00 and Saturday 10:00 to 15:00.`,
      },
      {
        title: '3. Shipping',
        content: `Shipping is free. Handling takes 1 to 3 days and transit 2 to 10 days depending on the destination.`,
      },
      {
        title: '4. On arrival',
        content: `Check the piece and its accessories when you receive it. If the package arrives damaged or something is missing, write to us right away. The return window starts on the delivery date.`,
      },
      {
        title: '5. Contact',
        content: `Email: info@panamatreasures.com\nWhatsApp: +507 6731-3004\nAddress: Next to Repostería Aida, House 97, Vía Belisario Porras, in front of C. Belén, Panama City.`,
      },
    ],
  },
};

export default function DeliveryClient() {
  return <LegalPage doc={DOC} />;
}
