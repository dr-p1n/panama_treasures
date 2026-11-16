// Seasonal campaign pages. The data is src/data/campaigns.json, which the publish job writes from D1 (`ready`
// campaigns only; scripts/export-campaigns-from-d1.mjs). Do not hand-edit the JSON: the next publish replaces it.
// This file only gives it a type and two lookups. It imports nothing but the JSON, so the registration route
// (edge) does not pull the whole watch catalog into its bundle.
import raw from './campaigns.json';

export interface CampaignForm {
  headingEs: string;
  headingEn: string;
  buttonEs: string;
  buttonEn: string;
  thanksEs: string;
  thanksEn: string;
  askEmail: boolean;
  askMessage: boolean;
}

export interface CampaignPiece {
  id: string;
  /** The campaign price; null means "the catalog price". */
  priceUsd: number | null;
  /** A previous price, shown only when the shop entered a real one. */
  wasPriceUsd: number | null;
}

export interface Campaign {
  id: string;
  slug: string;
  titleEs: string;
  titleEn: string;
  subtitleEs: string;
  subtitleEn: string;
  introEs: string[];
  introEn: string[];
  termsEs: string[];
  termsEn: string[];
  ctaLabelEs: string;
  ctaLabelEn: string;
  ctaMessageEs: string;
  ctaMessageEn: string;
  heroImage: string;
  startsAt: number | null;
  endsAt: number | null;
  form: CampaignForm | null;
  pieces: CampaignPiece[];
}

export const campaigns = raw as unknown as Campaign[];

export const getCampaignBySlug = (slug: string): Campaign | undefined => campaigns.find((c) => c.slug === slug);
