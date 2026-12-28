import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { Readable } from 'node:stream';

process.env.STRIPE_SECRET_KEY = 'sk_test_fake';
process.env.STRIPE_PUBLISHABLE_KEY = 'pk_test_fake';
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test';
process.env.SITE_URL = 'https://shop.example.com';

const { default: create } = await import('../api/create-checkout.js');
const { default: webhook } = await import('../api/webhook.js');
const { default: avail } = await import('../api/availability.js');
const { default: status } = await import('../api/session-status.js');
const { encode, verifySignature } = await import('../api/_stripe.js');

const calls = [];
let searchResult = [];
globalThis.fetch = async (url, opts = {}) => {
  const u = new URL(url);
  calls.push({ method: opts.method, path: u.pathname, qs: u.searchParams, body: opts.body, headers: opts.headers });
  const json = (o, ok = true) => ({ ok, status: ok ? 200 : 400, json: async () => o });
  if (u.pathname === '/v1/payment_intents/search') return json({ data: searchResult });
  if (u.pathname === '/v1/checkout/sessions' && opts.method === 'POST') return json({ id: 'cs_test_1', client_secret: 'cs_test_1_secret_x' });
  if (u.pathname.startsWith('/v1/checkout/sessions/')) return json({ status: 'complete', payment_status: 'paid', customer_details: { email: 'a@b.com' }, metadata: { piece_id: 'dragon-fairy' }, amount_total: 125000, currency: 'usd' });
  if (u.pathname.startsWith('/v1/payment_intents/')) return json({ id: 'pi_2', created: 200 });
  if (u.pathname === '/v1/refunds') return json({ id: 're_1' });
  return json({ error: { message: 'unexpected ' + u.pathname } }, false);
};
const mkRes = () => { const r = { code: 200, headers: {}, setHeader(k, v) { r.headers[k] = v; }, status(c) { r.code = c; return r; }, json(o) { r.out = o; return r; }, end() { return r; } }; return r; };

test('encodes nested params for Stripe', () => {
  const s = encode({ a: { b: [{ c: 1 }, 'x'] }, d: true }).map(([k, v]) => `${k}=${v}`);
  assert.deepEqual(s, ['a[b][0][c]=1', 'a[b][1]=x', 'd=true']);
});

test('creates a session with server-side price, shipping, countries and tax', async () => {
  calls.length = 0; searchResult = [];
  const res = mkRes();
  await create({ method: 'POST', body: { pieceId: 'dragon-fairy', price: 1 }, headers: { host: 'x' } }, res);
  assert.equal(res.code, 200);
  assert.equal(res.out.clientSecret, 'cs_test_1_secret_x');
  assert.equal(res.out.publishableKey, 'pk_test_fake');
  const post = calls.find((c) => c.method === 'POST');
  const p = new URLSearchParams(post.body);
  assert.equal(p.get('ui_mode'), 'elements');
  assert.equal(p.get('mode'), 'payment');
  assert.equal(p.get('line_items[0][price_data][unit_amount]'), '120000'); // ignores client-sent price
  assert.equal(p.get('shipping_options[0][shipping_rate_data][fixed_amount][amount]'), '1000');
  assert.deepEqual(['US', 'CA', 'MX', 'PR'], [0, 1, 2, 3].map((i) => p.get(`shipping_address_collection[allowed_countries][${i}]`)));
  assert.equal(p.get('automatic_tax[enabled]'), 'true');
  assert.equal(p.get('metadata[piece_id]'), 'dragon-fairy');
  assert.equal(p.get('payment_intent_data[metadata][piece_id]'), 'dragon-fairy');
  assert.equal(p.get('return_url'), 'https://shop.example.com/?order={CHECKOUT_SESSION_ID}');
  assert.match(post.headers.Authorization, /^Bearer sk_test_fake$/);
  assert.ok(!JSON.stringify(res.out).includes('sk_test'));
});

