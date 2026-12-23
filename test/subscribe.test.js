import test from 'node:test';
import assert from 'node:assert/strict';

process.env.BUTTONDOWN_API_KEY = 'bd_fake';
const { default: handler } = await import('../api/subscribe.js');

const mk = () => { const r = { code: 200, headers: {}, setHeader(k, v) { r.headers[k] = v; }, status(c) { r.code = c; return r; }, json(o) { r.out = o; return r; } }; return r; };
const real = globalThis.fetch;
let sent;
const reply = (status, obj) => async (url, opts) => { sent = { url, opts }; const t = typeof obj === 'string' ? obj : JSON.stringify(obj); return { ok: status < 300, status, text: async () => t }; };

test('rejects non-POST and bad emails without calling Buttondown', async () => {
  globalThis.fetch = async () => { throw new Error('should not be called'); };
  let r = mk(); await handler({ method: 'GET' }, r); assert.equal(r.code, 405);
  for (const email of ['', 'nope', 'a@b', 'a b@c.com', 'x'.repeat(300) + '@a.com']) {
    r = mk(); await handler({ method: 'POST', body: { email } }, r); assert.equal(r.code, 400, email);
  }
});
test('honeypot: bots get a fake success and nothing is sent', async () => {
  globalThis.fetch = async () => { throw new Error('should not be called'); };
  const r = mk(); await handler({ method: 'POST', body: { email: 'a@b.com', website: 'http://spam' } }, r);
  assert.equal(r.code, 200); assert.equal(r.out.ok, true);
});
test('success sends email_address with a Token header', async () => {
  globalThis.fetch = reply(201, { subscriber_type: 'regular' });
  const r = mk(); await handler({ method: 'POST', body: { email: '  Buyer@Example.com ' } }, r);
  assert.equal(r.code, 200); assert.match(r.out.message, /on the list/);
  assert.equal(sent.url, 'https://api.buttondown.com/v1/subscribers');
  assert.equal(sent.opts.headers.Authorization, 'Token bd_fake');
  assert.deepEqual(JSON.parse(sent.opts.body), { email_address: 'buyer@example.com' });
});
test('unconfirmed subscriber is told to check email', async () => {
  globalThis.fetch = reply(201, { subscriber_type: 'unactivated' });
  const r = mk(); await handler({ method: 'POST', body: { email: 'a@b.com' } }, r); assert.equal(r.out.pending, true); assert.match(r.out.message, /Verify email/);
});
test('duplicate signups read as success', async () => {
  globalThis.fetch = reply(400, { code: 'email_already_exists', detail: 'This email is already subscribed.' });
  const r = mk(); await handler({ method: 'POST', body: { email: 'a@b.com' } }, r);
  assert.equal(r.code, 200); assert.equal(r.out.already, true);
});
test('provider errors become a generic 502, missing key a 503', async () => {
  globalThis.fetch = reply(500, 'boom');
  let r = mk(); await handler({ method: 'POST', body: { email: 'a@b.com' } }, r); assert.equal(r.code, 502);
  globalThis.fetch = async () => { throw new Error('network'); };
  r = mk(); await handler({ method: 'POST', body: { email: 'a@b.com' } }, r); assert.equal(r.code, 502);
  delete process.env.BUTTONDOWN_API_KEY;
  r = mk(); await handler({ method: 'POST', body: { email: 'a@b.com' } }, r); assert.equal(r.code, 503);
  process.env.BUTTONDOWN_API_KEY = 'bd_fake'; globalThis.fetch = real;
});
