// Campaign landing pages, pure: the phase, the fixed consent text, the validation of a registration and the
// handler that stores one. No imports on purpose, so `node --test` can run it without Next or a bundler
// (scripts/test-campaign-page.mjs) and the Pages route stays a thin wrapper.
//
// A registration is personal data. What is stored: the name, the WhatsApp number and, only when the campaign asks
// for them, an e-mail and a message. Never the IP address, the browser or anything the person did not type.

export type Phase = 'upcoming' | 'live' | 'ended';

/** upcoming | live | ended from the campaign's dates. No start means "already started"; no end means "never ends". */
export function phaseAt(c: { startsAt: number | null; endsAt: number | null }, now: number): Phase {
  if (c.startsAt != null && now < c.startsAt) return 'upcoming';
  if (c.endsAt != null && now >= c.endsAt) return 'ended';
  return 'live';
}

/** Time left until `targetMs`, split for a countdown. Never negative; `done` once the moment has come. */
export function countdownParts(targetMs: number, now: number): { days: number; hours: number; minutes: number; seconds: number; done: boolean } {
  const total = Math.max(0, Math.floor((targetMs - now) / 1000));
  return { days: Math.floor(total / 86400), hours: Math.floor((total % 86400) / 3600), minutes: Math.floor((total % 3600) / 60), seconds: total % 60, done: total === 0 };
}

/**
 * The price shown struck through next to a campaign price: the previous price the shop typed, otherwise the catalog price
 * itself (a real price, and it stays in step if the catalog changes). Null when there is no campaign price or it is not lower.
 */
export function originalPrice(p: { priceUsd: number | null; wasPriceUsd: number | null; catalogPriceUsd: number }): number | null {
  if (p.priceUsd == null) return null;
  // Only a real number counts as a previous price: anything else (a stray text such as "null" in the data) falls back to
  // the catalog price, so the struck-through original is never lost to a bad value.
  const was = typeof p.wasPriceUsd === 'number' && Number.isFinite(p.wasPriceUsd) ? p.wasPriceUsd : p.catalogPriceUsd;
  return was > p.priceUsd ? was : null;
}

/** How much lower `price` is than `was`, as a whole percent. */
export const percentOff = (was: number, price: number): number => (was > 0 && price < was ? Math.round((1 - price / was) * 100) : 0);

/**
 * The consent line next to the form. Fixed in code on purpose: nobody edits legal text from the admin. It follows the
 * privacy policy's basis ("consentimiento expreso del titular", Ley 81 de 2019) and its ARCO rights. Change the wording
 * only with the shop's say-so, and bump the version: each registration records which version the person accepted.
 */
export const CONSENT_VERSION = 'v2';
export const CONSENT_TEXT = {
  es: 'Acepto que Panama Treasures use mis datos para contactarme por WhatsApp sobre esta campaña y sobre sus próximas promociones, conforme a la Ley 81 de 2019. Puedo pedir que dejen de escribirme y ejercer mis derechos de acceso, rectificación, cancelación y oposición (ARCO) en cualquier momento.',
  en: 'I agree that Panama Treasures may use my details to contact me on WhatsApp about this campaign and its upcoming promotions, in line with Law 81 of 2019. I can ask them to stop writing to me and exercise my access, rectification, cancellation and opposition (ARCO) rights at any time.',
} as const;

/** At most this many new registrations per campaign in any 60 seconds; the rest are told to try again. */
export const RATE_PER_MINUTE = 20;
const MAX_BODY_BYTES = 8 * 1024;

export interface FormSettings {
  askEmail: boolean;
  askMessage: boolean;
}

export interface Registration {
  name: string;
  whatsapp: string;
  email: string;
  message: string;
  lang: 'es' | 'en';
}

const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;
const EMAIL = /^[^\s@<>"',;]{1,64}@[^\s@<>"',;]{1,190}\.[^\s@<>"',;]{2,}$/;

const clean = (v: unknown, max: number): string =>
  typeof v === 'string' ? v.replace(CONTROL, '').replace(/[ \t]+/g, ' ').trim().slice(0, max) : '';

/** Validate what a visitor typed. Returns the clean record, or { fields } with a code per bad field (never the value). */
export function parseRegistration(
  body: unknown,
  form: FormSettings,
): { ok: true; value: Registration } | { ok: false; fields: Record<string, string> } {
  const b = body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
  const fields: Record<string, string> = {};

  const name = clean(b.name, 100);
  if (name.length < 2) fields.name = 'invalid';

  // "+507 6000-0000", "(507) 6000 0000" and "50760000000" are the same number. Digits only are stored, as typed:
  // a number is never guessed or completed with a country code.
  const digits = typeof b.whatsapp === 'string' ? b.whatsapp.replace(/[\s().-]/g, '').replace(/^\+/, '') : '';
  if (!/^\d{8,15}$/.test(digits)) fields.whatsapp = 'invalid';

  let email = '';
  if (form.askEmail) {
    email = clean(b.email, 254);
    if (email && !EMAIL.test(email)) fields.email = 'invalid';
  }
  const message = form.askMessage ? clean(b.message, 1000) : '';

  if (b.consent !== true) fields.consent = 'required';
  const lang = b.lang === 'en' ? 'en' : 'es';

  if (Object.keys(fields).length) return { ok: false, fields };
  return { ok: true, value: { name, whatsapp: digits, email, message, lang } };
}

