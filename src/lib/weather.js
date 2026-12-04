// Weather along a route, for the hour you'll actually be at each spot (Open-Meteo: free, no key).
import { indexAtMeters } from './geo.js';

const DESC = {
  0: 'Clear', 1: 'Mostly clear', 2: 'Partly cloudy', 3: 'Cloudy', 45: 'Fog', 48: 'Freezing fog',
  51: 'Light drizzle', 53: 'Drizzle', 55: 'Heavy drizzle', 56: 'Freezing drizzle', 57: 'Freezing drizzle',
  61: 'Light rain', 63: 'Rain', 65: 'Heavy rain', 66: 'Freezing rain', 67: 'Freezing rain',
  71: 'Light snow', 73: 'Snow', 75: 'Heavy snow', 77: 'Snow grains', 80: 'Showers', 81: 'Showers', 82: 'Heavy showers',
  85: 'Snow showers', 86: 'Heavy snow showers', 95: 'Thunderstorms', 96: 'Storms with hail', 99: 'Storms with hail',
};

/** 0 fine · 1 heads-up · 2 slows you down · 3 dangerous */
export function severity(h) {
  const c = h.code;
  let s = 0;
  if ([51, 53, 61, 80].includes(c)) s = 1;
  if ([55, 63, 65, 81, 82, 71, 73, 77, 85, 45, 95].includes(c)) s = 2;
  if ([56, 57, 66, 67, 75, 86, 48, 96, 99].includes(c)) s = 3;
  if (c === 65 || c === 82) s = Math.max(s, 2);
  if (h.snow >= 0.4) s = Math.max(s, 3); // in/hr, heavy
  if (h.gust >= 55) s = Math.max(s, 3);
  else if (h.gust >= 40) s = Math.max(s, 2);
  if (h.vis != null && h.vis < 400) s = Math.max(s, 3);
  else if (h.vis != null && h.vis < 1600) s = Math.max(s, 2);
  // Rain at or below freezing is ice.
  if (h.temp <= 32 && h.precip > 0.01 && s < 3 && ![71, 73, 77, 85].includes(c)) s = 3;
  return s;
}

/** Icon name (see lib/icons.js) for a weather code. */
export const icon = (code) =>
  code === 0 || code === 1 ? 'sun' : code === 2 ? 'partly' : code === 3 ? 'cloud' : code === 45 || code === 48 ? 'fog' : code >= 95 ? 'storm' : [71, 73, 75, 77, 85, 86].includes(code) ? 'snow' : code >= 51 ? 'rain' : 'cloud';

let cache = new Map();

/**
 * Samples the route about every 40 miles (max 14 spots), looks up the forecast hour when
 * you'll be there, and returns [{ index, lat, lon, at, temp, code, desc, precip, snow, gust, vis, sev }].
 * `startTime` is when the drive starts (ms).
 */
export async function weatherAlong(r, startTime) {
  const total = r.meters;
  const n = Math.min(14, Math.max(2, Math.round(total / 64000) + 1));
  const spots = [];
  for (let i = 0; i < n; i++) {
    const idx = indexAtMeters(r, (total * i) / (n - 1));
    const [lon, lat] = r.points[idx];
    spots.push({ index: idx, lat, lon, at: startTime + r.times[idx] * 1000 });
  }
  const horizon = Date.now() + 15.5 * 86400000;
  const inRange = spots.filter((s) => s.at < horizon);
  if (!inRange.length) return { spots: [], tooFar: true };

  const key = inRange.map((s) => `${s.lat.toFixed(2)},${s.lon.toFixed(2)}`).join('|');
  let data = cache.get(key);
  if (!data || Date.now() - data.t > 20 * 60000) {
    const u = new URL('https://api.open-meteo.com/v1/forecast');
    u.searchParams.set('latitude', inRange.map((s) => s.lat.toFixed(3)).join(','));
    u.searchParams.set('longitude', inRange.map((s) => s.lon.toFixed(3)).join(','));
    u.searchParams.set('hourly', 'temperature_2m,precipitation,weather_code,snowfall,wind_gusts_10m,visibility');
    u.searchParams.set('temperature_unit', 'fahrenheit');
    u.searchParams.set('wind_speed_unit', 'mph');
    u.searchParams.set('precipitation_unit', 'inch');
    u.searchParams.set('timeformat', 'unixtime');
    u.searchParams.set('forecast_days', '16');
    const res = await fetch(u);
    if (!res.ok) throw new Error('Weather is unavailable right now.');
    let body = await res.json();
    if (!Array.isArray(body)) body = [body];
    data = { t: Date.now(), body };
    cache.set(key, data);
    if (cache.size > 30) cache = new Map([...cache].slice(-15));
  }
  const out = inRange.map((s, i) => {
    const h = data.body[i] && data.body[i].hourly;
    if (!h) return { ...s, sev: 0, desc: '' };
    const at = s.at / 1000;
    let j = 0;
    let best = Infinity;
    for (let k = 0; k < h.time.length; k++) {
      const d = Math.abs(h.time[k] - at);
      if (d < best) (best = d), (j = k);
    }
    const hour = {
      temp: Math.round(h.temperature_2m[j]),
      code: h.weather_code[j],
      precip: h.precipitation[j] || 0,
      snow: h.snowfall[j] || 0, // inches per hour
      gust: Math.round(h.wind_gusts_10m[j] || 0),
      vis: h.visibility ? h.visibility[j] : null,
    };
    const sev = severity(hour);
    return { ...s, ...hour, desc: DESC[hour.code] || '', sev };
  });
  return { spots: out, tooFar: inRange.length < spots.length };
}

/** One line: "Snow near the 3rd hour · 28°", or null if it's all fine. */
export function worst(spots) {
  if (!spots || !spots.length) return null;
  return spots.reduce((a, b) => (b.sev > a.sev ? b : a), spots[0]);
}

/** Minutes of "badness" used to weigh a route against faster ones. */
export function penalty(spots) {
  if (!spots) return 0;
  return spots.reduce((t, s) => t + (s.sev === 3 ? 20 : s.sev === 2 ? 6 : 0), 0) * 60;
}
