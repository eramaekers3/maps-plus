// Finds every gas station, fast food place or coffee shop along a stretch of the route.
//
// One search only ever returns 20 places, which is why long stretches used to look empty. So the
// route is cut into short sections, each searched by itself (the server splits busy ones again),
// and results show up as they arrive. Sections are remembered, so widening the search or coming
// back to it only looks at what's new.
import { along, gasPrices } from './api.js';
import { at } from './geo.js';

const MI = 1609.344;
const SECTION = 15 * MI;
const DETOUR = 1800; // seconds off the route: far enough to call it everything
const AT_ONCE = 4;
const KEEP = 30 * 60000; // gas prices, traffic detours: look again after this long

const saved = new WeakMap(); // route → Map(key → { at, value })
function remember(r, key, make) {
  if (!saved.has(r)) saved.set(r, new Map());
  const m = saved.get(r);
  const hit = m.get(key);
  if (hit && Date.now() - hit.at < KEEP) return hit.value;
  const value = make();
  m.set(key, { at: Date.now(), value });
  value.catch(() => m.get(key) && m.get(key).value === value && m.delete(key)); // try again next time
  return value;
}

/** The piece of road between two distances, with both ends exact. */
export function piece(r, from, to) {
  const a = at(r, from);
  const b = at(r, to);
  const out = [a.point, ...r.points.slice(a.index + 1, b.index + 1), b.point];
  return out.filter((p, i) => !i || p[0] !== out[i - 1][0] || p[1] !== out[i - 1][1]);
}

/**
 * from/to: meters along the route. onFound(list, done) is called as sections come in.
 * Resolves { missed } (sections that couldn't be checked); throws if none could.
 */
export async function findAlong(r, kind, from, to, { favs = [], onFound, stopped = () => false }) {
  const jobs = [];
  for (let i = Math.floor(from / SECTION); i * SECTION < to; i++) {
    const a = i * SECTION;
    const b = Math.min(r.meters, a + SECTION);
    if (b - a > 50) jobs.push(() => remember(r, `${kind}:${i}`, () => along(piece(r, a, b), kind, DETOUR)));
  }
  // Your favorites by name too, in case one is listed as something else.
  for (const f of favs.slice(0, 6)) {
    for (let a = Math.floor(from / (8 * SECTION)) * 8 * SECTION; a < to; a += 8 * SECTION) {
      const b = Math.min(r.meters, a + 8 * SECTION);
      if (b - a > 50)
        jobs.push(() =>
          remember(r, `${kind}:${f}:${a}`, () => along(piece(r, a, b), 'brand', DETOUR, f)).then((list) => list.filter((p) => `${p.brand || ''} ${p.name}`.toLowerCase().includes(f.toLowerCase())))
        );
    }
  }
  const found = [];
  let next = 0;
  let missed = 0;
  let error = null;
  const worker = async () => {
    while (next < jobs.length && !stopped()) {
      const job = jobs[next++];
      try {
        found.push(...(await job()));
        if (!stopped()) onFound(found);
      } catch (e) {
        missed++;
        error = e;
      }
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
  if (error && missed === jobs.length) throw error;
  return { missed };
}

/** Gas prices for the same stretch. Each lookup covers 20 stations, so longer stretches get two. */
export async function pricesAlong(r, from, to, fuel) {
  const size = 70 * MI;
  const first = Math.floor(from / size);
  const asks = [];
  for (let i = first; i * size < to && i < first + 2; i++) asks.push(remember(r, `price:${fuel}:${i}`, () => gasPrices(piece(r, i * size, Math.min(r.meters, (i + 1) * size)), fuel)));
  const got = await Promise.all(asks.map((a) => a.catch(() => ({ stations: [] }))));
  return { stations: got.flatMap((g) => g.stations || []), capped: got.some((g) => g.available === false && g.capped) };
}
