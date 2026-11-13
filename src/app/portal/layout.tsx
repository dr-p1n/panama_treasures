import type { Metadata } from 'next';
import { watches } from '@/data/watches';
import PortalShell from './PortalShell';

// Internal demo portal.
//
// Unlisted and noindex: nothing links here from the public site, /portal is
// excluded in src/app/robots.ts, and it is NOT behind Cloudflare Access — the
// Access application does not exist yet, and gating this route would make it
// return 403 exactly like /admin does (see docs/hosted-admin-setup.md).
// It is therefore demo data only: no customer records, no credentials, and no
// write path to the live site.
export const metadata: Metadata = {
  title: 'Portal interno — vista previa',
  robots: { index: false, follow: false, nocache: true },
};

export default function PortalLayout({ children }: { children: React.ReactNode }) {
  return <PortalShell watches={watches}>{children}</PortalShell>;
}
