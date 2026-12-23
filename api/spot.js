import { parseSpot } from './_spot.js';

// Live gold and silver spot (USD per troy ounce), fetched on the server and cached
// at the edge for 30 seconds, as the data provider (xaus.com) recommends.
const SOURCE = 'https://xaus.com/api/v1/spot';

export default async function handler(req, res) {
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 4000);
    const r = await fetch(SOURCE, { headers: { accept: 'application/json' }, signal: ctl.signal });
    clearTimeout(timer);
    if (!r.ok) throw new Error('source returned ' + r.status);
    const prices = parseSpot(await r.json());
    if (!prices) throw new Error('no usable prices in response');
    res.setHeader('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=120');
    return res.status(200).json({ ...prices, updated: new Date().toISOString(), source: 'xaus.com' });
  } catch (e) {
    console.error('spot failed:', e.message);
    res.setHeader('Cache-Control', 'public, s-maxage=10');
    return res.status(502).json({ error: 'unavailable' });
  }
}
