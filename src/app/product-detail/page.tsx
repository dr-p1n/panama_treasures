'use client';
import React, { useState, useEffect, Suspense } from 'react';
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

function ConsentModal({ onAccept, onCancel, t }: { onAccept: () => void; onCancel: () => void; t: (es: string, en: string) => string }) {
  return (
    <div className="modal-overlay" onClick={onCancel}>
      <div
        className="bg-white max-w-md w-full p-8"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 mb-6">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-gold flex-shrink-0">
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
          </svg>
          <h3 className="font-display text-xl text-navy">
            {t('Compra segura', 'Secure purchase')}
          </h3>
        </div>
        <p className="text-charcoal-muted text-sm leading-relaxed mb-6">
          {t(
            'Al continuar, acepta la Política de Privacidad de Panama Treasures y autoriza el procesamiento de sus datos personales para completar esta compra a través de Stripe.',
            'By continuing, you accept Panama Treasures\'s Privacy Policy and authorize the processing of your personal data to complete this purchase through Stripe.'
          )}
        </p>
        <p className="text-2xs text-charcoal-muted mb-8">
          {t(
            'Será redirigido a la plataforma de pago seguro de Stripe. Panama Treasures no almacena datos de tarjeta.',
            'You will be redirected to Stripe\'s secure payment platform. Panama Treasures does not store card data.'
          )}
        </p>
        <div className="flex gap-3">
          <button onClick={onAccept} className="btn-primary flex-1">
            {t('Continuar al pago', 'Continue to payment')}
          </button>
          <button onClick={onCancel} className="btn-outline flex-1">
            {t('Cancelar', 'Cancel')}
          </button>
        </div>
        <p className="text-center mt-4">
          <a href="/privacy-policy" className="text-2xs text-gold underline underline-offset-2 hover:opacity-80">
            {t('Política de Privacidad', 'Privacy Policy')}
          </a>
        </p>
      </div>
    </div>
  );
}

