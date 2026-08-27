import { headers } from 'next/headers';
import { getAdminEmail } from '@/lib/admin-auth';
import report from '../../../scripts/_import-report.json';

export const runtime = 'edge';
// Never prerender or cache: the whole point is that it is evaluated per request.
export const dynamic = 'force-dynamic';

type NeedsPhoto = {
  brand: string;
  model: string;
  reference: string;
  priceUsd: number;
  expected_photo: string;
};

type Renamed = {
  brand: string;
  reference: string;
  was_model: string;
  now_model: string;
  priceUsd: number;
};

export default async function AdminPage() {
  const email = await getAdminEmail(await headers());

  if (!email) {
    return (
      <main className="min-h-screen bg-navy flex items-center justify-center px-6">
        <div className="text-center">
          <p className="text-2xs text-gold tracking-ultra uppercase mb-4">
            Panama Treasures
          </p>
          <h1 className="font-display text-3xl text-offwhite font-light mb-3">
            Not signed in
          </h1>
          <p className="text-offwhite/50 text-sm max-w-sm leading-relaxed">
            This page is reachable only through panamatreasures.com, after signing
            in with the authorised address.
          </p>
        </div>
      </main>
    );
  }

  const needsPhoto = (report.needs_photo ?? []) as NeedsPhoto[];
  const renamed = (report.renamed ?? []) as Renamed[];
  const needsPhotoValue = report.needs_photo_value_usd ?? 0;

  return (
    <main className="min-h-screen bg-navy px-6 py-16">
      <div className="max-w-5xl mx-auto">
        <header className="flex flex-wrap items-baseline justify-between gap-4 pb-8 border-b border-gold/10">
          <div>
            <p className="text-2xs text-gold tracking-ultra uppercase">
              Panama Treasures · Admin
            </p>
            <h1 className="font-display text-4xl text-offwhite font-light mt-3">
              Catalog
            </h1>
          </div>
          <p className="text-xs text-offwhite/40">{email}</p>
        </header>

        <section className="grid grid-cols-2 md:grid-cols-3 gap-px bg-gold/10 border border-gold/10 mt-10">
          <div className="bg-navy-mid p-5">
            <p className="text-2xs text-offwhite/40 tracking-wide-lg uppercase">
              Live watches
            </p>
            <p className="font-display text-4xl text-offwhite mt-2">
              {report.built ?? 0}
            </p>
          </div>
          <div className="bg-navy-mid p-5">
            <p className="text-2xs text-offwhite/40 tracking-wide-lg uppercase">
              Awaiting a photo
            </p>
            <p className="font-display text-4xl text-gold mt-2">
              {needsPhoto.length}
            </p>
            <p className="text-xs text-offwhite/40 mt-1">
              ${needsPhotoValue.toLocaleString()} not listed
            </p>
          </div>
          <div className="bg-navy-mid p-5">
            <p className="text-2xs text-offwhite/40 tracking-wide-lg uppercase">
              Renames to confirm
            </p>
            <p className="font-display text-4xl text-offwhite mt-2">
              {renamed.length}
            </p>
          </div>
        </section>

        {needsPhoto.length > 0 && (
          <section className="mt-12">
            <h2 className="font-display text-2xl text-offwhite mb-2">
              In the catalog, not on the site
            </h2>
            <p className="text-offwhite/50 text-sm mb-5 max-w-2xl leading-relaxed">
              These are priced and in stock but have no photo, so they are held back
              rather than published without one. Drop a file at the path shown and
              the next import publishes them.
            </p>
            <div className="border border-gold/10 divide-y divide-gold/5">
              {needsPhoto.map((w) => (
                <div
                  key={w.expected_photo}
                  className="flex flex-wrap items-baseline gap-x-4 gap-y-1 p-4 bg-navy-mid"
                >
                  <span className="text-2xs text-offwhite/40 tracking-wide-lg uppercase w-28">
                    {w.brand}
                  </span>
                  <span className="text-offwhite text-sm flex-1 min-w-[10rem]">
                    {w.model}
                  </span>
                  <span className="text-offwhite/40 text-xs font-mono">
                    {w.reference || 'no ref'}
                  </span>
                  <span className="text-gold text-sm tabular-nums w-24 text-right">
                    ${w.priceUsd.toLocaleString()}
                  </span>
                  <span className="text-offwhite/30 text-[11px] font-mono w-full break-all">
                    {w.expected_photo}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}

        {renamed.length > 0 && (
          <section className="mt-12">
            <h2 className="font-display text-2xl text-offwhite mb-2">
              Same reference, different name
            </h2>
            <p className="text-offwhite/50 text-sm mb-5 max-w-2xl leading-relaxed">
              The photo was carried across, but check these are renames rather than
              two different watches sharing a reference.
            </p>
            <div className="border border-gold/10 divide-y divide-gold/5">
              {renamed.map((r) => (
                <div key={r.reference + r.now_model} className="p-4 bg-navy-mid">
                  <div className="flex flex-wrap items-baseline gap-x-4">
                    <span className="text-2xs text-offwhite/40 tracking-wide-lg uppercase w-28">
                      {r.brand}
                    </span>
                    <span className="text-offwhite/40 text-xs font-mono flex-1">
                      {r.reference || 'no ref'}
                    </span>
                    <span className="text-gold text-sm tabular-nums">
                      ${r.priceUsd.toLocaleString()}
                    </span>
                  </div>
                  <p className="text-sm text-offwhite/70 mt-2 pl-0 md:pl-32">
                    <span className="line-through text-offwhite/35">
                      {r.was_model}
                    </span>
                    <span className="text-gold/60 px-2">→</span>
                    {r.now_model}
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
