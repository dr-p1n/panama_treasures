import type { Metadata } from 'next';
import TermsClient from './TermsClient';

const TITLE = 'Terms and Conditions — Panama Treasures';
const DESCRIPTION = 'Terms and conditions for buying and selling watches, jewelry and precious metals with Panama Treasures.';

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: '/terms' },
  openGraph: { title: TITLE, description: DESCRIPTION, url: '/terms', type: 'website' },
  twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION },
};

export default function Page() {
  return <TermsClient />;
}
