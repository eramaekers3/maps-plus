// Calls to maps+'s own server functions (which hold the TomTom key).
import { prepare } from './geo.js';

async function call(path, body) {
  let res;
  try {
    res = await fetch(path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined);
  } catch {
    throw new Error("Can't reach maps+. Check your connection.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
  return data;
}

/**
 * points: [{lat, lon}], when: { mode: 'now' | 'depart' | 'arrive', time }
 * Returns prepared routes (fastest first).
 */
export async function getRoutes(points, { when, alternatives = true, avoid = [], summaryOnly = false } = {}) {
  const body = { points: points.map((p) => ({ lat: p.lat, lon: p.lon })), alternatives, avoid, summaryOnly };
  if (when && when.mode === 'depart') body.departAt = new Date(when.time).toISOString();
  if (when && when.mode === 'arrive') body.arriveAt = new Date(when.time).toISOString();
  const data = await call('/api/route', body);
  return summaryOnly ? data.routes : data.routes.map(prepare);
}

export async function search(q, near) {
  const u = new URLSearchParams({ q });
  if (near) {
    u.set('lat', near.lat.toFixed(4));
    u.set('lon', near.lon.toFixed(4));
  }
  return (await call(`/api/search?${u}`)).results;
}

export async function along(points, kind, maxDetour = 600, query) {
  return (await call('/api/along', { points, kind, maxDetour, query })).results;
}

/** Gas prices along a stretch of route: { available, stations: [{ lat, lon, price }] }. */
export async function gasPrices(points, fuel) {
  return call('/api/prices', { points, fuel });
}
