// Place and address search (typeahead), biased toward where you are.
// GET ?q=coffee&lat=..&lon=..
import { tt, send, fail } from './_tt.js';

export default async function handler(req, res) {
  try {
    const q = String(req.query.q || '').trim().slice(0, 120);
    if (q.length < 2) return send(res, 200, { results: [] });
    const lat = parseFloat(req.query.lat);
    const lon = parseFloat(req.query.lon);
    const near = isFinite(lat) && isFinite(lon);
    const data = await tt(`/search/2/search/${encodeURIComponent(q)}.json`, {
      typeahead: 'true',
      limit: 10,
      countrySet: 'US,CA,MX',
      lat: near ? lat : undefined,
      lon: near ? lon : undefined,
      language: 'en-US',
      idxSet: 'POI,PAD,Addr,Str,Geo,XStr',
    });
    // TomTom often lists a store twice (as a shop and as a gas station); keep one.
    const seen = new Set();
    const results = (data.results || []).map(place).filter((p) => {
      const k = `${p.name}|${p.address.replace(/\b(street|st|south|s|north|n|east|e|west|w)\b\.?/gi, '').replace(/\W/g, '').toLowerCase()}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    send(res, 200, { results }, 'public, max-age=300');
  } catch (e) {
    fail(res, e);
  }
}

export function place(r) {
  const a = r.address || {};
  const poi = r.poi || {};
  const name = poi.name || (r.type === 'Geography' ? a.municipality || a.freeformAddress : a.streetName ? `${a.streetNumber ? a.streetNumber + ' ' : ''}${a.streetName}` : a.freeformAddress);
  const brand = poi.brands && poi.brands[0] && poi.brands[0].name;
  return {
    id: r.id,
    name: name || 'Place',
    brand: brand || null,
    address: a.freeformAddress || '',
    city: [a.municipality, a.countrySubdivisionCode || a.countrySubdivision].filter(Boolean).join(', '),
    lat: r.position.lat,
    lon: r.position.lon,
    kind: r.type,
    category: (poi.categories && poi.categories[0]) || null,
    phone: poi.phone || null,
    url: poi.url || null,
    hours: (r.poi && r.poi.openingHours) || null,
    dist: r.dist || null,
  };
}
