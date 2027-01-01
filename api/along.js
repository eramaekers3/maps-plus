// Places along your route: gas, fast food, coffee. TomTom ranks them by how much time the
// detour off your route would add, not by straight-line distance.
//
// POST { points: [[lon, lat], ...] (the stretch of route to search), kind: 'gas'|'food'|'coffee'|'any',
//        query?: string, maxDetour?: seconds }
import { tt, send, fail, readBody } from './_tt.js';
import { place } from './search.js';

const KINDS = {
  gas: { q: 'gas station', cat: '7311' },
  food: { q: 'fast food', cat: '7315015' },
  coffee: { q: 'coffee', cat: '9376002,9376006' }, // cafés and coffee shops
  ev: { q: 'ev charging', cat: '7309' },
  rest: { q: 'rest area', cat: '7395' },
};

const LIMIT = 20; // the most TomTom gives for one search

/** Cuts a stretch of road in half by distance (points can be a mile apart on a highway). */
function halves(points) {
  const d = (a, b) => Math.hypot((a[0] - b[0]) * Math.cos((a[1] * Math.PI) / 180), a[1] - b[1]);
  let total = 0;
  for (let i = 1; i < points.length; i++) total += d(points[i - 1], points[i]);
  let gone = 0;
  for (let i = 1; i < points.length; i++) {
    const step = d(points[i - 1], points[i]);
    if (gone + step >= total / 2) {
      const t = step ? (total / 2 - gone) / step : 0;
      const a = points[i - 1];
      const mid = [a[0] + (points[i][0] - a[0]) * t, a[1] + (points[i][1] - a[1]) * t];
      return [[...points.slice(0, i), mid], [mid, ...points.slice(i)]];
    }
    gone += step;
  }
  return [points, points];
}

function thin(points, max) {
  if (points.length <= max) return points;
  const step = (points.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, i) => points[Math.round(i * step)]);
}

export default async function handler(req, res) {
  try {
    // GET ?points=lon,lat;lon,lat&kind=gas also works (handy for checking).
    const b =
      req.method === 'GET'
        ? { points: String(req.query.points || '').split(';').map((x) => x.split(',').map(Number)), kind: req.query.kind, query: req.query.query, maxDetour: +req.query.maxDetour || 600 }
        : await readBody(req);
    const raw = Array.isArray(b.points) ? b.points.filter((p) => Array.isArray(p) && isFinite(p[0]) && isFinite(p[1])) : [];
    if (raw.length < 2) return send(res, 400, { error: 'Need a stretch of route to search along.' });
    const k = KINDS[b.kind] || null;
    const query = String(b.query || (k && k.q) || 'restaurant').slice(0, 60);
    const maxDetourTime = Math.max(60, Math.min(3600, Math.round(b.maxDetour || 600)));

    const ask = (points, withCat) =>
      tt(
        `/search/2/searchAlongRoute/${encodeURIComponent(query)}.json`,
        { maxDetourTime, limit: LIMIT, spreadingMode: 'auto', categorySet: withCat && k ? k.cat : undefined },
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ route: { points: thin(points, 600).map(([lon, lat]) => ({ lat, lon })) } }) }
      );
    // A full page means there's more than it could show: look at each half by itself.
    const sweep = async (points, deeper) => {
      const list = (await ask(points, true)).results || [];
      if (!k || list.length < LIMIT || !deeper) return list;
      const [a, b] = halves(points);
      const parts = await Promise.all([a, b].map((p) => sweep(p, deeper - 1).catch(() => [])));
      const seen = new Set();
      return [...list, ...parts.flat()].filter((r) => !seen.has(r.id) && seen.add(r.id));
    };
    // The route search leaves some places out, so also take everything near this stretch. Those come
    // without a detour time; the app works one out from how far off the road they are.
    const around = async () => {
      if (!k) return [];
      const [mid] = halves(raw)[1];
      const far = ([lon, lat]) => Math.hypot((lon - mid[0]) * Math.cos((mid[1] * Math.PI) / 180), lat - mid[1]) * 111320;
      const radius = Math.min(50000, Math.round(Math.max(...raw.map(far)) + 4000));
      return (await tt('/search/2/nearbySearch/.json', { lat: mid[1], lon: mid[0], radius, limit: 100, categorySet: k.cat })).results || [];
    };
    let [swept, close] = await Promise.all([sweep(raw, 2), around().catch(() => [])]);
    // The category filter sometimes finds nothing where the plain words do.
    if (k && !swept.length) swept = (await ask(raw, false)).results || [];
    const have = new Set(swept.map((r) => r.id));
    const list = [...swept, ...close.filter((r) => !have.has(r.id))];

    const results = list.map((r) => ({
      ...place(r),
      detour: r.detourTime == null ? null : Math.max(0, r.detourTime), // seconds added (null: not known)
      detourMeters: r.detourDistance ?? null,
      offset: r.detourOffset ?? null,
    }));
    send(res, 200, { results });
  } catch (e) {
    fail(res, e);
  }
}
