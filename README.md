# Precision Metal Arts

Website for Precision Metal Arts: a static page plus a few small server functions in `api/` that run Stripe checkout.

## How checkout works
1. A customer taps Buy Now. The site asks `/api/create-checkout` to start a Stripe Checkout Session (price, $10 shipping, countries and tax all come from the server).
2. A slide-out drawer shows Apple Pay / Google Pay / Link, then address and card fields, styled to match the site.
3. After payment, Stripe sends the customer back to the site, which shows the order confirmation.
4. Stripe calls `/api/webhook`. If two people ever pay for the same one-of-a-kind piece, the later payment is refunded automatically.
5. A piece counts as sold when it has a paid, un-refunded payment in Stripe. No separate database.

If the `/api` functions are not available (for example on GitHub Pages), Buy Now falls back to the Stripe payment link in `index.html` (`const PAY`).

## Add or change a piece
Edit `api/_catalog.js` (price in cents) and the matching entries `P`, `PAY` and `PID` in `index.html`.

## Environment variables (Vercel, Settings, Environment Variables)
See `.env.example`. Start with TEST keys. Never commit keys.

| Name | Value |
| --- | --- |
| `STRIPE_SECRET_KEY` | `sk_test_...` |
| `STRIPE_PUBLISHABLE_KEY` | `pk_test_...` |
| `STRIPE_WEBHOOK_SECRET` | `whsec_...` from the webhook endpoint |
| `SITE_URL` | your site address, no trailing slash |

## Stripe Dashboard
- Test mode on. Webhook endpoint: `https://YOUR-SITE/api/webhook`, event `checkout.session.completed`.
- Payment methods: card, Apple Pay, Google Pay, Link on. Register your domain under Settings, Payment method domains (Apple Pay needs the file Stripe gives you at `/.well-known/apple-developer-merchantid-domain-association`).
- Stripe Tax on, with your Houston address and Texas registration.
- Customer emails: turn on receipts for successful payments.

## Tests
`npm test` (server code, against a fake Stripe).
