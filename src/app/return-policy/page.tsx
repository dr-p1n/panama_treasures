import type { Metadata } from 'next';
import ReturnPolicyClient from './ReturnPolicyClient';

export const metadata: Metadata = {
  title: { absolute: 'Return Policy — Panama Treasures' },
  description: 'Panama Treasures return policy for secondhand luxury watches, gold, silver and jewelry. All sales final with authenticity guarantee.',
  alternates: { canonical: '/return-policy' },
  openGraph: {
    title: 'Return Policy — Panama Treasures',
    description: 'Panama Treasures return policy for secondhand luxury watches, gold, silver and jewelry. All sales final with authenticity guarantee.',
    url: '/return-policy',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Return Policy — Panama Treasures',
    description: 'Panama Treasures return policy for secondhand luxury watches, gold, silver and jewelry.',
  },
};

export default function Page() {
  return <ReturnPolicyClient />;
}
