// Adds an email address to the Buttondown newsletter list.
// Needs the environment variable BUTTONDOWN_API_KEY (set in Vercel, never in the page).
const API = 'https://api.buttondown.com/v1/subscribers';
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST.' });

  const key = process.env.BUTTONDOWN_API_KEY;
  if (!key) {
    console.error('subscribe: BUTTONDOWN_API_KEY is not set');
    return res.status(503).json({ error: 'Signup is not available right now.' });
  }

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } }
  body = body && typeof body === 'object' ? body : {};

  // Hidden field that only bots fill in: pretend it worked, store nothing.
  if (body.website) return res.status(200).json({ ok: true, message: 'Thank you.' });

  const email = String(body.email || '').trim().toLowerCase();
  if (email.length > 254 || !EMAIL.test(email)) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }

  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 8000);
    const r = await fetch(API, {
      method: 'POST',
      headers: { Authorization: 'Token ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email_address: email }),
      signal: ctl.signal,
    });
    clearTimeout(timer);
    const text = await r.text();
    let j = {};
    try { j = JSON.parse(text); } catch { /* not JSON */ }

    if (r.ok) {
      const pending = String(j.subscriber_type || '').toLowerCase() === 'unactivated';
      return res.status(200).json({
        ok: true,
        pending,
        message: pending ? 'Thank you. One last step: check your inbox and tap Verify email.' : "You're on the list. Thank you.",
      });
    }
    if ((r.status === 400 || r.status === 409) && /already|exist/i.test(text)) {
      return res.status(200).json({ ok: true, already: true, message: "You're already on the list." });
    }
    if (r.status === 400) {
      console.error('subscribe rejected:', text.slice(0, 200));
      return res.status(400).json({ error: 'That email address was not accepted. Please check it and try again.' });
    }
    throw new Error('buttondown ' + r.status + ' ' + text.slice(0, 200));
  } catch (e) {
    console.error('subscribe failed:', e.message);
    return res.status(502).json({ error: 'We could not sign you up just now. Please try again in a moment.' });
  }
}