function ProductDetailContent() {
  const { t, lang } = useLanguage();
  const searchParams = useSearchParams();
  const slug = searchParams.get('slug') || watches[0].slug;
  const watch = getWatchBySlug(slug) || watches[0];
  const related = getRelatedWatches(watch, 3);

  const [activeImage, setActiveImage] = useState(0);
  const [showConsent, setShowConsent] = useState(false);

  useEffect(() => {
    setActiveImage(0);
  }, [slug]);

  const handlePurchase = () => setShowConsent(true);
  const handleConsentAccept = () => {
    setShowConsent(false);
    window.open(watch.stripePaymentLink, '_blank', 'noopener,noreferrer');
  };

  const waMsg = encodeURIComponent(
    `Hola, me interesa el ${watch.brand} ${watch.model} Ref. ${watch.reference} (${formatPrice(watch.priceUsd)}). ¿Podría darme más información?`
  );

  const conditionLabel = {
    Mint: t('Mint', 'Mint'),
    Excellent: t('Excelente', 'Excellent'),
    Good: t('Bueno', 'Good'),
  }[watch.condition];

  const conditionClass = {
    Mint: 'badge-mint',
    Excellent: 'badge-excellent',
    Good: 'badge-good',
  }[watch.condition];

  // JSON-LD Product schema
  const productSchema = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: `${watch.brand} ${watch.model} ${watch.reference}`,
    brand: { '@type': 'Brand', name: watch.brand },
    model: watch.model,
    description: watch.descriptionEn,
    image: watch.images,
    sku: watch.id,
    itemCondition: 'https://schema.org/UsedCondition',
    offers: {
      '@type': 'Offer',
      price: watch.priceUsd.toFixed(2),
      priceCurrency: 'USD',
      availability: watch.status === 'Available' ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      url: `https://panamatreasure.com/product/${watch.slug}`,
      seller: { '@type': 'Organization', name: 'Panama Treasures' },
    },
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(productSchema) }}
      />

      {showConsent && (
        <ConsentModal
          onAccept={handleConsentAccept}
          onCancel={() => setShowConsent(false)}
          t={t}
        />
      )}

      <div className="page-enter min-h-screen bg-offwhite">
        <Header />

        {/* Breadcrumb */}
        <div className="pt-28 pb-4 px-6 bg-white border-b border-offwhite-dark">
          <div className="max-w-7xl mx-auto flex items-center gap-2 text-2xs text-charcoal-muted tracking-wide uppercase">
            <Link href="/homepage" className="hover:text-gold transition-colors">
              {t('Inicio', 'Home')}
            </Link>
            <span>/</span>
            <Link href="/collection" className="hover:text-gold transition-colors">
              {t('Colección', 'Collection')}
            </Link>
            <span>/</span>
            <span className="text-charcoal">{watch.brand} {watch.model}</span>
          </div>
        </div>

        {/* Product layout */}
        <div className="max-w-7xl mx-auto px-6 py-12">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-start">

            {/* Left: Gallery */}
            <div className="sticky top-24">
              {/* Main image */}
              <div className="gallery-zoom relative overflow-hidden bg-offwhite-dark mb-4" style={{ aspectRatio: '1/1' }}>
                <AppImage
                  src={watch.images[activeImage]}
                  alt={`${watch.brand} ${watch.model} ${watch.reference} — view ${activeImage + 1}`}
                  fill
                  priority
                  sizes="(max-width: 1024px) 100vw, 50vw"
                  className="object-cover"
                />
                {/* Condition badge */}
                <span className={`absolute top-4 left-4 text-2xs px-2 py-1 font-semibold tracking-wide rounded-sm ${conditionClass}`}>
                  {conditionLabel}
                </span>
              </div>

              {/* Thumbnail strip */}
              <div className="flex gap-3">
                {watch.images.map((img, i) => (
                  <button
                    key={i}
                    onClick={() => setActiveImage(i)}
                    className={`relative overflow-hidden flex-1 aspect-square border-2 transition-all duration-300 ${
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
            </div>

            {/* Right: Product info */}
            <div>
              {/* Brand + Model H1 */}
              <div className="mb-6">
                <p className="text-2xs text-gold tracking-ultra uppercase mb-2">{watch.brand}</p>
                <h1 className="font-display text-4xl md:text-5xl text-navy leading-tight mb-1">
                  {watch.model}
                </h1>
                <p className="text-charcoal-muted text-sm">
                  {t('Referencia', 'Reference')} {watch.reference}
                </p>
              </div>

              {/* Price */}
              <div className="mb-8 pb-8 border-b border-offwhite-dark">
                <p className="font-display text-4xl text-navy">{formatPrice(watch.priceUsd)}</p>
                <p className="text-2xs text-charcoal-muted tracking-wide mt-1">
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
                    { label: t('Año', 'Year'), value: watch.year.toString() },
                    { label: t('Movimiento', 'Movement'), value: watch.movement },
                    { label: t('Caja', 'Case size'), value: `${watch.caseSizeMm}mm` },
                    { label: t('Estado', 'Condition'), value: conditionLabel },
                    { label: t('Categoría', 'Category'), value: watch.category },
                  ].map((spec, i) => (
                    <div key={i} className="spec-row">
                      <span className="spec-label">{spec.label}</span>
                      <span className="text-charcoal text-sm font-medium">{spec.value}</span>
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
                <p className="text-charcoal-light text-sm leading-relaxed">
                  {lang === 'es' ? watch.descriptionEs : watch.descriptionEn}
                </p>
              </div>

              {/* Trust signals strip */}
              <div className="bg-navy/5 border border-navy/10 p-5 mb-8 space-y-3">
                {[
                  { icon: '🛡️', text: t('Autenticado por Panama Treasures', 'Authenticated by Panama Treasures') },
                  { icon: '🏪', text: t('Tienda física en Ciudad de Panamá', 'Physical store in Panama City') },
                  { icon: '🔒', text: t('Compra segura con Stripe', 'Secure purchase with Stripe') },
                ].map((item, i) => (
                  <div key={i} className="flex items-center gap-3">
                    <span className="text-base">{item.icon}</span>
                    <span className="text-2xs text-charcoal tracking-wide uppercase">{item.text}</span>
                  </div>
                ))}
              </div>

              {/* CTA buttons */}
              <div className="space-y-3 mb-6">
                <button
                  onClick={handlePurchase}
                  className="btn-primary w-full text-center"
                >
                  {t('Comprar con seguridad', 'Purchase Securely')}
                </button>
                <a
                  href={`https://wa.me/50768000000?text=${waMsg}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-outline w-full text-center block"
                >
                  {t('Consultar por WhatsApp', 'Inquire via WhatsApp')}
                </a>
                <Link
                  href="/about#contact"
                  className="text-center block text-2xs text-charcoal-muted tracking-wide uppercase hover:text-gold transition-colors py-2"
                >
                  {t('Visitar la tienda', 'Visit the store')}
                </Link>
              </div>
            </div>
          </div>
        </div>

        {/* Mobile sticky CTA */}
        <div className="sticky-cta md:hidden flex gap-3">
          <button onClick={handlePurchase} className="btn-primary flex-1 py-3 text-center text-xs">
            {t('Comprar', 'Purchase')}
          </button>
          <a
            href={`https://wa.me/50768000000?text=${waMsg}`}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-outline flex-1 py-3 text-center text-xs"
          >
            WhatsApp
          </a>
        </div>

        {/* Related watches */}
        {related.length > 0 && (
          <section className="py-20 px-6 bg-white border-t border-offwhite-dark">
            <div className="max-w-7xl mx-auto">
              <div className="flex items-center gap-4 mb-12">
                <div className="gold-line" />
                <h2 className="font-display text-3xl text-navy">
                  {t('También podría interesarle', 'You might also like')}
                </h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
                {related.map(w => (
                  <WatchCard key={w.id} watch={w} />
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

function ProductDetailWithSuspense() {
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-offwhite flex items-center justify-center">
        <div className="text-center">
          <div className="w-8 h-8 border border-gold border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <p className="text-2xs text-charcoal-muted tracking-wide uppercase">Loading</p>
        </div>
      </div>
    }>
      <ProductDetailContent />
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