import type { Metadata } from 'next';
import CuentaClient from './CuentaClient';

// The customer's account: private like /vip. Never indexed, not in the sitemap, disallowed in robots.
export const metadata: Metadata = {
  title: { absolute: 'Mi Bóveda — Panama Treasures' },
  description: 'Account of Panama Treasures clients.',
  robots: { index: false, follow: false, nocache: true },
};

export default function CuentaPage() {
  return <CuentaClient />;
}
