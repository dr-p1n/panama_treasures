import { getRequestContext } from '@cloudflare/next-on-pages';
import { bodyTooLarge, handleShare, notifyAll, type Db, type Notifier } from '@/lib/consulta-logic';

export const runtime = 'edge';

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

interface Env {
  DB?: Db & { prepare(sql: string): { bind(...v: unknown[]): { run(): Promise<unknown>; first<T>(): Promise<T | null> } } };
  RESEND_API_KEY?: string;
  CONSULTA_MAIL_FROM?: string;
  CONSULTA_REPLY_TO?: string;
  CONSULTA_NOTIFY_QUILATE?: string;
  CONSULTA_NOTIFY_BURIL?: string;
  CONSULTA_SHEET_WEBHOOK?: string;
  CONSULTA_SHEET_TOKEN?: string;
}

// "Comparte tu pieza" posts here. Every rule lives in src/lib/consulta-logic.ts (tested without Next); this wrapper only
// reads the request, the D1 binding and the optional secrets. The row is saved FIRST and answered; the e-mails and the Sheet
// row are sent after the reply and only update the row's channel statuses, so none of them can fail the visitor.
// Nothing about the visitor is logged, and the IP is never read.
export async function POST(request: Request) {
  // A browser always sends Origin on a cross-site POST; a form on another site must not be able to fill this list.
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) return reply(403, { ok: false, error: 'forbidden' });

  const text = await request.text();
  if (bodyTooLarge(text)) return reply(413, { ok: false, error: 'too_large' });
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return reply(400, { ok: false, error: 'invalid' });
  }

  let env: Env = {};
  let waitUntil: ((p: Promise<unknown>) => void) | undefined;
  try {
    const ctx = getRequestContext();
    env = ctx.env as Env;
    waitUntil = ctx.ctx?.waitUntil?.bind(ctx.ctx);
  } catch {
    env = {};
  }

  const result = await handleShare({ body, db: env.DB, now: Date.now() });

  if (result.saved && env.DB) {
    const db = env.DB;
    const { id, share, createdAt } = result.saved;
    const notifier: Notifier = {
      resendKey: env.RESEND_API_KEY,
      from: env.CONSULTA_MAIL_FROM,
      replyTo: env.CONSULTA_REPLY_TO,
      notify: { quilate: env.CONSULTA_NOTIFY_QUILATE, buril: env.CONSULTA_NOTIFY_BURIL },
      sheetWebhook: env.CONSULTA_SHEET_WEBHOOK,
      sheetToken: env.CONSULTA_SHEET_TOKEN,
      fetch: (url, init) => fetch(url, init),
    };
    const job = notifyAll(notifier, share, createdAt)
      .then((s) =>
        db.prepare(`UPDATE consulta_shares SET mail_team = ?, mail_client = ?, sheet = ? WHERE id = ?`).bind(s.mailTeam, s.mailClient, s.sheet, id).run(),
      )
      .catch(() => undefined); // a failed copy never reaches the visitor; the row stays and the statuses stay 'pending'
    if (waitUntil) waitUntil(job);
  }

  return reply(result.status, result.body);
}
