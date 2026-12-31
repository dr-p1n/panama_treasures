import { getDb, reply, sendGiftMail, sendGoalMail } from '@/lib/account-server';
import { loadClientCopy, type DbBatch } from '@/lib/loyalty-logic';
import { getProvider } from '@/lib/payment-providers';
import { receiveNotice } from '@/lib/payments-logic';
import { readEnv } from '@/lib/runtime-env';

export const runtime = 'edge';

// GET: Yappy's instant payment notice. No session and no Origin: the signature is the only thing trusted (verifyYappyNotice). Answers { success }.
export async function GET(request: Request) {
  const db = getDb() as unknown as DbBatch | undefined;
  const provider = getProvider('yappy', readEnv);
  if (!db || !provider) return reply(503, { success: false });
  try {
    const r = await receiveNotice({ db, provider, request, now: Date.now() }, {
      siteUrl: new URL(request.url).origin,
      sendGiftMail,
      sendGoalMail,
      copy: () => loadClientCopy(db),
    });
    if (!r.known) return reply(400, { success: false });
    return reply(200, { success: r.result?.ok === true });
  } catch {
    return reply(500, { success: false }); // nothing is lost: settle() can run again on the same notice
  }
}
