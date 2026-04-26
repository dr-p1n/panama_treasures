import type { Metadata } from 'next';
import HomeClient from './HomeClient';

export const metadata: Metadata = {
  title: { absolute: 'Panama Treasures — Buy & Sell Gold, Silver, Watches' },
  description: 'Buy and sell gold, silver, fine jewelry, luxury watches & antique coins in Panama City. International shipping. Verified pieces.',
  alternates: { canonical: '/' },
  openGraph: {
    title: 'Panama Treasures — Buy & Sell Gold, Silver, Watches',
    description: 'Buy and sell gold, silver, fine jewelry, luxury watches & antique coins in Panama City. International shipping. Verified pieces.',
    url: '/',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Panama Treasures — Buy & Sell Gold, Silver, Watches',
    description: 'Buy and sell gold, silver, fine jewelry, luxury watches & antique coins in Panama City.',
  },
};

export default function Page() {
  return <HomeClient />;
}
