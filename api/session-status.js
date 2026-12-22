import { CATALOG } from './_catalog.js';
import { stripe } from './_stripe.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const id = String(req.query?.session_id || '');
  if (!/^cs_(test|live)_[A-Za-z0-9]+$/.test(id)) return res.status(400).json({ error: 'Bad session' });
  try {
    const s = await stripe('GET', `/checkout/sessions/${id}`);
    const piece = CATALOG[s.metadata?.piece_id];
    return res.status(200).json({
      status: s.status,
      paymentStatus: s.payment_status,
      email: s.customer_details?.email || null,
      piece: piece ? piece.name : null,
      total: s.amount_total,
      currency: s.currency,
    });
  } catch (e) {
    console.error('session-status failed:', e.message);
    return res.status(404).json({ error: 'Order not found' });
  }
}
