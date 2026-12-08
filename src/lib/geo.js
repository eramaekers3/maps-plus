// Geometry for a route: distances along it, the time you'll reach any point on it, and
// slices of it. Points are [lon, lat].

const R = 6371008.8;
const rad = (d) => (d * Math.PI) / 180;

export function dist([lon1, lat1], [lon2, lat2]) {
  const dLat = rad(lat2 - lat1);
  const dLon = rad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Prepares a route from /api/route for quick lookups (adds cum distances, times per point). */
export function prepare(route) {
  const pts = route.points;
  const cum = new Float64Array(pts.length);
  for (let i = 1; i < pts.length; i++) cum[i] = cum[i - 1] + dist(pts[i - 1], pts[i]);
  const scale = cum[pts.length - 1] ? route.meters / cum[pts.length - 1] : 1;
  for (let i = 1; i < pts.length; i++) cum[i] *= scale;

  // Time at each point, from the guidance steps (they carry offset + cumulative time,
  // which already includes the predicted traffic on each stretch).
  const knots = [{ offset: 0, time: 0 }];
  for (const s of route.steps || []) if (s.offset > knots[knots.length - 1].offset) knots.push({ offset: s.offset, time: s.time });
  if (knots[knots.length - 1].offset < route.meters) knots.push({ offset: route.meters, time: route.seconds });
  const times = new Float64Array(pts.length);
  let k = 0;
  for (let i = 0; i < pts.length; i++) {
    const d = cum[i];
    while (k < knots.length - 2 && knots[k + 1].offset < d) k++;
    const a = knots[k];
    const b = knots[k + 1] || a;
    const f = b.offset > a.offset ? Math.min(1, Math.max(0, (d - a.offset) / (b.offset - a.offset))) : 0;
    times[i] = a.time + f * (b.time - a.time);
  }
  const out = { ...route, cum, times };
  out.turns = turns(out);
  return out;
}

/** Index of the first point reached at or after `seconds` into the drive. */
export function indexAtTime(r, seconds) {
  const t = r.times;
  let lo = 0;
  let hi = t.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (t[mid] < seconds) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
export function indexAtMeters(r, meters) {
  const c = r.cum;
  let lo = 0;
  let hi = c.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (c[mid] < meters) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Nearest route point to a position (searching near `hint` first, for drive mode). */
export function nearest(r, p, hint = -1) {
  const pts = r.points;
  let best = -1;
  let bestD = Infinity;
  const scan = (from, to) => {
    for (let i = Math.max(0, from); i < Math.min(pts.length, to); i++) {
      const d = dist(pts[i], p);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
  };
  if (hint >= 0) scan(hint - 20, hint + 400);
  if (bestD > 300) scan(0, pts.length);
  return { index: best, meters: bestD };
}

export function slice(r, from, to) {
  return r.points.slice(Math.max(0, from), Math.min(r.points.length, to + 1));
}

export function bounds(points) {
  let w = 180;
  let s = 90;
  let e = -180;
  let n = -90;
  for (const [x, y] of points) {
    if (x < w) w = x;
    if (x > e) e = x;
    if (y < s) s = y;
    if (y > n) n = y;
  }
  return [
    [w, s],
    [e, n],
  ];
}

/** How much two routes share (0..1), sampling one against the other. */
export function overlap(a, b) {
  const step = Math.max(1, Math.floor(a.points.length / 60));
  let hit = 0;
  let n = 0;
  for (let i = 0; i < a.points.length; i += step) {
    n++;
    let close = false;
    const p = a.points[i];
    const bs = Math.max(1, Math.floor(b.points.length / 1500));
    for (let j = 0; j < b.points.length; j += bs) {
      if (dist(p, b.points[j]) < 120) {
        close = true;
        break;
      }
    }
    if (close) hit++;
  }
  return n ? hit / n : 0;
}

/** The biggest road name on a route, to label it "via I-80". */
export function viaName(route) {
  const byStreet = new Map();
  const steps = route.steps || [];
  for (let i = 0; i < steps.length - 1; i++) {
    const s = steps[i];
    if (!s.street) continue;
    const len = steps[i + 1].offset - s.offset;
    byStreet.set(s.street, (byStreet.get(s.street) || 0) + len);
  }
  let best = '';
  let bestLen = 0;
  for (const [k, v] of byStreet) if (v > bestLen) (best = k), (bestLen = v);
  return best;
}

/**
 * Where a position falls on the route, measured against the road itself (each segment between
 * points), not just the points: on highways the points can be a mile apart.
 * Returns { index (segment start), t (0..1 along it), point [lon, lat], meters (off the line),
 *           along (meters from the start) }.
 */
export function project(r, p, hint = -1) {
  const pts = r.points;
  const cos = Math.cos(rad(p[1]));
  const K = 111320;
  let best = null;
  const scan = (from, to) => {
    for (let i = Math.max(0, from); i < Math.min(pts.length - 1, to); i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const ax = (a[0] - p[0]) * cos * K;
      const ay = (a[1] - p[1]) * K;
      const bx = (b[0] - p[0]) * cos * K;
      const by = (b[1] - p[1]) * K;
      const dx = bx - ax;
      const dy = by - ay;
      const len2 = dx * dx + dy * dy;
      const t = len2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
      const x = ax + dx * t;
      const y = ay + dy * t;
      const d = Math.hypot(x, y);
      if (!best || d < best.meters) best = { index: i, t, meters: d };
    }
  };
  if (hint >= 0) scan(hint - 5, hint + 300);
  if (!best || best.meters > 200) scan(0, pts.length);
  if (!best) return { index: 0, t: 0, point: pts[0], meters: Infinity, along: 0 };
  const a = pts[best.index];
  const b = pts[best.index + 1] || a;
  best.point = [a[0] + (b[0] - a[0]) * best.t, a[1] + (b[1] - a[1]) * best.t];
  if (r.cum) {
    const c0 = r.cum[best.index];
    const c1 = r.cum[best.index + 1] ?? c0;
    best.along = c0 + (c1 - c0) * best.t;
    const t0 = r.times[best.index];
    const t1 = r.times[best.index + 1] ?? t0;
    best.time = t0 + (t1 - t0) * best.t;
  }
  return best;
}

/**
 * The steps worth announcing: real turns, exits you take, merges and arrival. Drops
 * "Follow I-80", "Continue" and the keep-left/right prompts at splits where you stay on the
 * same highway (that's what "skip this exit" amounts to).
 */
export function turns(route) {
  const steps = route.steps || [];
  const out = [];
  let roads = [];
  let street = '';
  steps.forEach((s, i) => {
    const m = s.maneuver || '';
    const same = (s.roads || []).some((x) => roads.includes(x)) || (s.street && s.street === street);
    const info = s.type === 'DIRECTION_INFO' || /^(STRAIGHT|FOLLOW|KEEP_STRAIGHT|SWITCH_MAIN_ROAD|SWITCH_PARALLEL_ROAD)$/.test(m) || /^Follow\b|^Continue\b|^Stay\b/i.test(s.msg);
    const stayOnHighway = /^(KEEP_|BEAR_)/.test(m) && same;
    const keep = i === 0 || i === steps.length - 1 || /ARRIVE|WAYPOINT/.test(m) || !(info || stayOnHighway);
    if (keep) out.push(s);
    if ((s.roads || []).length) roads = s.roads;
    if (s.street) street = s.street;
  });
  return out;
}

/** The spot `meters` along the route: { point [lon, lat], index (segment start), t (0..1) }. */
export function at(r, meters, hint = -1) {
  const c = r.cum;
  const pts = r.points;
  const last = pts.length - 1;
  if (meters <= 0) return { point: pts[0], index: 0, t: 0 };
  if (meters >= c[last]) return { point: pts[last], index: Math.max(0, last - 1), t: 1 };
  let i;
  if (hint >= 0 && hint < last && c[hint] <= meters) {
    // Usually a step or two past last frame's segment.
    i = hint;
    while (i < last - 1 && c[i + 1] < meters) i++;
  } else {
    let lo = 0;
    let hi = last;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (c[mid] <= meters) lo = mid;
      else hi = mid;
    }
    i = lo;
  }
  const span = c[i + 1] - c[i];
  const t = span > 0 ? Math.min(1, Math.max(0, (meters - c[i]) / span)) : 0;
  const a = pts[i];
  const b = pts[i + 1];
  return { point: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], index: i, t };
}
