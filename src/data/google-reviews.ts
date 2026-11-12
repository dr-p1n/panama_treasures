// Google Business listing summary + the three newest written 5-star reviews.
// Data lives in google-reviews.json, refreshed weekly by
// .github/workflows/google-reviews.yml (scripts/fetch-google-reviews.mjs, Places
// API). Display only: never emit these as Review/AggregateRating markup
// (Google disallows a business marking up reviews of itself, and
// scripts/validate-jsonld.py fails the build if it appears).
import data from './google-reviews.json';

export interface GoogleReview {
  name: string;
  stars: number;
  /** Language the reviewer wrote in (BCP-47 primary subtag, e.g. 'es'). */
  originalLanguage: string;
  es: string;
  en: string;
}

export const GOOGLE_RATING: string = data.rating.toFixed(1);
export const GOOGLE_REVIEW_COUNT: number = data.reviewCount;
export const GOOGLE_REVIEWS_URL = 'https://share.google/rDS0vx1t6VhPrlMOM';
export const googleReviews: GoogleReview[] = data.reviews;
