// Picks the route to recommend and explains why, weighing predicted traffic and the weather
// you'd drive through on each option.
import { penalty, worst, icon as wxIcon } from './weather.js';
import { dur, clock } from './format.js';
import { viaName } from './geo.js';

export function describe(routes, weather) {
  if (!routes.length) return { best: 0, notes: [] };
  const scored = routes.map((r, i) => ({ i, score: r.seconds + penalty(weather[i] && weather[i].spots) }));
  scored.sort((a, b) => a.score - b.score);
  const best = scored[0].i;
  const fastest = routes.reduce((a, r, i) => (r.seconds < routes[a].seconds ? i : a), 0);

  const notes = routes.map((r, i) => {
    const out = [];
    // Traffic you'll hit (predicted for when you get there).
    const delay = r.delay || 0;
    if (delay >= 120) {
      const big = [...r.traffic].sort((a, b) => b.delay - a.delay)[0];
      const where = big ? placeOf(r, big.from) : '';
      out.push({ tone: delay > 900 ? 'bad' : delay > 300 ? 'warn' : 'info', icon: 'traffic', text: `+${dur(delay)} predicted traffic${where ? ` ${where}` : ''}` });
    } else out.push({ tone: 'good', icon: 'traffic', text: 'Light traffic expected' });
    const closed = r.traffic.find((t) => t.cat === 'ROAD_CLOSURE');
    if (closed) out.push({ tone: 'bad', icon: 'closed', text: `Road closure ${placeOf(r, closed.from)}` });
    const works = r.traffic.find((t) => t.cat === 'ROAD_WORK');
    if (works) out.push({ tone: 'warn', icon: 'roadwork', text: `Road work ${placeOf(r, works.from)}` });

    // Weather.
    const w = weather[i];
    if (w && w.spots && w.spots.length) {
      const bad = worst(w.spots);
      if (bad.sev >= 2) out.push({ tone: bad.sev === 3 ? 'bad' : 'warn', icon: wxIcon(bad.code), text: `${bad.desc} around ${clock(bad.at)}, ${bad.temp}°` });
      else if (bad.sev === 1) out.push({ tone: 'info', icon: wxIcon(bad.code), text: `${bad.desc} around ${clock(bad.at)}` });
    }
    if (w && w.tooFar) out.push({ tone: 'info', icon: 'calendar', text: 'Weather forecast only covers the next 2 weeks' });
    return out;
  });

  let why = '';
  if (routes.length > 1) {
    if (best === fastest) why = 'Fastest with predicted traffic';
    else {
      const extra = routes[best].seconds - routes[fastest].seconds;
      const bw = worst(weather[fastest] && weather[fastest].spots);
      why = `Avoids ${bw ? bw.desc.toLowerCase() : 'bad weather'} on the faster route, +${dur(extra)}`;
    }
  } else why = 'Timed for the traffic you\'ll hit along the way';
  return { best, fastest, notes, why };
}

/** "near Omaha" / "on I-80" for a point on the route. */
export function placeOf(r, index) {
  const steps = r.steps || [];
  let s = null;
  for (const x of steps) {
    if (x.index != null && x.index <= index) s = x;
    else if (x.index != null) break;
  }
  return s && s.street ? `on ${s.street}` : '';
}

export const via = (r) => {
  const v = viaName(r);
  return v ? `via ${v}` : '';
};
