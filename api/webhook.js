import { CATALOG } from './_catalog.js';
import { stripe, activeSales, verifySignature, readRaw } from './_stripe.js';

// Stripe signs the exact raw bytes, so the body must not be parsed first.
export const config = { api: { bodyParser: false } };

async function onPaid(session) {
  if (session.payment_status !== 'paid') return;
  const pieceId = session.metadata?.piece_id;
  const pi = typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id;
  if (!pieceId || !CATALOG[pieceId] || !pi) return;

  console.log(`Order paid: ${session.id} piece=${pieceId}`);

  // Every piece is one of a kind. If two buyers paid at nearly the same moment,
  // the earlier payment keeps the piece and the later one is refunded in full.
  const mine = await stripe('GET', `/payment_intents/${pi}`);
  const earlier = (await activeSales(pieceId)).filter(
    (o) => o.id !== pi && (o.created < mine.created || (o.created === mine.created && o.id < pi)),
  );
  if (earlier.length) {
    await stripe('POST', '/refunds', { payment_intent: pi, reason: 'duplicate', metadata: { note: 'Piece already sold' } },
      { idempotencyKey: `dup-${pi}` });
    console.log(`Refunded duplicate sale ${pi} for ${pieceId}`);
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  const raw = await readRaw(req);
  if (!verifySignature(raw, req.headers['stripe-signature'], process.env.STRIPE_WEBHOOK_SECRET)) {
    return res.status(400).json({ error: 'Invalid signature' });
  }
  let event;
  try { event = JSON.parse(raw.toString('utf8')); } catch { return res.status(400).json({ error: 'Bad payload' }); }
  try {
    if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
      await onPaid(event.data.object);
    }
  } catch (e) {
    console.error(`webhook ${event.id} failed:`, e.message);
    return res.status(500).json({ error: 'Will retry' });
  }
  return res.status(200).json({ received: true });
}
