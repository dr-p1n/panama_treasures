import React from 'react';
import Link from 'next/link';

// The five screens of Mi Bóveda. DRAFT labels (usted): Julio approves them.
export type ClubTab = 'datos' | 'puntos' | 'billetera' | 'regalar' | 'juego';
const TABS: Array<{ id: ClubTab; href: string; label: string }> = [
  { id: 'billetera', href: '/cuenta/billetera', label: 'Bóveda' },
  { id: 'regalar', href: '/cuenta/regalar', label: 'Regalar' },
  { id: 'puntos', href: '/cuenta/puntos', label: 'Puntos' },
  { id: 'juego', href: '/cuenta/juego', label: 'Arcade' },
  { id: 'datos', href: '/cuenta?ver=datos', label: 'Mis datos' },
];

export default function ClubNav({ active }: { active: ClubTab }) {
  return (
    <nav aria-label="Mi Bóveda" className="mb-8 flex justify-between border-b border-gold/20">
      {TABS.map((t) => (
        <Link key={t.id} href={t.href} aria-current={t.id === active ? 'page' : undefined}
          className={`flex min-h-[44px] items-center whitespace-nowrap px-1 text-[11px] uppercase tracking-wide-md transition-colors sm:px-3 sm:text-xs sm:tracking-wide-lg ${t.id === active ? 'border-b-2 border-gold text-gold' : 'text-offwhite/60 hover:text-offwhite'}`}>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
