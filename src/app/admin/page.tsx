import { watches } from '@/data/watches';
import AdminCatalog from './AdminCatalog';

export const metadata = {
  robots: { index: false, follow: false },
};

// Access-gated by src/middleware.ts. The catalog itself is build-time data; all
// editing happens through /admin/api/* against the staging branch.
export default function AdminPage() {
  return <AdminCatalog watches={watches} />;
}
