import type { Metadata } from 'next';
import { webPage } from '@/lib/schema';
import AppointmentsClient from './AppointmentsClient';

const TITLE = 'Agende una cita VIP | Panama Treasures';
const DESCRIPTION = 'Pida una cita en la sala VIP de Panama Treasures para ver un reloj en persona o traer una pieza para vender. Le confirmamos por WhatsApp.';

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: '/appointments' },
  openGraph: { title: TITLE, description: DESCRIPTION, url: '/appointments', type: 'website' },
};

const pageSchema = { '@context': 'https://schema.org', ...webPage({ path: '/appointments', name: TITLE, description: DESCRIPTION }) };

export default function AppointmentsPage() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(pageSchema) }} />
      <AppointmentsClient />
    </>
  );
}
