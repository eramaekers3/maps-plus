// What makes directions easy to follow: which street to count to ("the 2nd right") and which
// lane to be in.
//
// Streets come from OpenFreeMap's map tiles (the same free map the app draws), so a count is of
// real streets, never driveways or parking lots. If the map and TomTom's route don't agree on
// where the turn is, there's no count and the voice gives the distance instead.
import { VectorTile } from '@mapbox/vector-tile';
import Pbf from 'pbf';

const Z = 14;
const LOOK = 420; // meters before a turn to look for streets
const STREETS = new Set(['trunk', 'primary', 'secondary', 'tertiary', 'minor']);
const TILES = 'https://tiles.openfreemap.org/planet';

let source = null; // the current tile address (it changes weekly)
let sourceAt = 0;
const cache = new Map(); // "x/y" → streets in it

async function template(signal) {
  if (source && Date.now() - sourceAt < 6 * 3600000) return source;
  const res = await fetch(TILES, { signal });
  if (!res.ok) throw new Error('No map tiles');
  source = (await res.json()).tiles[0];
  sourceAt = Date.now();
  return source;
}

const tileX = (lon) => ((lon + 180) / 360) * 2 ** Z;
const tileY = (lat) => ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** Z;

async function streets(x, y, signal) {
  const id = `${x}/${y}`;
  if (cache.has(id)) return cache.get(id);
  const url = (await template(signal)).replace('{z}', Z).replace('{x}', x).replace('{y}', y);
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error('No map tile');
  const layer = new VectorTile(new Pbf(new Uint8Array(await res.arrayBuffer()))).layers.transportation;
  const lines = [];
  for (let i = 0; layer && i < layer.length; i++) {
    const f = layer.feature(i);
    const p = f.properties;
    if (f.type !== 2 || !STREETS.has(p.class) || p.ramp || p.brunnel) continue;
    const g = f.toGeoJSON(x, y, Z).geometry;
    lines.push(...(g.type === 'LineString' ? [g.coordinates] : g.coordinates));
  }
  if (cache.size > 300) cache.delete(cache.keys().next().value);
  cache.set(id, lines);
  return lines;
}

/** 'left', 'right' or null: only plain turns onto a street are counted. */
export function sideOf(maneuver = '') {
  const m = /^(?:TURN|SHARP)_(LEFT|RIGHT)$/.exec(maneuver);
  return m ? m[1].toLowerCase() : null;
}

/**
 * Where streets leave `path` on one side. path: [[x, y]...] in meters, lines the same.
 * Returns meters along the path, in order.
 */
export function branches(path, lines, side) {
  const want = side === 'left' ? 1 : -1;
  const at = [0];
  for (let i = 1; i < path.length; i++) at.push(at[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
  const found = [];
  // Nearest spot on the path, and which way the path heads there.
  const spot = (p) => {
    let best = { d: Infinity };
    for (let i = 0; i < path.length - 1; i++) {
      const [ax, ay] = path[i];
      const dx = path[i + 1][0] - ax;
      const dy = path[i + 1][1] - ay;
      const len = Math.hypot(dx, dy);
      if (!len) continue;
      const t = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / (len * len)));
      const d = Math.hypot(ax + dx * t - p[0], ay + dy * t - p[1]);
      if (d < best.d) best = { d, along: at[i] + len * t, ux: dx / len, uy: dy / len };
    }
    return best;
  };
  // 25 m up a street from where it meets the path, or its end if that's sooner.
  const walk = (line, p, i, dir) => {
    let left = 25;
    let from = p;
    for (let j = dir > 0 ? i + 1 : i; j >= 0 && j < line.length; j += dir) {
      const len = Math.hypot(line[j][0] - from[0], line[j][1] - from[1]);
      if (len >= left) return [from[0] + ((line[j][0] - from[0]) * left) / len, from[1] + ((line[j][1] - from[1]) * left) / len];
      left -= len;
      from = line[j];
    }
    return from;
  };
  const meet = (line, p, i) => {
    const s = spot(p);
    if (s.d > 7) return;
    for (const dir of [1, -1]) {
      const e = walk(line, p, i, dir);
      const x = e[0] - p[0];
      const y = e[1] - p[1];
      const off = (s.ux * y - s.uy * x) * want; // how far to that side it gets
      if (off >= 8 && off > 0.45 * Math.hypot(x, y)) found.push(s.along);
    }
  };
  for (const line of lines) {
    for (let i = 0; i < line.length; i++) {
      // Corners and ends of the street that sit on the path.
      if (spot(line[i]).d < 4 || ((i === 0 || i === line.length - 1) && spot(line[i]).d < 7)) meet(line, line[i], Math.min(i, line.length - 1));
      if (i === line.length - 1) break;
      const [ax, ay] = line[i];
      const bx = line[i + 1][0] - ax;
      const by = line[i + 1][1] - ay;
      for (let j = 0; j < path.length - 1; j++) {
        const [cx, cy] = path[j];
        const dx = path[j + 1][0] - cx;
        const dy = path[j + 1][1] - cy;
        const det = bx * dy - by * dx;
        if (Math.abs(det) < 1e-9) continue;
        const t = ((cx - ax) * dy - (cy - ay) * dx) / det;
        const u = ((cx - ax) * by - (cy - ay) * bx) / det;
        if (t >= 0 && t <= 1 && u >= 0 && u <= 1) meet(line, [ax + bx * t, ay + by * t], i);
      }
    }
  }
  // One street can show up a few times (both halves of a divided road, two tiles).
  found.sort((a, b) => a - b);
  const out = [];
  let last = -Infinity;
  for (const f of found) {
    if (f - last > 25) out.push(f);
    last = f;
  }
  return out;
}

