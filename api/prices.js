// Gas prices along a stretch of your route, from Google Places (Text Search along a route,
// with each station's fuel prices). One request covers up to 20 stations.
//
// Needs the Vercel env var GOOGLE_PLACES_KEY. Without it this answers { available: false } and
// maps+ just ranks stations by timing and detour like before. Keep the key's daily quota
// capped (Google Cloud → Places API (New) → Quotas) so it stays inside the free monthly use.
//
// POST { points: [[lon, lat], ...], fuel: 'REGULAR_UNLEADED' | 'MIDGRADE' | 'PREMIUM' | 'DIESEL' }
import { send, fail, readBody } from './_tt.js';

const FUELS = new Set(['REGULAR_UNLEADED', 'MIDGRADE', 'PREMIUM', 'DIESEL']);

// Google's encoded polyline format.
function encode(points) {
  let out = '';
  let pLat = 0;
  let pLon = 0;
  const enc = (v) => {
    v = v < 0 ? ~(v << 1) : v << 1;
    let s = '';
    while (v >= 0x20) {
      s += String.fromCharCode((0x20 | (v & 0x1f)) + 63);
      v >>= 5;
    }
    return s + String.fromCharCode(v + 63);
  };
  for (const [lon, lat] of points) {
    const a = Math.round(lat * 1e5);
    const b = Math.round(lon * 1e5);
    out += enc(a - pLat) + enc(b - pLon);
    pLat = a;
    pLon = b;
  }
  return out;
}

function thin(points, max) {
  if (points.length <= max) return points;
  const step = (points.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, i) => points[Math.round(i * step)]);
}

export default async function handler(req, res) {
  const key = process.env.GOOGLE_PLACES_KEY;
  if (!key) return send(res, 200, { available: false, stations: [] });
  try {
    // GET ?points=lon,lat;lon,lat&fuel=… also works (handy for checking).
    const b =
      req.method === 'GET'
        ? { points: String(req.query.points || '').split(';').map((x) => x.split(',').map(Number)), fuel: req.query.fuel }
        : await readBody(req);
    const raw = Array.isArray(b.points) ? b.points.filter((p) => Array.isArray(p) && isFinite(p[0]) && isFinite(p[1])) : [];
    if (raw.length < 2) return send(res, 400, { error: 'Need a stretch of route.' });
    const fuel = FUELS.has(b.fuel) ? b.fuel : 'REGULAR_UNLEADED';
    const r = await fetch('https://places.googleapis.com/v1/places:searchText', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': key,
        'X-Goog-FieldMask': 'places.id,places.displayName,places.location,places.formattedAddress,places.fuelOptions',
      },
      body: JSON.stringify({
        textQuery: 'gas station',
        includedType: 'gas_station',
        pageSize: 20,
        searchAlongRouteParameters: { polyline: { encodedPolyline: encode(thin(raw, 250)) } },
      }),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) {
      const msg = (data.error && data.error.message) || `Google error ${r.status}`;
      // Quota reached (the cap doing its job): carry on without prices.
      if (r.status === 429) return send(res, 200, { available: false, capped: true, stations: [] });
      return send(res, r.status, { error: msg });
    }
    const stations = (data.places || []).map((p) => {
      const prices = (p.fuelOptions && p.fuelOptions.fuelPrices) || [];
      const f = prices.find((x) => x.type === fuel);
      const price = f && f.price ? Number(f.price.units || 0) + (f.price.nanos || 0) / 1e9 : null;
      return {
        id: p.id,
        name: (p.displayName && p.displayName.text) || 'Gas station',
        address: p.formattedAddress || '',
        lat: p.location && p.location.latitude,
        lon: p.location && p.location.longitude,
        price: price && price > 0.5 ? Math.round(price * 1000) / 1000 : null,
        updated: f && f.updateTime ? f.updateTime : null,
      };
    });
    send(res, 200, { available: true, stations: stations.filter((s) => s.lat != null) });
  } catch (e) {
    fail(res, e);
  }
}
