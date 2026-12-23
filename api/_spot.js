// Turns the xaus.com /api/v1/spot response into { gold, silver } in USD per troy ounce.
// Returns null when neither price is usable, so the site never shows made-up numbers.
const ok = (n) => Number.isFinite(n) && n > 0 && n < 1e6;

export function parseSpot(d) {
  if (!d || typeof d !== 'object') return null;
  let gold = Number(d.spot_usd_oz);
  if (!ok(gold) && d.xau && String(d.xau.currency || 'USD').toUpperCase() === 'USD' && /oz|ounce/i.test(String(d.xau.unit || 'oz'))) gold = Number(d.xau.price);
  const silverUnavailable = String(d.silver_source || '').toLowerCase() === 'unavailable';
  const silver = silverUnavailable ? NaN : Number(d.silver_usd_oz);
  const out = { gold: ok(gold) ? gold : null, silver: ok(silver) ? silver : null };
  return out.gold || out.silver ? out : null;
}
