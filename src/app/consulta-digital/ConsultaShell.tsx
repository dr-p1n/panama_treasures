'use client';
import React from 'react';
import { LanguageProvider } from '@/context/LanguageContext';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import WhatsAppFloat from '@/components/WhatsAppFloat';
import CookieBanner from '@/components/CookieBanner';

// The same frame as /compro-oro-panama: Spanish on the first byte (`forceLang="es"`) so the server HTML a crawler reads is Spanish.
// The page text is passed in as children from server components, so it is in the HTML without running any script.
export default function ConsultaShell({ children, message }: { children: React.ReactNode; message: string }) {
  return (
    <LanguageProvider forceLang="es">
      <div lang="es" className="page-enter min-h-screen bg-navy">
        <Header />
        {children}
        <Footer />
        <WhatsAppFloat message={message} />
        <CookieBanner />
      </div>
    </LanguageProvider>
  );
}
