// Botón de Pago Yappy V2. Contract: https://www.yappy.com.pa/comercial/desarrolladores/boton-de-pago-yappy-nueva-integracion/ (read 2026-12-30).
// Pure module (config is passed in, Web Crypto only) so it runs on the edge and under `node --test`. Tests: scripts/test-yappy.mjs.
//
// Nothing here logs, and no error carries the secret, a token or a response body: only Yappy's error code.
//
// NOT stated by the documentation, to be confirmed in the Preview test: whether `domain`/`urlDomain` carries "https://" (we send YAPPY_DOMAIN exactly as
// configured, which is how the shop registered it), and whether `ipnUrl` may live on another domain than the registered one.
import type { OrderLookup, PaymentProvider, ProviderEvent } from './payments-logic.ts';

export const YAPPY_ENVS = {
  prod: { api: 'https://apipagosbg.bgeneral.cloud', script: 'https://bt-cdn.yappy.cloud/v1/cdn/web-component-btn-yappy.js' },
  uat: { api: 'https://api-comecom-uat.yappycloud.com', script: 'https://bt-cdn-uat.yappycloud.com/v1/cdn/web-component-btn-yappy.js' },
} as const;

export type YappyEnv = keyof typeof YAPPY_ENVS;
export interface YappyConfig { merchantId: string; secretKey: string; domain: string; env: YappyEnv }

/** E = paid (the only payment), R = not confirmed within 5 minutes, C = cancelled in the app, X = never started. */
export type YappyStatus = 'E' | 'R' | 'C' | 'X';
export interface YappyNotice { orderId: string; status: YappyStatus }

export class YappyError extends Error {
  code: string;
  constructor(code: string) {
    super(`yappy:${code}`);
    this.code = code;
  }
}

/** The config, or null when any variable is missing or unusable: payments stay off and the site keeps working. */
export function readYappyConfig(read: (name: string) => string | undefined): YappyConfig | null {
  const merchantId = read('YAPPY_MERCHANT_ID')?.trim();
  const secretKey = read('YAPPY_SECRET_KEY')?.trim();
  const domain = read('YAPPY_DOMAIN')?.trim();
  const env = read('YAPPY_ENV')?.trim();
  if (!merchantId || !secretKey || !domain || (env !== 'prod' && env !== 'uat') || !signingKey(secretKey)) return null;
  return { merchantId, secretKey, domain, env };
}

/** The button script the screens must load, or null while Yappy is off. Public: it says nothing about the shop's credentials. */
export function yappyScript(read: (name: string) => string | undefined): string | null {
  const config = readYappyConfig(read);
  return config ? YAPPY_ENVS[config.env].script : null;
}

/** The HMAC key: the secret decoded from base64, first part before the ".". null when the secret is not base64. */
function signingKey(secretKey: string): Uint8Array<ArrayBuffer> | null {
  try {
    const decoded = new TextDecoder().decode(Uint8Array.from(atob(secretKey), (c) => c.charCodeAt(0)));
    const first = decoded.split('.')[0];
    return first ? new TextEncoder().encode(first) : null;
  } catch {
    return null;
  }
}

async function sign(secretKey: string, data: string): Promise<string> {
  const raw = signingKey(secretKey);
  if (!raw) throw new YappyError('config');
  const key = await crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data));
  return Array.from(new Uint8Array(mac), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Constant-time comparison. */
function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Scheme and trailing slash are ignored when comparing: the signature (over the raw text) is what protects the value. */
const bareDomain = (v: string) => v.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/+$/, '');

/** Verify an instant payment notice (GET query). null when it is malformed, wrongly signed or for another domain. */
export async function verifyYappyNotice(config: YappyConfig, url: string): Promise<YappyNotice | null> {
  const q = new URL(url).searchParams;
  const orderId = q.get('orderId') ?? '';
  const status = q.get('status') ?? '';
  const domain = q.get('domain') ?? '';
  const hash = q.get('hash') ?? q.get('Hash') ?? ''; // the documentation writes it both ways
  if (!/^[A-Za-z0-9]{1,15}$/.test(orderId) || !['E', 'R', 'C', 'X'].includes(status) || !domain || !hash) return null;
  if (!sameText(hash, await sign(config.secretKey, orderId + status + domain))) return null;
  if (bareDomain(domain) !== bareDomain(config.domain)) return null;
  return { orderId, status: status as YappyStatus };
}

