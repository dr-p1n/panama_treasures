import { watches } from '@/data/watches';
import { LanguageProvider } from '@/context/LanguageContext';
import AdminCatalog from './AdminCatalog';

export const metadata = {
  robots: { index: false, follow: false },
};

// Access-gated by src/middleware.ts. The catalog itself is build-time data; all
// editing happens through /admin/api/* against the staging branch.
export default function AdminPage() {
  // The panel's own copy is bilingual and follows the browser, the way the
  // public site does — the person running the shop reads Spanish.
  return (
    <LanguageProvider defaultLang="es" storageKey="pt-admin-lang">
      <AdminCatalog watches={watches} />
    </LanguageProvider>
  );
}
