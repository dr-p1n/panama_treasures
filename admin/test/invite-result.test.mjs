import test from 'node:test';
import assert from 'node:assert/strict';
import { EMAIL_RESULT, once } from '../public/admin/invite-result.js';
import { sendMail } from '../src/lib/vip-email.js';

test('every e-mail result the server can answer has a text, including not asked', () => {
  for (const status of ['sent', 'failed', 'skipped', 'not_allowed', 'not_requested']) assert.ok(EMAIL_RESULT[status], status);
});

test('a double click creates one invitation; the button is usable again afterwards, also after an error', async () => {
  const busy = new Set();
  const button = { disabled: false };
  let runs = 0; let release;
  const task = () => new Promise((resolve) => { runs++; release = resolve; });
  const first = once(busy, 7, button, task);
  assert.equal(button.disabled, true);
  await once(busy, 7, button, task);
  assert.equal(runs, 1);
  release(); await first;
  assert.equal(button.disabled, false);
  await assert.rejects(once(busy, 7, button, async () => { throw new Error('x'); }));
  assert.equal(button.disabled, false);
  assert.equal(busy.size, 0);
});

test('a refused or broken send logs only the HTTP code and the error name', async (t) => {
  const lines = [];
  t.mock.method(console, 'error', (...args) => lines.push(args.join(' ')));
  const env = { RESEND_API_KEY: 'k-secret', VIP_MAIL_FROM: 'vip@example.test' };
  const m = { to: 'ana@example.test', subject: 's', text: 'https://x.test/vip#t=TOKEN123', html: 'h', headers: {} };
  const answer = (body) => async () => ({ ok: false, status: 403, json: async () => body });
  assert.equal(await sendMail(env, m, answer({ name: 'validation_error', message: 'ana@example.test is not allowed' })), 'failed');
  assert.equal(await sendMail(env, m, answer({ name: 'ana@example.test' })), 'failed');
  assert.equal(await sendMail(env, m, async () => { throw new TypeError(`cannot reach ${m.to} with k-secret`); }), 'failed');
  assert.deepEqual(lines, ['vip mail failed 403 validation_error', 'vip mail failed 403 unknown', 'vip mail failed no response TypeError']);
  assert.equal(await sendMail(env, m, async () => ({ ok: true })), 'sent');
  assert.equal(await sendMail({}, m), 'skipped');
  assert.equal(lines.length, 3);
});
