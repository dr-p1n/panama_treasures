import type { Metadata } from 'next';
import VipClient from './VipClient';

// A private, invite-only page: never indexed, never in the sitemap, disallowed in robots, and it holds no private data itself
// (the menu is fetched with the invite code at request time).
export const metadata: Metadata = {
  title: { absolute: 'Hunters — Panama Treasures' },
  description: 'Invitation-only menu for Panama Treasures clients.',
  robots: { index: false, follow: false, nocache: true },
};

export default function VipPage() {
  return <VipClient />;
}
