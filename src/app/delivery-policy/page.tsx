import type { Metadata } from 'next';
import DeliveryClient from './DeliveryClient';

const TITLE = 'Delivery Policy — Panama Treasures';
const DESCRIPTION = 'How Panama Treasures delivers: store pickup or free shipping within Panama.';

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: '/delivery-policy' },
  openGraph: { title: TITLE, description: DESCRIPTION, url: '/delivery-policy', type: 'website' },
  twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION },
};

export default function Page() {
  return <DeliveryClient />;
}