/** What the handler needs of D1 (and of a test double): prepare/bind/run/first. */
export interface Db {
  prepare(sql: string): {
    bind(...values: unknown[]): {
      run(): Promise<{ meta?: { changes?: number } }>;
      first<T = unknown>(): Promise<T | null>;
    };
  };
}

export interface CampaignForRegistration {
  id: string;
  slug: string;
  startsAt: number | null;
  endsAt: number | null;
  form: FormSettings | null;
}

export interface HandlerResult {
  status: number;
  body: { ok: boolean; error?: string; fields?: Record<string, string> };
}

const fail = (status: number, error: string, fields?: Record<string, string>): HandlerResult => ({ status, body: { ok: false, error, ...(fields ? { fields } : {}) } });
const ok: HandlerResult = { status: 200, body: { ok: true } };

export const bodyTooLarge = (text: string): boolean => text.length > MAX_BODY_BYTES;

/**
 * Store one registration. A repeat of the same WhatsApp number is a quiet success (it never reveals who has registered),
 * a filled honeypot is a quiet success that stores nothing, and the per-minute cap is part of the insert itself, so
 * two requests at once cannot both slip under it.
 */
export async function handleRegistration(args: {
  campaign: CampaignForRegistration | undefined;
  body: unknown;
  db: Db | undefined;
  now: number;
}): Promise<HandlerResult> {
  const { campaign, body, db, now } = args;
  if (!campaign || !campaign.form) return fail(404, 'not_found');
  if (phaseAt(campaign, now) === 'ended') return fail(410, 'closed');

  const raw = body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
  if (typeof raw.website === 'string' && raw.website.trim() !== '') return ok; // the field only a bot fills in

  const parsed = parseRegistration(body, campaign.form);
  if (!parsed.ok) return fail(400, 'invalid', parsed.fields);
  if (!db) return fail(503, 'unavailable');
  const r = parsed.value;

  try {
    const res = await db
      .prepare(
        `INSERT INTO campaign_registrations (campaign_id, name, whatsapp, email, message, lang, consent_at, consent_version, created_at)
         SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?
         WHERE (SELECT COUNT(*) FROM campaign_registrations WHERE campaign_id = ? AND created_at > ?) < ?
         ON CONFLICT(campaign_id, whatsapp) DO NOTHING`,
      )
      .bind(campaign.id, r.name, r.whatsapp, r.email, r.message, r.lang, now, CONSENT_VERSION, now, campaign.id, now - 60_000, RATE_PER_MINUTE)
      .run();
    if ((res.meta?.changes ?? 0) === 1) return ok;
    // Nothing inserted: either this person is already registered (fine, say nothing) or the minute's cap is full.
    const existing = await db
      .prepare(`SELECT 1 AS found FROM campaign_registrations WHERE campaign_id = ? AND whatsapp = ?`)
      .bind(campaign.id, r.whatsapp)
      .first<{ found: number }>();
    return existing ? ok : fail(429, 'rate_limited');
  } catch {
    return fail(503, 'unavailable'); // never echo a database error to a visitor
  }
}

/**
 * The campaign price of one piece while a campaign is live, for the catalog pages (cards and the piece page): the special
 * price and the original struck through next to it. Null when no live campaign lists the piece with a lower price, so the
 * catalog price shows alone. Decided in the browser from the dates, so nothing needs publishing when a campaign starts or ends.
 */
export interface OfferSource {
  slug: string;
  startsAt: number | null;
  endsAt: number | null;
  pieces: { id: string; priceUsd: number | null; wasPriceUsd: number | null }[];
}
export interface LiveOffer { priceUsd: number; originalUsd: number; slug: string }
export function liveOffer(list: OfferSource[], now: number, id: string, catalogPriceUsd: number): LiveOffer | null {
  const live = list.filter((c) => phaseAt(c, now) === 'live').sort((a, b) => (a.endsAt ?? Infinity) - (b.endsAt ?? Infinity));
  for (const c of live) {
    const piece = c.pieces.find((x) => x.id === id);
    if (!piece || typeof piece.priceUsd !== 'number') continue;
    const original = originalPrice({ priceUsd: piece.priceUsd, wasPriceUsd: piece.wasPriceUsd, catalogPriceUsd });
    if (original != null) return { priceUsd: piece.priceUsd, originalUsd: original, slug: c.slug };
  }
  return null;
}

