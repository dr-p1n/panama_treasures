// The thin Next/Cloudflare side of the customer account: reads the D1 binding and the secrets, sends the PIN with Resend, shapes the replies and
// the cookie. The rules live in account-logic.ts (tested without Next).
import { getRequestContext } from '@cloudflare/next-on-pages';
import { readEnv } from '@/lib/runtime-env';
import { SESSION_COOKIE, SESSION_TTL_MS, type Db, type MailStatus } from '@/lib/account-logic';

export function reply(status: number, body: unknown, cookie?: string): Response {
  const headers = new Headers({ 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' });
  if (cookie) headers.append('set-cookie', cookie);
  return new Response(JSON.stringify(body), { status, headers });
}

export function getDb(): Db | undefined {
  try {
    return (getRequestContext().env as { DB?: Db }).DB;
  } catch {
    return undefined;
  }
}

/** A browser form from our own pages always sends an Origin; anything else is refused. */
export const sameOrigin = (request: Request): boolean => {
  const origin = request.headers.get('origin');
  return !origin || origin === new URL(request.url).origin;
};

export async function readJson(request: Request, max = 2048): Promise<{ ok: true; body: Record<string, unknown> } | { ok: false; status: number }> {
  const text = await request.text();
  if (text.length > max) return { ok: false, status: 413 };
  try {
    const body = JSON.parse(text);
    return body && typeof body === 'object' && !Array.isArray(body) ? { ok: true, body } : { ok: false, status: 400 };
  } catch {
    return { ok: false, status: 400 };
  }
}

export const pepper = (): string | undefined => readEnv('ACCOUNT_PIN_PEPPER');

export const sessionCookie = (token: string): string =>
  `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`;
export const clearCookie = (): string => `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;

/** The PIN e-mail through Resend. 'skipped' when the key or sender is not configured; `next dev` prints the PIN to the server console instead. */
export async function sendPinMail(to: string, mail: { subject: string; text: string; html: string }, pin: string): Promise<MailStatus> {
  const key = readEnv('RESEND_API_KEY');
  const from = readEnv('ACCOUNT_MAIL_FROM');
  if (!key || !from) {
    if (process.env.NODE_ENV === 'development') {
      console.log(`[cuenta] DEV ONLY: PIN for ${to} is ${pin}`);
      return 'sent';
    }
    return 'skipped';
  }
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from, to: [to], subject: mail.subject, html: mail.html, text: mail.text }),
      signal: AbortSignal.timeout(8000),
    });
    return r.ok ? 'sent' : 'failed';
  } catch {
    return 'failed';
  }
}

/** Sends the welcome e-mail after the response, so signing in never waits for it or fails because of it. A failure logs the HTTP code only. */
export async function sendWelcomeMail(to: string, mail: { subject: string; text: string; html: string }): Promise<void> {
  const key = readEnv('RESEND_API_KEY');
  const from = readEnv('ACCOUNT_MAIL_FROM');
  if (!key || !from) return;
  const send = fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from, to: [to], subject: mail.subject, html: mail.html, text: mail.text }),
    signal: AbortSignal.timeout(8000),
  }).then(
    (r) => { if (!r.ok) console.error('welcome mail failed', r.status); },
    () => { console.error('welcome mail failed', 'no response'); },
  );
  try {
    getRequestContext().ctx.waitUntil(send);
  } catch {
    await send; // no request context (next dev): wait for it
  }
}

/** The "your list reached its goal" e-mail through Resend (same secrets as the PIN). Never prints anything; 'skipped' when the key or sender is missing. */
export async function sendGoalMail(to: string, mail: { subject: string; text: string }): Promise<MailStatus> {
  const key = readEnv('RESEND_API_KEY');
  const from = readEnv('ACCOUNT_MAIL_FROM');
  if (!key || !from) return 'skipped';
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from, to: [to], subject: mail.subject, text: mail.text }),
      signal: AbortSignal.timeout(8000),
    });
    return r.ok ? 'sent' : 'failed';
  } catch {
    return 'failed';
  }
}

/** The "you were given a lingote" e-mail to the recipient through Resend (same secrets as the PIN). 'skipped' when the key or sender is missing. */
export async function sendGiftMail(to: string, mail: { subject: string; text: string; html: string }): Promise<MailStatus> {
  const key = readEnv('RESEND_API_KEY');
  const from = readEnv('ACCOUNT_MAIL_FROM');
  if (!key || !from) return 'skipped';
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from, to: [to], subject: mail.subject, html: mail.html, text: mail.text }),
      signal: AbortSignal.timeout(8000),
    });
    return r.ok ? 'sent' : 'failed';
  } catch {
    return 'failed';
  }
}
