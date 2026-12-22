import { CATALOG, SHIPPING } from './_catalog.js';
import { stripe, activeSales } from './_stripe.js';

async function body(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') { try { return JSON.parse(req.body); } catch { return {}; } }
  return {};
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  try {
    const { pieceId } = await body(req);
    const piece = Object.prototype.hasOwnProperty.call(CATALOG, pieceId) ? CATALOG[pieceId] : null;
    if (!piece) return res.status(404).json({ error: 'That piece is not available.' });

    if ((await activeSales(pieceId)).length) {
      return res.status(409).json({ error: 'This piece has just sold.', sold: true });
    }

    const site = (process.env.SITE_URL || `https://${req.headers.host}`).replace(/\/$/, '');
    const session = await stripe('POST', '/checkout/sessions', {
      ui_mode: 'elements',
      mode: 'payment',
      line_items: [{
        quantity: 1,
        price_data: {
          currency: 'usd',
          unit_amount: piece.price,
          tax_behavior: 'exclusive',
          product_data: { name: piece.name, description: piece.description },
        },
      }],
      shipping_address_collection: { allowed_countries: SHIPPING.countries },
      shipping_options: [{
        shipping_rate_data: {
          type: 'fixed_amount',
          display_name: SHIPPING.name,
          tax_behavior: 'exclusive',
          tax_code: 'txcd_92010001',
          fixed_amount: { amount: SHIPPING.amount, currency: 'usd' },
        },
      }],
      phone_number_collection: { enabled: true },
      automatic_tax: { enabled: process.env.STRIPE_TAX !== 'off' },
      metadata: { piece_id: pieceId },
      payment_intent_data: { metadata: { piece_id: pieceId }, description: piece.name },
      expires_at: Math.floor(Date.now() / 1000) + 30 * 60,
      return_url: `${site}/?order={CHECKOUT_SESSION_ID}`,
    });

    return res.status(200).json({
      clientSecret: session.client_secret,
      publishableKey: process.env.STRIPE_PUBLISHABLE_KEY,
      summary: { name: piece.name, price: piece.price, shipping: SHIPPING.amount },
    });
  } catch (e) {
    console.error('create-checkout failed:', e.message);
    const msg = e.stripe?.code === 'tax_id_invalid' || /tax/i.test(e.message)
      ? 'Checkout could not start. Sales tax is not set up in Stripe yet.'
      : 'Checkout is unavailable right now. Please try again in a moment.';
    return res.status(e.status && e.status < 500 ? 400 : 500).json({ error: msg });
  }
}
