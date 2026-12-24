import { redirect } from 'next/navigation';

// Points add up quietly until phase 2 (owner's decision): the screen is kept in PuntosClient.tsx, and this address leads to the Bóveda.
export default function PuntosPage() {
  redirect('/cuenta/billetera');
}