test('unknown piece is rejected, sold piece returns 409', async () => {
  searchResult = [];
  let res = mkRes();
  await create({ method: 'POST', body: { pieceId: 'nope' }, headers: {} }, res);
  assert.equal(res.code, 404);
  searchResult = [{ id: 'pi_1', created: 100, latest_charge: { refunded: false } }];
  res = mkRes();
  await create({ method: 'POST', body: { pieceId: 'dragon-fairy' }, headers: {} }, res);
  assert.equal(res.code, 409);
});

test('refunded sales do not count as sold', async () => {
  searchResult = [{ id: 'pi_1', created: 100, latest_charge: { refunded: true } }];
  const res = mkRes(); await avail({ method: 'GET' }, res);
  assert.deepEqual(res.out.sold, []);
  searchResult = [{ id: 'pi_1', created: 100, latest_charge: { refunded: false } }];
  const r2 = mkRes(); await avail({ method: 'GET' }, r2);
  assert.deepEqual(r2.out.sold, ['dragon-fairy', 'santa-hat-figure-2']); // the mock reports a paid sale for every piece
});

test('session status returns only safe fields and rejects bad ids', async () => {
  let res = mkRes(); await status({ query: { session_id: 'bad' } }, res); assert.equal(res.code, 400);
  res = mkRes(); await status({ query: { session_id: 'cs_test_abc123' } }, res);
  assert.deepEqual(Object.keys(res.out).sort(), ['currency', 'email', 'paymentStatus', 'piece', 'status', 'total']);
});

const signed = (payload, secret = 'whsec_test', t = Math.floor(Date.now() / 1000)) => {
  const sig = crypto.createHmac('sha256', secret).update(`${t}.${payload}`).digest('hex');
  return { header: `t=${t},v1=${sig}`, stream: () => Readable.from([Buffer.from(payload)]) };
};
const hook = (payload, header) => { const req = Readable.from([Buffer.from(payload)]); req.method = 'POST'; req.headers = { 'stripe-signature': header }; return req; };
const event = JSON.stringify({ id: 'evt_1', type: 'checkout.session.completed', data: { object: { id: 'cs_test_1', payment_status: 'paid', payment_intent: 'pi_2', metadata: { piece_id: 'dragon-fairy' } } } });

test('signature check accepts good, rejects tampered, wrong secret and stale', () => {
  const { header } = signed(event);
  assert.equal(verifySignature(Buffer.from(event), header, 'whsec_test'), true);
  assert.equal(verifySignature(Buffer.from(event + ' '), header, 'whsec_test'), false);
  assert.equal(verifySignature(Buffer.from(event), header, 'whsec_other'), false);
  const old = signed(event, 'whsec_test', Math.floor(Date.now() / 1000) - 4000);
  assert.equal(verifySignature(Buffer.from(event), old.header, 'whsec_test'), false);
});

test('webhook rejects unsigned requests', async () => {
  const res = mkRes(); await webhook(hook(event, 't=1,v1=bad'), res); assert.equal(res.code, 400);
});

test('webhook refunds the LATER duplicate payment only', async () => {
  calls.length = 0;
  searchResult = [{ id: 'pi_1', created: 100, latest_charge: { refunded: false } }, { id: 'pi_2', created: 200, latest_charge: { refunded: false } }];
  const res = mkRes(); await webhook(hook(event, signed(event).header), res);
  assert.equal(res.code, 200);
  const refund = calls.find((c) => c.path === '/v1/refunds');
  assert.ok(refund, 'refund expected');
  assert.equal(new URLSearchParams(refund.body).get('payment_intent'), 'pi_2');
  assert.equal(refund.headers['Idempotency-Key'], 'dup-pi_2');
});

test('webhook does not refund the first (winning) payment', async () => {
  calls.length = 0;
  searchResult = [{ id: 'pi_2', created: 200, latest_charge: { refunded: false } }];
  const res = mkRes(); await webhook(hook(event, signed(event).header), res);
  assert.equal(res.code, 200);
  assert.equal(calls.find((c) => c.path === '/v1/refunds'), undefined);
});
