import type { Metadata } from 'next';
import PrivacyPolicyClient from './PrivacyPolicyClient';

export const metadata: Metadata = {
  title: { absolute: 'Privacy Policy — Panama Treasures' },
  description: 'How Panama Treasures collects, uses, and protects your personal data. ARCO rights and Panama Law 81 compliance.',
  alternates: { canonical: '/privacy-policy' },
  openGraph: {
    title: 'Privacy Policy — Panama Treasures',
    description: 'How Panama Treasures collects, uses, and protects your personal data. ARCO rights and Panama Law 81 compliance.',
    url: '/privacy-policy',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Privacy Policy — Panama Treasures',
    description: 'How Panama Treasures collects, uses, and protects your personal data.',
  },
};

export default function Page() {
  return <PrivacyPolicyClient />;
}
