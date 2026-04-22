'use client';
import React, { useState, useEffect, Suspense } from 'react';
import { createPortal } from 'react-dom';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { LanguageProvider, useLanguage } from '@/context/LanguageContext';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import WhatsAppFloat from '@/components/WhatsAppFloat';
import CookieBanner from '@/components/CookieBanner';
import WatchCard from '@/components/WatchCard';
import AppImage from '@/components/ui/AppImage';
import { watches, getWatchBySlug, getRelatedWatches, formatPrice } from '@/data/watches';


function ProductDetailContent() {
  const { t, lang } = useLanguage();
  const searchParams = useSearchParams();
  const slug = searchParams.get('slug') || watches[0].slug;
  const watch = getWatchBySlug(slug) || watches[0];
  const related = getRelatedWatches(watch, 3);

  const [activeImage, setActiveImage] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    setActiveImage(0);
  }, [slug]);

  useEffect(() => {
    if (!lightboxOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setLightboxOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [lightboxOpen]);

  const waMsg = encodeURIComponent(
    `Hola, me interesa el ${watch.brand} ${watch.model} Ref. ${watch.reference} (${formatPrice(watch.priceUsd)}). ¿Podría darme más información?`
  );

  const conditionLabel = watch.condition
    ? { Mint: t('Mint', 'Mint'), Excellent: t('Excelente', 'Excellent'), Good: t('Bueno', 'Good') }[watch.condition]
    : '';

  const conditionClass = watch.condition
    ? { Mint: 'badge-mint', Excellent: 'badge-excellent', Good: 'badge-good' }[watch.condition]
    : '';

  // Generate fallback description when client-provided copy is absent
  const boxTextEs = watch.hasBox ? 'Caja incluida' : 'Sin caja';
  const papersTextEs = watch.hasPapers ? 'papeles incluidos' : 'sin papeles';
  const boxTextEn = watch.hasBox ? 'Box included' : 'No box';
  const papersTextEn = watch.hasPapers ? 'papers included' : 'no papers';
  const generatedEs = `Pieza disponible en boutique. ${watch.brand} ${watch.model} referencia ${watch.reference}, caja de ${watch.caseSizeMm}mm, movimiento ${watch.movement.toLowerCase()}. ${boxTextEs}, ${papersTextEs}. Visítenos en Ciudad de Panamá o contáctenos por WhatsApp.`;
  const generatedEn = `Available at our boutique. ${watch.brand} ${watch.model} ref. ${watch.reference}, ${watch.caseSizeMm}mm case, ${watch.movement.toLowerCase()} movement. ${boxTextEn}, ${papersTextEn}. Visit us in Panama City or contact us on WhatsApp.`;

  const descriptionEs = watch.descriptionEs || generatedEs;
  const descriptionEn = watch.descriptionEn || generatedEn;

  // JSON-LD Product schema
  const productSchema = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: `${watch.brand} ${watch.model} ${watch.reference}`,
    brand: { '@type': 'Brand', name: watch.brand },
    model: watch.model,
    mpn: watch.reference,
    description: descriptionEn,
    image: watch.images.map(img =>
      img.startsWith('http') ? img : `https://panamatreasures.com${img}`
    ),
    sku: watch.id,
    itemCondition: 'https://schema.org/UsedCondition',
    category: 'Luxury Watches',
    additionalProperty: [
      { '@type': 'PropertyValue', name: 'Movement', value: watch.movement },
      { '@type': 'PropertyValue', name: 'Case Size', value: `${watch.caseSizeMm}mm`, unitCode: 'MMT' },
      { '@type': 'PropertyValue', name: 'Reference', value: watch.reference },
      { '@type': 'PropertyValue', name: 'Box', value: watch.hasBox ? 'Included' : 'Not included' },
      { '@type': 'PropertyValue', name: 'Papers', value: watch.hasPapers ? 'Included' : 'Not included' },
      ...(watch.year ? [{ '@type': 'PropertyValue', name: 'Year', value: watch.year.toString() }] : []),
      ...(watch.condition ? [{ '@type': 'PropertyValue', name: 'Condition', value: watch.condition }] : []),
      ...(watch.category ? [{ '@type': 'PropertyValue', name: 'Category', value: watch.category }] : []),
    ],
    offers: {
      '@type': 'Offer',
      price: watch.priceUsd.toFixed(2),
      priceCurrency: 'USD',
      availability: watch.status === 'Available' ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      itemCondition: 'https://schema.org/UsedCondition',
      url: `https://panamatreasures.com/product-detail?slug=${watch.slug}`,
      seller: { '@type': 'Organization', '@id': 'https://panamatreasures.com/#organization', name: 'Panama Treasures' },
      areaServed: 'Worldwide',
    },
  };

  const breadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://panamatreasures.com/' },
      { '@type': 'ListItem', position: 2, name: 'Collection', item: 'https://panamatreasures.com/collection' },
      { '@type': 'ListItem', position: 3, name: `${watch.brand} ${watch.model}`, item: `https://panamatreasures.com/product-detail?slug=${watch.slug}` },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(productSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }}
      />

      <div className="page-enter min-h-screen bg-navy">
        <Header />

        {/* Breadcrumb */}
        <div className="pt-28 pb-4 px-6 bg-navy-mid border-b border-gold/10">
          <div className="max-w-7xl mx-auto flex items-center gap-2 text-2xs text-offwhite/50 tracking-wide uppercase">
            <Link href="/" className="hover:text-gold transition-colors">
              {t('Inicio', 'Home')}
            </Link>
            <span>/</span>
            <Link href="/collection" className="hover:text-gold transition-colors">
              {t('Colección', 'Collection')}
            </Link>
            <span>/</span>
            <span className="text-offwhite/90">{watch.brand} {watch.model}</span>
          </div>
        </div>

        {/* Product layout */}
        <div className="max-w-7xl mx-auto px-6 py-12">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-start">

            {/* Left: Gallery */}
            <div className="lg:sticky lg:top-24">
              {/* Main image — compact on mobile, tap to enlarge */}
              <div
                className="gallery-zoom relative overflow-hidden bg-navy-light mb-4 cursor-zoom-in aspect-square lg:aspect-square max-h-[50vh] lg:max-h-none"
                onClick={() => setLightboxOpen(true)}
              >
                <AppImage
                  src={watch.images[activeImage]}
                  alt={`${watch.brand} ${watch.model} ${watch.reference} — view ${activeImage + 1}`}
                  fill
                  priority
                  sizes="(max-width: 1024px) 100vw, 50vw"
                  className="object-cover"
                />
                {/* Condition badge — only if known */}
                {watch.condition && (
                  <span className={`absolute top-4 left-4 text-2xs px-2 py-1 font-semibold tracking-wide rounded-sm ${conditionClass}`}>
                    {conditionLabel}
                  </span>
                )}
                {/* Tap to enlarge hint — mobile only */}
                <span className="absolute bottom-3 right-3 lg:hidden bg-navy/70 backdrop-blur-sm text-offwhite/60 text-2xs tracking-wide uppercase px-2 py-1 flex items-center gap-1">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="15 3 21 3 21 9" /><polyline points="9 21 3 21 3 15" /><line x1="21" y1="3" x2="14" y2="10" /><line x1="3" y1="21" x2="10" y2="14" />
                  </svg>
                  {t('Ampliar', 'Enlarge')}
                </span>
              </div>

              {/* Thumbnail strip — tap to select + enlarge */}
              <div className="flex gap-3">
                {watch.images.map((img, i) => (
                  <button
                    key={i}
                    onClick={() => { setActiveImage(i); setLightboxOpen(true); }}
                    aria-label={t(`Ampliar imagen ${i + 1}`, `Enlarge image ${i + 1}`)}
                    className={`relative overflow-hidden flex-1 aspect-square border-2 transition-all duration-300 cursor-zoom-in ${
                      activeImage === i ? 'border-gold' : 'border-transparent opacity-60 hover:opacity-100'
                    }`}
                  >
                    <AppImage
                      src={img}
                      alt={`${watch.brand} ${watch.model} view ${i + 1}`}
                      fill
                      sizes="15vw"
                      className="object-cover"
                    />
                  </button>
                ))}
              </div>

              {/* Lightbox overlay — portaled to body so ancestor transforms don't trap it */}
              {lightboxOpen && mounted && createPortal(
                <div
                  className="fixed inset-0 z-[100] bg-navy/95 flex items-center justify-center p-2 sm:p-6"
                  onClick={() => setLightboxOpen(false)}
                  role="dialog"
                  aria-modal="true"
                >
                  <button
                    className="absolute top-4 right-4 sm:top-6 sm:right-6 z-10 text-offwhite/80 hover:text-offwhite transition-colors bg-navy/70 rounded-full p-2"
                    onClick={() => setLightboxOpen(false)}
                    aria-label={t('Cerrar', 'Close')}
                  >
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                      <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                    </svg>
                  </button>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={watch.images[activeImage]}
                    alt={`${watch.brand} ${watch.model} ${watch.reference} — fullscreen`}
                    className="max-w-[96vw] max-h-[94vh] w-auto h-auto object-contain"
                    onClick={(e) => e.stopPropagation()}
                  />
                </div>,
                document.body
              )}
            </div>

            {/* Right: Product info */}
            <div>
              {/* Brand + Model H1 */}
              <div className="mb-6">
                <p className="text-2xs text-gold tracking-ultra uppercase mb-2">{watch.brand}</p>
                <h1 className="font-display text-4xl md:text-5xl text-offwhite leading-tight mb-1">
                  {watch.model}
                </h1>
                <p className="text-offwhite/50 text-sm">
                  {t('Referencia', 'Reference')} {watch.reference}
                </p>
              </div>

              {/* Price */}
              <div className="mb-8 pb-8 border-b border-gold/10">
                <p className="font-display text-4xl text-offwhite">{formatPrice(watch.priceUsd)}</p>
                <p className="text-2xs text-offwhite/50 tracking-wide mt-1">
                  {t('Impuestos no incluidos', 'Taxes not included')}
                </p>
              </div>

              {/* Specs */}
              <div className="mb-8">
                <p className="text-2xs text-gold tracking-ultra uppercase mb-4">
                  {t('Especificaciones', 'Specifications')}
                </p>
                <div className="space-y-0">
                  {[
                    { label: t('Marca', 'Brand'), value: watch.brand },
                    { label: t('Modelo', 'Model'), value: watch.model },
                    { label: t('Referencia', 'Reference'), value: watch.reference },
                    watch.year ? { label: t('Año', 'Year'), value: watch.year.toString() } : null,
                    { label: t('Movimiento', 'Movement'), value: watch.movement },
                    { label: t('Caja', 'Case size'), value: `${watch.caseSizeMm}mm` },
                    watch.condition ? { label: t('Estado', 'Condition'), value: conditionLabel } : null,
                    watch.category ? { label: t('Categoría', 'Category'), value: watch.category } : null,
                    { label: t('Caja original', 'Original box'), value: watch.hasBox ? t('Sí', 'Yes') : t('No', 'No') },
                    { label: t('Papeles', 'Papers'), value: watch.hasPapers ? t('Sí', 'Yes') : t('No', 'No') },
                  ].filter((spec): spec is { label: string; value: string } => spec !== null).map((spec, i) => (
                    <div key={i} className="spec-row">
                      <span className="spec-label">{spec.label}</span>
                      <span className="text-offwhite/90 text-sm font-medium">{spec.value}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Description */}
              <div className="mb-8">
                <div className="flex items-center justify-between mb-4">
                  <p className="text-2xs text-gold tracking-ultra uppercase">
                    {t('Descripción', 'Description')}
                  </p>
                </div>
                <p className="text-offwhite/60 text-sm leading-relaxed">
                  {lang === 'es' ? descriptionEs : descriptionEn}
                </p>
              </div>

              {/* Trust signals strip */}
              <div className="bg-white/5 border border-gold/10 p-5 mb-8 space-y-3">
                <div className="flex items-center gap-3">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" className="text-gold/80 flex-shrink-0">
                    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /><polyline points="9 12 11 14 15 10" />
                  </svg>
                  <span className="text-2xs text-offwhite/90 tracking-wide uppercase">{t('Verificado por Panama Treasures', 'Verified by Panama Treasures')}</span>
                </div>
                <div className="flex items-center gap-3">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" className="text-gold/80 flex-shrink-0">
                    <path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z" /><polyline points="9 22 9 12 15 12 15 22" />
                  </svg>
                  <span className="text-2xs text-offwhite/90 tracking-wide uppercase">{t('Tienda física en Ciudad de Panamá', 'Physical store in Panama City')}</span>
                </div>
              </div>

              {/* CTA buttons */}
              <div className="space-y-3 mb-6">
                <a
                  href={`https://wa.me/50767313004?text=${waMsg}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-primary w-full text-center block"
                >
                  {t('Consultar por WhatsApp', 'Inquire via WhatsApp')}
                </a>
                <Link
                  href="/about#contact"
                  className="text-center block text-2xs text-offwhite/50 tracking-wide uppercase hover:text-gold transition-colors py-2"
                >
                  {t('Visitar la tienda', 'Visit the store')}
                </Link>
              </div>
            </div>
          </div>
        </div>

        {/* Mobile sticky CTA */}
        <div className="sticky-cta md:hidden flex gap-3">
          <a
            href={`https://wa.me/50767313004?text=${waMsg}`}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-primary flex-1 py-3 text-center text-xs"
          >
            WhatsApp
          </a>
        </div>

        {/* Related watches */}
        {related.length > 0 && (
          <section className="py-20 px-6 bg-navy-mid border-t border-gold/10">
            <div className="max-w-7xl mx-auto">
              <div className="flex items-center gap-4 mb-12">
                <div className="gold-line" />
                <h2 className="font-display text-3xl text-offwhite">
                  {t('También podría interesarle', 'You might also like')}
                </h2>
              </div>
              {/* Compact horizontal scroll on mobile, grid on desktop */}
              <div className="hidden sm:grid sm:grid-cols-2 lg:grid-cols-3 gap-8">
                {related.map(w => (
                  <WatchCard key={w.id} watch={w} />
                ))}
              </div>
              <div className="flex sm:hidden gap-4 overflow-x-auto pb-4 -mx-2 px-2 snap-x snap-mandatory">
                {related.map(w => (
                  <Link key={w.id} href={`/product-detail?slug=${w.slug}`} className="flex-shrink-0 w-36 snap-start">
                    <div className="relative overflow-hidden aspect-square bg-navy-light mb-2">
                      <AppImage
                        src={w.images[0]}
                        alt={`${w.brand} ${w.model}`}
                        fill
                        sizes="144px"
                        className="object-cover"
                      />
                    </div>
                    <p className="text-2xs text-offwhite/50 tracking-ultra uppercase">{w.brand}</p>
                    <p className="text-sm text-offwhite font-display leading-tight">{w.model}</p>
                    <p className="text-xs text-gold/70 mt-1">${w.priceUsd.toLocaleString()} USD</p>
                  </Link>
                ))}
              </div>
            </div>
          </section>
        )}

        <Footer />
        <WhatsAppFloat message={`Hola, me interesa el ${watch.brand} ${watch.model} Ref. ${watch.reference}`} />
        <CookieBanner />
      </div>
    </>
  );
}

function ProductDetailKeyed() {
  // Force a full remount whenever the slug changes so no stale state
  // (activeImage, derived watch object, JSON-LD) carries across products.
  const searchParams = useSearchParams();
  const slug = searchParams.get('slug') || watches[0].slug;
  return <ProductDetailContent key={slug} />;
}

function ProductDetailWithSuspense() {
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-navy flex items-center justify-center">
        <div className="text-center">
          <div className="w-8 h-8 border border-gold border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <p className="text-2xs text-offwhite/50 tracking-wide uppercase">Loading</p>
        </div>
      </div>
    }>
      <ProductDetailKeyed />
    </Suspense>
  );
}

export default function ProductDetail() {
  return (
    <LanguageProvider>
      <ProductDetailWithSuspense />
    </LanguageProvider>
  );
}