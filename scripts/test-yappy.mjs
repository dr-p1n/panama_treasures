// Gate for the Yappy connector (src/lib/yappy.ts). No network: fetch is faked. The secret below is made up.
//   node --test scripts/test-yappy.mjs        # npm run test:yappy
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { createYappyProvider, newOrderId, readYappyConfig, verifyYappyNotice, yappyAmount, yappyPhone, YAPPY_ENVS, YappyError } from '../src/lib/yappy.ts';

const SECRET = Buffer.from('fake-signing-key.fake-second-part').toString('base64');
const VARS = { YAPPY_MERCHANT_ID: 'merchant-1', YAPPY_SECRET_KEY: SECRET, YAPPY_DOMAIN: 'https://shop.test', YAPPY_ENV: 'uat' };
const read = (over = {}) => (name) => ({ ...VARS, ...over })[name];
const CONFIG = readYappyConfig(read());

// signed the way the official Node sample does it
const sign = (text) => createHmac('sha256', Buffer.from(SECRET, 'base64').toString('utf-8').split('.')[0]).update(text).digest('hex');
function notice({ orderId = 'PT123', status = 'E', domain = 'https://shop.test', hash, key = 'Hash' } = {}) {
  const q = new URLSearchParams({ orderId, status, domain, [key]: hash ?? sign(orderId + status + domain) });
  return `https://shop.test/api/yappy/ipn?${q}`;
}

/** Answers the two calls in order and keeps what was sent. */
function fakeFetch(...replies) {
  const calls = [];
  const fetcher = async (url, init) => {
    calls.push({ url, headers: init.headers, body: JSON.parse(init.body) });
    const r = replies[calls.length - 1];
    if (r instanceof Error) throw r;
    return { json: async () => r };
  };
  return { calls, fetcher };
}
const MERCHANT_OK = { status: { code: '0000' }, body: { token: 'session-token', epochTime: 1_800_000_000 } };
const ORDER_OK = { status: { code: '0000' }, body: { transactionId: 'tx-1', token: 'order-token', documentName: 'doc-1' } };
const CHECKOUT = { kind: 'gift_card', id: 1, amountCents: 50_005, description: 'x', payerPhone: '+507 6000-1111', notifyUrl: 'https://shop.test/api/yappy/ipn' };

test('Y1 any missing or unusable variable leaves payments off', () => {
  assert.equal(CONFIG.env, 'uat');
  for (const name of Object.keys(VARS)) assert.equal(readYappyConfig(read({ [name]: undefined })), null, name);
  assert.equal(readYappyConfig(read({ YAPPY_ENV: 'production' })), null);
  assert.equal(readYappyConfig(read({ YAPPY_SECRET_KEY: 'not base64 !!!' })), null);
});

test('Y2 a correctly signed notice is read, with either casing of the hash and every status', async () => {
  for (const status of ['E', 'R', 'C', 'X']) {
    for (const key of ['Hash', 'hash']) assert.deepEqual(await verifyYappyNotice(CONFIG, notice({ status, key })), { orderId: 'PT123', status });
  }
});

test('Y3 a forged, altered, foreign or malformed notice is refused', async () => {
  const good = sign('PT123Ehttps://shop.test');
  for (const bad of [
    notice({ hash: 'f'.repeat(64) }),
    notice({ orderId: 'PT999', hash: good }),
    notice({ status: 'R', hash: good }),
    notice({ domain: 'https://other.test' }), // validly signed, but not our domain
    notice({ status: 'Z' }),
    notice({ orderId: 'x'.repeat(16) }),
    'https://shop.test/api/yappy/ipn',
  ]) assert.equal(await verifyYappyNotice(CONFIG, bad), null, bad);
});

test('Y4 amounts, phones and order ids have the documented shape', () => {
  assert.equal(yappyAmount(1), '0.01'); assert.equal(yappyAmount(50_005), '500.05');
  assert.throws(() => yappyAmount(1.5), YappyError); assert.throws(() => yappyAmount(-1), YappyError);
  assert.equal(yappyPhone('+507 6000-1111'), '60001111');
  assert.equal(yappyPhone('2000-1111'), null); assert.equal(yappyPhone(undefined), null);
  assert.match(newOrderId(), /^PT[0-9A-Z]{13}$/); assert.notEqual(newOrderId(), newOrderId());
});

test('Y5 checkout validates the merchant, then creates the order with the documented fields', async () => {
  const { calls, fetcher } = fakeFetch(MERCHANT_OK, ORDER_OK);
  const r = await createYappyProvider(CONFIG, fetcher).createCheckout(CHECKOUT);
  assert.equal(calls[0].url, `${YAPPY_ENVS.uat.api}/payments/validate/merchant`);
  assert.deepEqual(calls[0].body, { merchantId: 'merchant-1', urlDomain: 'https://shop.test' });
  assert.equal(calls[1].url, `${YAPPY_ENVS.uat.api}/payments/payment-wc`);
  assert.equal(calls[1].headers.Authorization, 'session-token');
  assert.deepEqual(calls[1].body, {
    merchantId: 'merchant-1', orderId: r.providerRef, domain: 'https://shop.test', paymentDate: 1_800_000_000, aliasYappy: '60001111',
    ipnUrl: CHECKOUT.notifyUrl, discount: '0.00', taxes: '0.00', subtotal: '500.05', total: '500.05',
  });
  assert.deepEqual(r.checkout, { transactionId: 'tx-1', token: 'order-token', documentName: 'doc-1', scriptUrl: YAPPY_ENVS.uat.script });
});

test('Y6 a bad phone, missing notice address or zero amount never reaches Yappy', async () => {
  for (const over of [{ payerPhone: undefined }, { notifyUrl: undefined }, { amountCents: 0 }]) {
    const { calls, fetcher } = fakeFetch();
    await assert.rejects(createYappyProvider(CONFIG, fetcher).createCheckout({ ...CHECKOUT, ...over }), YappyError);
    assert.equal(calls.length, 0);
  }
});

test('Y7 errors carry only a code, never the secret or a token', async () => {
  const cases = [
    [[{ status: { code: 'E005' } }], 'E005'],
    [[MERCHANT_OK, { status: { code: 'E007' } }], 'E007'],
    [[new Error(`boom ${SECRET}`)], 'network'],
    [[{ status: { code: `bad ${SECRET}` } }], 'unknown'],
  ];
  for (const [replies, code] of cases) {
    const { fetcher } = fakeFetch(...replies);
    await assert.rejects(createYappyProvider(CONFIG, fetcher).createCheckout(CHECKOUT), (e) => e.code === code && e.message === `yappy:${code}`);
  }
});

test('Y8 a notice becomes an event with the amount frozen in our order; only E confirms', async () => {
  const provider = createYappyProvider(CONFIG);
  const lookup = async (_p, ref) => (ref === 'PT123' ? { kind: 'gift_card', id: 7, amountCents: 50_000 } : null);
  const paid = await provider.readEvent(new Request(notice()), lookup);
  assert.deepEqual(paid, { provider: 'yappy', eventId: 'PT123:E', kind: 'gift_card', id: 7, outcome: 'confirmed', amountCents: 50_000, providerRef: 'PT123' });
  for (const status of ['R', 'C', 'X']) assert.equal((await provider.readEvent(new Request(notice({ status })), lookup)).outcome, 'failed');
  assert.equal(await provider.readEvent(new Request(notice({ orderId: 'PT404' })), lookup), null);
});