const ORDER_ID_ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** 15 random characters: unique per attempt, and two environments sharing one merchant cannot collide on a row number. */
export function newOrderId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(13));
  return 'PT' + Array.from(bytes, (b) => ORDER_ID_ALPHABET[b % ORDER_ID_ALPHABET.length]).join('');
}

/** Integer cents to Yappy's "0.00" text. */
export function yappyAmount(cents: number): string {
  if (!Number.isSafeInteger(cents) || cents < 0) throw new YappyError('amount');
  return `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`;
}

/** A Panamanian mobile without prefix (8 digits starting with 6), or null. */
export function yappyPhone(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const digits = input.replace(/[\s()+-]/g, '').replace(/^507(?=\d{8}$)/, '');
  return /^6\d{7}$/.test(digits) ? digits : null;
}

type YappyReply = { status?: { code?: unknown }; body?: Record<string, unknown> };

async function post(fetcher: typeof fetch, url: string, payload: Record<string, unknown>, token?: string): Promise<{ body: Record<string, unknown>; code: string }> {
  let data: YappyReply;
  try {
    const res = await fetcher(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: token } : {}) },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10_000),
    });
    data = (await res.json()) as YappyReply;
  } catch {
    throw new YappyError('network');
  }
  const raw = String(data?.status?.code ?? '');
  return { body: data?.body ?? {}, code: /^[A-Za-z0-9_-]{1,12}$/.test(raw) ? raw : 'unknown' };
}

const text = (v: unknown): string => (typeof v === 'string' ? v : '');

export function createYappyProvider(config: YappyConfig, fetcher: typeof fetch = (...a) => fetch(...a)): PaymentProvider {
  const { api, script } = YAPPY_ENVS[config.env];
  return {
    id: 'yappy',

    async createCheckout({ amountCents, payerPhone, notifyUrl }) {
      const aliasYappy = yappyPhone(payerPhone);
      if (!aliasYappy) throw new YappyError('phone');
      if (!notifyUrl) throw new YappyError('config');
      if (amountCents < 1) throw new YappyError('amount');
      const total = yappyAmount(amountCents);

      const merchant = await post(fetcher, `${api}/payments/validate/merchant`, { merchantId: config.merchantId, urlDomain: config.domain });
      const auth = text(merchant.body.token);
      const epochTime = merchant.body.epochTime;
      if (!auth || !epochTime) throw new YappyError(merchant.code);

      const orderId = newOrderId();
      const order = await post(fetcher, `${api}/payments/payment-wc`, {
        merchantId: config.merchantId,
        orderId,
        domain: config.domain,
        paymentDate: epochTime,
        aliasYappy,
        ipnUrl: notifyUrl,
        discount: '0.00',
        taxes: '0.00',
        subtotal: total,
        total,
      }, auth);
      const transactionId = text(order.body.transactionId);
      const token = text(order.body.token);
      const documentName = text(order.body.documentName);
      if (!transactionId || !token || !documentName) throw new YappyError(order.code);

      return { providerRef: orderId, checkout: { transactionId, token, documentName, scriptUrl: script } };
    },

    async readEvent(request: Request, lookup: OrderLookup): Promise<ProviderEvent | null> {
      const notice = await verifyYappyNotice(config, request.url);
      if (!notice) return null;
      const order = await lookup('yappy', notice.orderId);
      if (!order) return null;
      return {
        provider: 'yappy',
        eventId: `${notice.orderId}:${notice.status}`, // one row per status, so the screen can tell cancelled from expired
        kind: order.kind,
        id: order.id,
        outcome: notice.status === 'E' ? 'confirmed' : 'failed',
        // Yappy's notice carries NO amount: what it charged is what we sent when creating the order, i.e. the amount frozen in our row.
        amountCents: order.amountCents,
        providerRef: notice.orderId,
      };
    },
  };
}