/** The last LOOK meters of the route before each counted turn, plus a little past it. */
function approach(points, cum, from, to) {
  const out = [];
  const at = (d) => {
    let i = 1;
    while (i < cum.length - 1 && cum[i] < d) i++;
    const f = cum[i] > cum[i - 1] ? (d - cum[i - 1]) / (cum[i] - cum[i - 1]) : 0;
    return [points[i - 1][0] + (points[i][0] - points[i - 1][0]) * f, points[i - 1][1] + (points[i][1] - points[i - 1][1]) * f];
  };
  out.push(at(from));
  for (let i = 0; i < points.length; i++) if (cum[i] > from && cum[i] < to) out.push(points[i]);
  out.push(at(to));
  return out;
}

function distances(points, meters) {
  const R = 6371008.8;
  const r = Math.PI / 180;
  const cum = [0];
  for (let i = 1; i < points.length; i++) {
    const [aLon, aLat] = points[i - 1];
    const [bLon, bLat] = points[i];
    const h = Math.sin(((bLat - aLat) * r) / 2) ** 2 + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(((bLon - aLon) * r) / 2) ** 2;
    cum.push(cum[i - 1] + 2 * R * Math.asin(Math.min(1, Math.sqrt(h))));
  }
  const scale = cum.at(-1) ? meters / cum.at(-1) : 1;
  return cum.map((c) => c * scale);
}

/** Adds `sides` to each turn: how far along the route each street on the turn's side is, before
 * the turn itself. Missing when it couldn't be worked out. Never throws, never slow. */
export async function addSides(route, ms = 2000) {
  const signal = AbortSignal.timeout(ms);
  const cum = distances(route.points, route.meters);
  await Promise.all(
    route.steps.map(async (s, i) => {
      const side = sideOf(s.maneuver);
      if (!side) return;
      try {
        // Not back past the turn before: streets on that road don't count.
        const before = route.steps.slice(0, i).reverse().find((x) => x.type === 'TURN' || x.type === 'LOCATION_DEPARTURE');
        const from = Math.max(0, s.offset - LOOK, before ? before.offset : 0);
        if (s.offset - from < 20) return;
        const geo = approach(route.points, cum, from, s.offset);
        const xs = geo.map((p) => tileX(p[0]));
        const ys = geo.map((p) => tileY(p[1]));
        const jobs = [];
        const edge = 0.02;
        for (let x = Math.floor(Math.min(...xs) - edge); x <= Math.floor(Math.max(...xs) + edge); x++)
          for (let y = Math.floor(Math.min(...ys) - edge); y <= Math.floor(Math.max(...ys) + edge); y++) jobs.push(streets(x, y, signal));
        const [lon0, lat0] = geo.at(-1);
        const kx = 111320 * Math.cos((lat0 * Math.PI) / 180);
        const flat = (p) => [(p[0] - lon0) * kx, (p[1] - lat0) * 111320];
        const near = (await Promise.all(jobs)).flat().map((l) => l.map(flat)).filter((l) => l.some((p, k) => Math.hypot(...p) < 600 || (k && Math.hypot((p[0] + l[k - 1][0]) / 2, (p[1] + l[k - 1][1]) / 2) < 600)));
        const all = branches(geo.map(flat), near, side).map((a) => from + a);
        // The turn itself has to be on the map where the route says it is.
        if (!all.length || Math.abs(all.at(-1) - s.offset) > 25) return;
        s.sides = all.slice(0, -1).filter((a) => a > from + 20).map(Math.round);
      } catch {
        /* no count for this one */
      }
    })
  );
}

const pointing = (d = '') => (/LEFT/.test(d) ? 'left' : /RIGHT/.test(d) ? 'right' : 'straight');

/** "use the right 2 lanes", or '' when any lane works or it can't be said simply. */
export function laneWords(lanes) {
  const on = lanes.map((l, i) => (l.on ? i : -1)).filter((i) => i >= 0);
  const n = on.length;
  if (!n || n === lanes.length || on.at(-1) - on[0] !== n - 1) return '';
  const s = (side) => `use the ${side} ${n > 1 ? `${n} lanes` : 'lane'}`;
  if (on[0] === 0) return s('left');
  if (on.at(-1) === lanes.length - 1) return s('right');
  if (n === 1 && lanes.length === 3) return 'use the middle lane';
  if (on[0] === lanes.length - 1 - on.at(-1)) return n > 1 ? `use the middle ${n} lanes` : 'use the middle lane';
  if (n === 1 && on[0] === 1) return 'use the 2nd lane from the left';
  if (n === 1 && on[0] === lanes.length - 2) return 'use the 2nd lane from the right';
  return '';
}

/** Adds `lanes` ([{ to: ['left', 'straight'], on }]) and `lane` (the words) to the turns that have them. */
export function addLanes(route, sections) {
  const cum = distances(route.points, route.meters);
  const list = sections.filter((x) => /^LANES?$/.test(x.sectionType) && Array.isArray(x.lanes) && x.lanes.some((l) => l.follow));
  for (const s of route.steps) {
    if (/ARRIVE|DEPART|WAYPOINT/.test(s.maneuver)) continue;
    // The lanes closest before the turn.
    const near = list.filter((x) => cum[x.endPointIndex] > s.offset - 120 && cum[x.startPointIndex] < s.offset + 5 && cum[x.endPointIndex] < s.offset + 60);
    const x = near.at(-1);
    if (!x) continue;
    const lanes = x.lanes.map((l) => ({ to: [...new Set((l.directions || []).map(pointing))], on: !!l.follow }));
    if (lanes.length < 2) continue;
    s.lanes = lanes;
    const words = laneWords(lanes);
    if (words) s.lane = words;
  }
}
