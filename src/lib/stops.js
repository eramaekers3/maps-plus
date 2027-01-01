// Puts the stops along the route in order. Your favorites come first, whatever the detour (within
// reason); after that it's "minutes of your time":
//   - the minutes the detour adds
//   - for gas with prices: the extra dollars this fill-up costs vs. the cheapest here, at $0.30
//     a minute (about $18 an hour)
//   - a little for how far off it is, so close calls go to the sooner one
import { project } from './geo.js';

const DOLLAR_MIN = 1 / 0.3; // minutes per dollar
const FAV_WITHIN = 15; // minutes: a favorite with a bigger detour than this isn't put first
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

/** from/to: meters along the route. fuel: { left (miles), from } when finding gas by what's in the tank. */
export function rankStops({ found, prices = [], r, from, to, fuel, favs = [], tankGallons = 14, rangeMiles = 350 }) {
  // One list, no duplicates (neighboring sections and the favorites search find the same places).
  const all = [];
  const ids = new Map();
  const cells = new Map(); // ~100 m squares, so big lists stay quick
  const cell = (p, dx = 0, dy = 0) => `${Math.round(p.lat * 1000) + dy}:${Math.round(p.lon * 1000) + dx}`;
  const near = (p, m, ok = () => true) => {
    for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) for (const q of cells.get(cell(p, dx, dy)) || []) if (ok(q) && metersApart(q, p) < m) return q;
    return null;
  };
  const add = (p) => {
    all.push(p);
    const k = cell(p);
    if (!cells.has(k)) cells.set(k, []);
    cells.get(k).push(p);
  };
  for (const p of found) {
    // The same place from two sections: keep the smaller detour.
    const twin = (p.id && ids.get(p.id)) || near(p, 40, (q) => (q.brand || q.name) === (p.brand || p.name));
    if (twin) {
      if (p.detour != null && (twin.detour == null || p.detour < twin.detour)) twin.detour = p.detour;
      continue;
    }
    const q = { ...p };
    if (q.id) ids.set(q.id, q);
    add(q);
  }

  // Attach prices; Google may also know stations TomTom didn't list.
  const placed = new Map();
  const spotOf = (p) => placed.get(p) || (placed.set(p, project(r, [p.lon, p.lat])), placed.get(p));
  for (const s of prices) {
    if (s.price == null) continue;
    const p = near(s, MATCH_M, (q) => q.price == null);
    if (p) {
      p.price = s.price;
      p.priceUpdated = s.updated;
    } else {
      const pr = spotOf(s);
      // Detour estimate: there and back at ~45 mph, plus a minute to get in and out.
      if (pr.meters < 2500) {
        const q = { id: `g:${s.id}`, name: s.name, brand: null, address: s.address, lat: s.lat, lon: s.lon, price: s.price, priceUpdated: s.updated, detour: Math.round((pr.meters * 2) / 20 + 60), estimated: true };
        placed.set(q, pr);
        add(q);
      }
    }
  }

  const list = all.filter((p) => {
    const pr = spotOf(p);
    // No detour time given: off the road and back at about 35 mph with some turns, plus a minute.
    if (p.detour == null) {
      if (pr.meters > 12000) return false;
      p.detour = pr.meters < 150 ? 30 : Math.round((pr.meters * 2 * 1.3) / 15 + 60);
      p.estimated = true;
    }
    return pr.along >= from - 200 && pr.along <= to + 200;
  });
  const priced = list.filter((p) => p.price != null).map((p) => p.price);
  const cheapest = priced.length ? Math.min(...priced) : null;
  const median = priced.length ? [...priced].sort((a, b) => a - b)[Math.floor(priced.length / 2)] : null;
  const startT = project(r, r.points[0], 0).time || 0;

  const out = list.map((p) => {
    const pr = spotOf(p);
    const o = { ...p, idx: pr.index, along: pr.along, time: pr.time, fav: isFav(p, favs) };
    const detourMin = (p.detour || 0) / 60;
    let gallons = tankGallons * 0.6;
    let score = detourMin + (pr.time - startT) / 60 / 25;
    if (fuel) {
      o.fuelLeft = fuel.left - (pr.along - fuel.from) / 1609.344;
      gallons = Math.max(2, tankGallons * (1 - Math.max(0, o.fuelLeft) / rangeMiles));
      score = detourMin * 1.6 + (to - pr.along) / 1609.344 / 8; // get the most out of the tank
    }
    if (cheapest != null) {
      const price = p.price != null ? p.price : median; // unknown price: assume typical
      o.extra = (price - cheapest) * gallons; // dollars more than the cheapest
      score += o.extra * DOLLAR_MIN;
      if (p.price != null && median != null) o.saves = (median - p.price) * gallons;
    }
    o.score = score;
    o.first = o.fav && detourMin <= FAV_WITHIN;
    o.cheapest = p.price != null && p.price === cheapest && priced.length > 1;
    return o;
  });
  return { list: out.sort(byBest), cheapest, hasPrices: priced.length > 0 };
}

const byBest = (a, b) => b.first - a.first || a.score - b.score;
export const SORTS = {
  best: byBest,
  soon: (a, b) => a.along - b.along,
  price: (a, b) => (a.price ?? 99) - (b.price ?? 99) || byBest(a, b),
};
