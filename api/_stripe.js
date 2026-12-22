// Tiny Stripe REST client (no dependencies). The secret key only ever lives in
// the STRIPE_SECRET_KEY environment variable on the server.
import crypto from 'node:crypto';

const API = 'https://api.stripe.com/v1';

// Stripe wants form-encoded bodies with nested keys like a[b][0][c]=d
export function encode(obj, prefix = '', out = []) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (Array.isArray(v)) {
      v.forEach((item, i) => {
        if (item !== null && typeof item === 'object') encode(item, `${key}[${i}]`, out);
        else out.push([`${key}[${i}]`, item]);
      });
    } else if (typeof v === 'object') encode(v, key, out);
    else out.push([key, v]);
  }
  return out;
}
export const form = (obj) =>
  encode(obj).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');

export async function stripe(method, path, params = {}, opts = {}) {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw Object.assign(new Error('Payments are not configured yet.'), { status: 500 });
  const get = method === 'GET';
  const qs = form(params);
  const res = await fetch(API + path + (get && qs ? `?${qs}` : ''), {
    method,
    headers: {
      Authorization: `Bearer ${key}`,
      ...(get ? {} : { 'Content-Type': 'application/x-www-form-urlencoded' }),
      ...(opts.idempotencyKey ? { 'Idempotency-Key': opts.idempotencyKey } : {}),
    },
    body: get ? undefined : qs,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw Object.assign(new Error(data?.error?.message || 'Stripe request failed'), {
      status: res.status,
      stripe: data?.error,
    });
  }
  return data;
}

// A piece counts as sold when it has a succeeded payment that was not refunded.
// Stripe is the source of truth, so no separate database is needed.
export async function activeSales(pieceId) {
  const r = await stripe('GET', '/payment_intents/search', {
    query: `metadata['piece_id']:'${pieceId}' AND status:'succeeded'`,
    limit: 20,
    expand: ['data.latest_charge'],
  });
  return (r.data || []).filter((pi) => !(pi.latest_charge && typeof pi.latest_charge === 'object' && pi.latest_charge.refunded));
}

export function verifySignature(rawBuffer, header, secret, tolerance = 300, now = Date.now() / 1000) {
  if (!header || !secret) return false;
  let t = null;
  const sigs = [];
  for (const part of String(header).split(',')) {
    const [k, v] = part.split('=');
    if (k === 't') t = v;
    else if (k === 'v1') sigs.push(v);
  }
  if (!t || !sigs.length || Math.abs(now - Number(t)) > tolerance) return false;
  const expected = crypto.createHmac('sha256', secret).update(`${t}.`).update(rawBuffer).digest('hex');
  return sigs.some((s) => s.length === expected.length && crypto.timingSafeEqual(Buffer.from(s), Buffer.from(expected)));
}

export async function readRaw(req) {
  const chunks = [];
  for await (const c of req) chunks.push(typeof c === 'string' ? Buffer.from(c) : c);
  return Buffer.concat(chunks);
}
