'use client';
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { LanguageProvider, useLanguage } from '@/context/LanguageContext';
import { JewelryCompareProvider, MAX_JEWELRY_COMPARE, jewelryCompareHref, useJewelryCompare } from '@/context/JewelryCompareContext';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import CookieBanner from '@/components/CookieBanner';
import { JewelryPhoto } from '@/components/JewelryCard';
import { listedJewelry, getJewelBySlug } from '@/data/jewelry';
import { formatPrice } from '@/data/watches';
import { trackedWhatsAppHref } from '@/lib/tracking';
import { CATEGORY_ONE, jewelryTitle, type JewelryPiece } from '@/lib/jewelry-catalog';

/** Slugs in the address bar (?p=a,b,c): only listed pieces, no repeats, at most four. */
export const parseSlugs = (search: string): string[] =>
  Array.from(new Set((new URLSearchParams(search).get('p') || '').split(',').map((s) => s.trim()).filter((s) => s && listedJewelry.some((p) => p.slug === s)))).slice(0, MAX_JEWELRY_COMPARE);

function Content() {
  const { t, lang } = useLanguage();
  const { slugs, replaceAll, remove, loaded } = useJewelryCompare();
  const [copied, setCopied] = useState(false);
  const [adopted, setAdopted] = useState(false);

  // A link with ?p= takes over the stored selection once, after the stored one has loaded (or the load would overwrite it).
  useEffect(() => {
    if (!loaded || adopted) return;
    const fromUrl = parseSlugs(window.location.search);
    if (fromUrl.length) replaceAll(fromUrl);
    setAdopted(true);
  }, [loaded, adopted, replaceAll]);

  // Keep the address bar equal to the selection, so the page is always shareable.
  useEffect(() => {
    if (!adopted) return;
    try { window.history.replaceState(null, '', jewelryCompareHref(slugs)); } catch { /* the preview may forbid it */ }
  }, [slugs, adopted]);

  const pieces = slugs.map((s) => getJewelBySlug(s)).filter((p): p is JewelryPiece => Boolean(p));

  const rows: { label: string; value: (p: JewelryPiece) => string }[] = [
    { label: t('Tipo', 'Type'), value: (p) => CATEGORY_ONE[lang][p.category] },
    { label: t('Referencia', 'Reference'), value: (p) => p.reference || '—' },
    { label: t('Material', 'Material'), value: (p) => p.material || '—' },
    { label: t('Peso', 'Weight'), value: (p) => (p.weightG ? `${p.weightG} g` : '—') },
    { label: t('Piedras', 'Stones'), value: (p) => p.stones || '—' },
    { label: t('Certificado', 'Certificate'), value: (p) => (p.hasCertificate ? t('Sí', 'Yes') : 'No') },
    { label: t('Estuche', 'Box'), value: (p) => (p.hasBox ? t('Sí', 'Yes') : 'No') },
  ];

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${jewelryCompareHref(slugs)}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch { /* clipboard blocked: the address bar already holds the link */ }
  };

  return (
    <div className="page-enter min-h-screen bg-navy">
      <Header />
      <div className="max-w-7xl mx-auto px-6 pt-36 pb-24">
        <p className="text-2xs text-gold-dark tracking-ultra uppercase mb-4">{t('Joyas y gemas', 'Jewelry and gems')}</p>
        <h1 className="font-display text-4xl md:text-6xl text-offwhite font-light leading-tight">{t('Comparar piezas', 'Compare pieces')}</h1>
        <p className="text-offwhite/50 text-sm mt-4 max-w-xl">
          {t(`Hasta ${MAX_JEWELRY_COMPARE} piezas lado a lado. Elija piezas con «Comparar» en la galería.`, `Up to ${MAX_JEWELRY_COMPARE} pieces side by side. Pick pieces with “Compare” in the gallery.`)}
        </p>

        {!loaded || !adopted ? null : pieces.length === 0 ? (
          <div className="mt-12 border border-gold/20 px-6 py-10 max-w-2xl" role="status">
            <p className="text-offwhite/70">{t('Todavía no eligió ninguna pieza.', 'You have not picked any piece yet.')}</p>
            <Link href="/jewelry" className="btn-outline inline-block mt-6">{t('Ir a la galería', 'Go to the gallery')}</Link>
          </div>
        ) : (
          <>
            <div className="mt-10 overflow-x-auto">
              <table className="w-full min-w-[640px] border-collapse text-sm">
                <thead>
                  <tr>
                    <th className="w-40" />
                    {pieces.map((p) => (
                      <th key={p.id} className="align-top p-3 font-normal text-left">
                        <div className="relative aspect-square bg-navy-light overflow-hidden mb-3">
                          <JewelryPhoto piece={p} sizes="25vw" />
                        </div>
                        <Link href={`/jewelry/${p.slug}`} className="font-subhead text-lg text-offwhite hover:text-gold transition-colors">{jewelryTitle(p, lang)}</Link>
                        <p className="font-display text-xl text-gold mt-1">{formatPrice(p.priceUsd)}</p>
                        <button type="button" onClick={() => remove(p.slug)} className="text-2xs text-offwhite/50 tracking-wide uppercase hover:text-offwhite mt-2">{t('Quitar', 'Remove')}</button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.label} className="border-t border-gold/10">
                      <th scope="row" className="p-3 text-left font-normal text-offwhite/50">{r.label}</th>
                      {pieces.map((p) => (
                        <td key={p.id} className="p-3 text-offwhite">{r.value(p)}</td>
                      ))}
                    </tr>
                  ))}
                  <tr className="border-t border-gold/10">
                    <th scope="row" className="p-3" />
                    {pieces.map((p) => (
                      <td key={p.id} className="p-3">
                        <a
                          href={trackedWhatsAppHref({ itemId: p.id, itemSlug: p.slug, channel: 'jewelry-compare', message: `Hola, me interesa: ${jewelryTitle(p, 'es')}${p.reference ? ` Ref. ${p.reference}` : ''}` })}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-2xs text-gold tracking-wide-lg uppercase hover:text-offwhite transition-colors"
                        >
                          {t('Consultar', 'Inquire')}
                        </a>
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
            <div className="mt-8 flex flex-wrap gap-4">
              <button type="button" onClick={copy} className="btn-outline">{copied ? t('Enlace copiado', 'Link copied') : t('Copiar enlace para compartir', 'Copy link to share')}</button>
              <Link href="/jewelry" className="btn-outline inline-block">{t('Seguir viendo joyas', 'Keep browsing')}</Link>
            </div>
          </>
        )}
      </div>
      <Footer />
      <CookieBanner />
    </div>
  );
}

export default function JewelryCompareClient() {
  return (
    <LanguageProvider>
      <JewelryCompareProvider>
        <Content />
      </JewelryCompareProvider>
    </LanguageProvider>
  );
}
