import type { Metadata } from 'next';
import NotFoundClient from './NotFoundClient';

export const metadata: Metadata = {
  title: { absolute: '404 — Panama Treasures' },
  robots: { index: false, follow: false },
};

export default function NotFound() {
  return <NotFoundClient />;
}
