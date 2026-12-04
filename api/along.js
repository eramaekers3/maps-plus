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
  coffee: { q: 'coffee', cat: '9376002' },
  ev: { q: 'ev charging', cat: '7309' },
  rest: { q: 'rest area', cat: '7395' },
};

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
        ? { points: String(req.query.points || '').split(';').map((x) => x.split(',').map(Number)), kind: req.query.kind, maxDetour: +req.query.maxDetour || 600 }
        : await readBody(req);
    const raw = Array.isArray(b.points) ? b.points.filter((p) => Array.isArray(p) && isFinite(p[0]) && isFinite(p[1])) : [];
    if (raw.length < 2) return send(res, 400, { error: 'Need a stretch of route to search along.' });
    const k = KINDS[b.kind] || null;
    const query = String(b.query || (k && k.q) || 'restaurant').slice(0, 60);
    const route = { route: { points: thin(raw, 600).map(([lon, lat]) => ({ lat, lon })) } };
    const maxDetourTime = Math.max(60, Math.min(3600, Math.round(b.maxDetour || 600)));

    const ask = (withCat) =>
      tt(
        `/search/2/searchAlongRoute/${encodeURIComponent(query)}.json`,
        { maxDetourTime, limit: 20, spreadingMode: 'auto', categorySet: withCat && k ? k.cat : undefined },
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(route) }
      );
    let data = await ask(true);
    // If the category filter finds nothing, fall back to the plain words.
    if (k && !(data.results || []).length) data = await ask(false);

    const results = (data.results || []).map((r) => ({
      ...place(r),
      detour: r.detourTime ?? r.summary?.detourTime ?? null, // seconds added
      detourMeters: r.detourDistance ?? null,
      offset: r.detourOffset ?? null,
    }));
    send(res, 200, { results });
  } catch (e) {
    fail(res, e);
  }
}
