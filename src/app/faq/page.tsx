import type { Metadata } from 'next';
import { FAQS } from '@/data/faqs';
import { SITE_URL, webPage } from '@/lib/schema';
import FaqClient from './FaqClient';

const TITLE = 'Preguntas Frecuentes — Panama Treasures, Ciudad de Panamá';
const DESCRIPTION =
  'Horario, ubicación en Vía Belisario Porras, autenticidad, devoluciones, envíos y formas de pago. Panama Treasures, Ciudad de Panamá.';

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: '/faq' },
  openGraph: { title: TITLE, description: DESCRIPTION, url: '/faq', type: 'website' },
  twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION },
};

const BREADCRUMB_ID = `${SITE_URL}/faq#breadcrumb`;

const breadcrumbSchema = {
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  '@id': BREADCRUMB_ID,
  itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
    { '@type': 'ListItem', position: 2, name: 'FAQ', item: `${SITE_URL}/faq` },
  ],
};

// The FAQPage *is* this page's entity, so it carries the webPage() fields as
// well as the questions. The answers here are the English ones, which is what
// a crawler sees in the server-rendered HTML.
const faqSchema = {
  '@context': 'https://schema.org',
  ...webPage({
    path: '/faq',
    name: TITLE,
    description: DESCRIPTION,
    type: 'FAQPage',
    breadcrumbId: BREADCRUMB_ID,
    speakable: ['h1', '.faq-question'],
  }),
  mainEntity: FAQS.map((faq) => ({
    '@type': 'Question',
    name: faq.questionEn,
    acceptedAnswer: { '@type': 'Answer', text: faq.answerEn },
  })),
};

export default function Page() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }}
      />
      <FaqClient />
    </>
  );
}
