import { CATALOG } from './_catalog.js';
import { activeSales } from './_stripe.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'public, s-maxage=10, stale-while-revalidate=30');
  try {
    const ids = Object.keys(CATALOG);
    const results = await Promise.all(ids.map(async (id) => [id, (await activeSales(id)).length > 0]));
    return res.status(200).json({ sold: results.filter(([, s]) => s).map(([id]) => id) });
  } catch (e) {
    console.error('availability failed:', e.message);
    return res.status(200).json({ sold: [] });
  }
}
