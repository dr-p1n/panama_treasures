import type { Metadata } from 'next';
import { webPage } from '@/lib/schema';
import AppointmentsClient from './AppointmentsClient';

const TITLE = 'Book a VIP Appointment — Panama Treasures';
const DESCRIPTION = 'Request an appointment in the Panama Treasures VIP room to see a watch in person or to bring a piece you want to sell. The shop confirms by WhatsApp.';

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
