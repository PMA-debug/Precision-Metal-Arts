import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSpot } from '../api/_spot.js';

test('reads gold and silver', () => {
  assert.deepEqual(parseSpot({ spot_usd_oz: 3330.42, silver_usd_oz: 38.1, silver_source: 'live' }), { gold: 3330.42, silver: 38.1 });
});
test('falls back to xau.price when in USD per ounce', () => {
  assert.deepEqual(parseSpot({ xau: { price: 2000, currency: 'USD', unit: 'oz' }, silver_usd_oz: 25 }), { gold: 2000, silver: 25 });
});
test('does not treat a non-USD gold price as USD', () => {
  assert.equal(parseSpot({ xau: { price: 2000, currency: 'EUR', unit: 'oz' } }), null);
});
test('silver marked unavailable is dropped, gold kept', () => {
  assert.deepEqual(parseSpot({ spot_usd_oz: 3000, silver_usd_oz: 0, silver_source: 'unavailable' }), { gold: 3000, silver: null });
});
test('garbage returns null, never a made-up price', () => {
  for (const v of [null, undefined, 'x', {}, { spot_usd_oz: 'abc' }, { spot_usd_oz: -5 }, { spot_usd_oz: 0, silver_usd_oz: NaN }]) assert.equal(parseSpot(v), null);
});

test('handler: 200 with prices, 502 when the source fails', async () => {
  const { default: handler } = await import('../api/spot.js');
  const mk = () => { const r = { code: 200, headers: {}, setHeader(k, v) { r.headers[k] = v; }, status(c) { r.code = c; return r; }, json(o) { r.out = o; return r; } }; return r; };
  const real = globalThis.fetch;
  try {
    globalThis.fetch = async () => ({ ok: true, json: async () => ({ spot_usd_oz: 3000, silver_usd_oz: 40 }) });
    let r = mk(); await handler({}, r);
    assert.equal(r.code, 200); assert.equal(r.out.gold, 3000); assert.equal(r.out.silver, 40); assert.match(r.headers['Cache-Control'], /s-maxage=30/);
    globalThis.fetch = async () => ({ ok: false, status: 429, json: async () => ({}) });
    r = mk(); await handler({}, r); assert.equal(r.code, 502);
    globalThis.fetch = async () => { throw new Error('network'); };
    r = mk(); await handler({}, r); assert.equal(r.code, 502);
  } finally { globalThis.fetch = real; }
});
