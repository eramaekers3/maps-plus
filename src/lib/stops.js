// Ranks stops along the route. Everything is scored in "minutes of your time":
//   - how far from when (or where) you wanted to stop (in "within" mode, barely at all)
//   - the minutes the detour adds
//   - for gas with prices: the extra dollars this fill-up costs vs. the cheapest nearby,
//     at $0.30 a minute (about $18 an hour)
//   - favorites get a big head start, so they win over places that are only a bit closer
//     to your chosen time
import { project } from './geo.js';

const DOLLAR_MIN = 1 / 0.3; // minutes per dollar
const FAV_BONUS = 18; // minutes
const MATCH_M = 120; // same station if within this many meters

const metersApart = (a, b) => {
  const dy = (a.lat - b.lat) * 111320;
  const dx = (a.lon - b.lon) * 111320 * Math.cos((a.lat * Math.PI) / 180);
  return Math.hypot(dx, dy);
};

export const isFav = (p, favs) => {
  const hay = `${p.brand || ''} ${p.name || ''}`.toLowerCase();
  return favs.some((f) => f && hay.includes(f.toLowerCase()));
};

export function rankStops({ found, favFound = [], prices = [], r, i0, i1, baseT, startMs, target, fuel, favs = [], tankGallons = 14, rangeMiles = 350 }) {
  // One list, no duplicates (the favorites search often finds the same places).
  const all = [];
  for (const p of [...found, ...favFound]) if (!all.some((q) => (q.id && q.id === p.id) || metersApart(q, p) < 40)) all.push(p);

  // Attach prices; Google may also know priced stations TomTom didn't list.
  const used = new Set();
  for (const p of all) {
    const g = prices.find((s) => s.price != null && !used.has(s.id) && metersApart(s, p) < MATCH_M);
    if (g) {
      p.price = g.price;
      p.priceUpdated = g.updated;
      used.add(g.id);
    }
  }
  for (const s of prices) {
    if (s.price == null || used.has(s.id)) continue;
    const pr = project(r, [s.lon, s.lat], i0);
    if (pr.index < i0 - 2 || pr.index > i1 + 2 || pr.meters > 2500) continue;
    // Detour estimate: there and back at ~45 mph, plus a minute to get in and out.
    all.push({ id: `g:${s.id}`, name: s.name, brand: null, address: s.address, lat: s.lat, lon: s.lon, price: s.price, priceUpdated: s.updated, detour: Math.round((pr.meters * 2) / 20 + 60), estimated: true });
  }

  const priced = all.filter((p) => p.price != null).map((p) => p.price);
  const cheapest = priced.length ? Math.min(...priced) : null;
  const median = priced.length ? [...priced].sort((a, b) => a - b)[Math.floor(priced.length / 2)] : null;

  const out = all.map((p) => {
    const pr = project(r, [p.lon, p.lat], i0);
    const idx = pr.index;
    const o = { ...p, idx, inSec: r.times[idx] - baseT, etaAt: startMs + r.times[idx] * 1000, fav: isFav(p, favs) };
    const detourMin = (p.detour || 0) / 60;
    let gallons = tankGallons * 0.6;
    let score;
    if (fuel) {
      o.fuelLeft = fuel.left - (r.cum[idx] - fuel.baseD) / 1609.344;
      gallons = Math.max(2, tankGallons * (1 - Math.max(0, o.fuelLeft) / rangeMiles));
      score = (fuel.end - r.cum[idx]) / 1609.344 / 8 + detourMin * 1.6;
    } else if (target != null) score = Math.abs(r.times[idx] - target) / 60 + detourMin * 1.6;
    else score = detourMin * 1.6 + (r.times[idx] - baseT) / 60 / 25; // "within": timing barely matters
    if (cheapest != null) {
      const price = p.price != null ? p.price : median; // unknown price: assume typical
      o.extra = (price - cheapest) * gallons; // dollars more than the cheapest
      score += o.extra * DOLLAR_MIN;
      if (p.price != null && median != null) o.saves = (median - p.price) * gallons;
    }
    if (o.fav) score -= FAV_BONUS;
    o.score = score;
    o.cheapest = p.price != null && p.price === cheapest && priced.length > 1;
    return o;
  });
  out.sort((a, b) => a.score - b.score);
  return { list: out, cheapest, hasPrices: priced.length > 0 };
}