// ── The site-wide promotion (the entry screen and the bar above the navigation) ──
// Only `ready` campaigns reach src/data/campaigns.json, so a draft never shows; nothing shows before publish or after the end.
export interface PromoSource {
  slug: string;
  titleEs: string;
  titleEn: string;
  subtitleEs: string;
  subtitleEn: string;
  heroImage: string;
  startsAt: number | null;
  endsAt: number | null;
}

export interface Promo extends PromoSource {
  phase: 'upcoming' | 'live';
  /** The moment the countdown runs to: the start while upcoming, the end while live. Null when a live campaign never ends. */
  target: number | null;
}

/** Every campaign that is on or about to start: the live ones first (the one ending first), then the upcoming ones (the one starting first). Ended ones never show. */
export function activePromos(list: PromoSource[], now: number): Promo[] {
  const live: Promo[] = [];
  const upcoming: Promo[] = [];
  for (const c of list) {
    const phase = phaseAt(c, now);
    if (phase === 'live') live.push({ ...c, phase, target: c.endsAt });
    else if (phase === 'upcoming') upcoming.push({ ...c, phase, target: c.startsAt });
  }
  live.sort((a, b) => (a.endsAt ?? Infinity) - (b.endsAt ?? Infinity));
  upcoming.sort((a, b) => (a.startsAt ?? Infinity) - (b.startsAt ?? Infinity));
  return [...live, ...upcoming];
}

/** The one campaign the entry screen promotes: a live campaign wins (the one ending first); otherwise the upcoming one that starts first. */
export function activePromo(list: PromoSource[], now: number): Promo | null {
  return activePromos(list, now)[0] ?? null;
}

/** Visitors coming from a search engine skip the entry screen: a full-page screen on arrival from search is what the engines penalize. */
export const SEARCH_REFERRER = /(^|\.)(google|bing|duckduckgo|yahoo|yandex|baidu|ecosia)\./i;
export function fromSearch(referrer: string): boolean {
  try { return SEARCH_REFERRER.test(new URL(referrer).hostname); } catch { return false; }
}

// ── Context the site adds for a named campaign ──
// So visitors know what the campaign is without the shop typing any copy. Keyed by slug on purpose: a later campaign (Mother's Day…)
// gets its own wording or none, never this one. The shop's own subtitle, when it types one, always wins over the default.
export interface CampaignContext {
  /** Small line above the title; empty = the usual "Panama Treasures". */
  kickerEs: string; kickerEn: string;
  subtitleEs: string; subtitleEn: string;
  /** How the campaign price is called on the page ("Precio Black Friday"). */
  priceLabelEs: string; priceLabelEn: string;
  /** Wording for the sign-up form when the shop turned it on but typed none. */
  formHeadingEs: string; formHeadingEn: string; formButtonEs: string; formButtonEn: string; formThanksEs: string; formThanksEn: string;
}
export const CAMPAIGN_CONTEXT: Record<string, CampaignContext> = {
  'black-friday': {
    kickerEs: '', kickerEn: '',
    subtitleEs: 'Descuentos en todo el catálogo', subtitleEn: 'Discounts across the entire catalog',
    priceLabelEs: 'Precio Black Friday', priceLabelEn: 'Black Friday price',
    formHeadingEs: 'Entérese primero de nuestras próximas promociones', formHeadingEn: 'Be the first to hear about our next promotions',
    formButtonEs: 'Quiero enterarme', formButtonEn: 'Keep me posted',
    formThanksEs: 'Gracias. Le avisaremos por WhatsApp de nuestras próximas promociones.', formThanksEn: 'Thank you. We will message you on WhatsApp about our next promotions.',
  },
};
export const campaignContext = (slug: string): CampaignContext | null => CAMPAIGN_CONTEXT[slug] ?? null;

// ── What a piece's price area shows ──
// A piece with no campaign price yet must never show a price while the campaign is on or about to start (the new prices are
// decided piece by piece; showing the catalog price there would look like "no discount"). After the campaign: the catalog price.
export type PriceView = 'none' | 'campaign' | 'from' | 'soon' | 'catalog';
export function priceView(phase: Phase | null, priceUsd: number | null): PriceView {
  if (phase == null) return 'none';
  if (phase === 'ended') return 'catalog';
  if (priceUsd == null) return 'soon';
  return phase === 'live' ? 'campaign' : 'from';
}

/** The Christmas campaign gets snow, a shine on its title and lights around its pieces, only while it is live. */
export const isHolidayCampaign = (slug: string): boolean => slug.includes('navidad');

/** The holiday campaign is shown under the shop's current name, whatever title it was created with in the panel. */
export const campaignTitles = (c: { slug: string; titleEs: string; titleEn: string }): { es: string; en: string } =>
  isHolidayCampaign(c.slug) ? { es: 'Tesoros Navideños', en: 'Christmas Treasures' } : { es: c.titleEs, en: c.titleEn };
