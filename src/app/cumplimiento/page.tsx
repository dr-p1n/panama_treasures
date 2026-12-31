import type { Metadata } from 'next';
import ComplianceClient from './ComplianceClient';

export const metadata: Metadata = {
  title: { absolute: 'Compliance Policy — Panama Treasures' },
  description: 'How Panama Treasures prevents money laundering and terrorist financing under Panama Law 23 of 2015.',
  alternates: { canonical: '/cumplimiento' },
};

export default function Page() {
  return <ComplianceClient />;
}
